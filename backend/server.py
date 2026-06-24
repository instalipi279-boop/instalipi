from fastapi import FastAPI, APIRouter, UploadFile, File, HTTPException
from fastapi.responses import JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import re
import json
import logging
import uuid
import shlex
import asyncio
from pathlib import Path
from typing import List, Optional, Any
from datetime import datetime, timezone
from pydantic import BaseModel, Field

from emergentintegrations.llm.chat import LlmChat, UserMessage, FileContentWithMimeType
from emergentintegrations.llm.openai.speech_to_text import OpenAISpeechToText


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

UPLOAD_DIR = ROOT_DIR / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)
OUTPUT_DIR = ROOT_DIR / "outputs"
OUTPUT_DIR.mkdir(exist_ok=True)

TELUGU_FONT = "/usr/share/fonts/truetype/noto/NotoSansTelugu-Bold.ttf"

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

EMERGENT_LLM_KEY = os.environ["EMERGENT_LLM_KEY"]

app = FastAPI(title="TeluguSync Pro")
api_router = APIRouter(prefix="/api")

# ---------- Models ----------
class Cue(BaseModel):
    index: int
    start: float  # seconds
    end: float
    text: str

class GenerateResponse(BaseModel):
    video_id: str
    video_url: str
    cues: List[Cue]
    language: str = "te"

class TranslitRequest(BaseModel):
    text: str

class TranslitResponse(BaseModel):
    suggestions: List[str]

class ProjectIn(BaseModel):
    name: str
    video_id: Optional[str] = None
    video_url: Optional[str] = None
    cues: List[Cue] = []
    style: dict = Field(default_factory=dict)
    title: Optional[str] = None

class Project(ProjectIn):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


# ---------- Helpers ----------
def _ts_to_seconds(ts: str) -> float:
    # supports HH:MM:SS,mmm or HH:MM:SS.mmm or MM:SS
    ts = ts.strip().replace(",", ".")
    parts = ts.split(":")
    try:
        if len(parts) == 3:
            h, m, s = parts
            return int(h) * 3600 + int(m) * 60 + float(s)
        if len(parts) == 2:
            m, s = parts
            return int(m) * 60 + float(s)
        return float(ts)
    except Exception:
        return 0.0


def parse_srt(text: str) -> List[Cue]:
    """Parse an SRT-like response into Cue list."""
    cues: List[Cue] = []
    # Normalize newlines
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    # Try to find timestamp blocks
    pattern = re.compile(
        r"(\d+)\s*\n?(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3})\s*\n([\s\S]*?)(?=\n\s*\n|\n\d+\s*\n\d|$)"
    )
    matches = pattern.findall(text)
    if matches:
        for idx_str, start, end, body in matches:
            t = body.strip()
            if not t:
                continue
            cues.append(Cue(
                index=int(idx_str),
                start=_ts_to_seconds(start),
                end=_ts_to_seconds(end),
                text=t,
            ))
        return cues

    # Try JSON fallback
    try:
        # extract JSON array if wrapped
        m = re.search(r"\[[\s\S]*\]", text)
        if m:
            data = json.loads(m.group(0))
            out: List[Cue] = []
            for i, c in enumerate(data):
                out.append(Cue(
                    index=i + 1,
                    start=float(c.get("start", 0)),
                    end=float(c.get("end", 0)),
                    text=str(c.get("text", "")).strip(),
                ))
            return out
    except Exception:
        pass

    return cues


async def _extract_audio(src_path: Path, out_path: Path) -> None:
    """Extract a compressed mono mp3 (16k mono 64k) from video for Whisper. Keeps under 25 MB for ~50 min."""
    cmd = [
        "ffmpeg", "-y", "-i", str(src_path),
        "-vn", "-ac", "1", "-ar", "16000", "-b:a", "64k",
        str(out_path),
    ]
    proc = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    _stdout, stderr = await proc.communicate()
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg audio extract failed: {(stderr or b'').decode(errors='ignore')[-800:]}")


async def _translate_segments_to_telugu(segments: List[dict]) -> List[str]:
    """Batch-translate a list of segment texts to Telugu in a single Gemini call."""
    if not segments:
        return []
    # Build a numbered input
    numbered = "\n".join(f"{i+1}. {s['text'].strip()}" for i, s in enumerate(segments))
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"translate-{uuid.uuid4()}",
        system_message=(
            "You are an expert subtitle translator. "
            "Translate each numbered line into natural, concise Telugu (తెలుగు Unicode). "
            "Preserve meaning, tone, and punctuation. Keep each line short enough for a subtitle. "
            "If the input is already in Telugu, return it unchanged."
        ),
    ).with_model("gemini", "gemini-2.5-flash")
    prompt = (
        f"Translate these {len(segments)} subtitle lines to Telugu. "
        "Return ONLY a JSON array of strings in the same order, no extra prose. "
        'Example: ["నమస్కారం", "ఎలా ఉన్నావు?"].\n\n'
        f"Input:\n{numbered}"
    )
    resp = await chat.send_message(UserMessage(text=prompt))
    m = re.search(r"\[[\s\S]*\]", resp or "")
    if not m:
        return [s["text"].strip() for s in segments]
    try:
        arr = json.loads(m.group(0))
        if isinstance(arr, list) and len(arr) == len(segments):
            return [str(x).strip() for x in arr]
    except Exception:
        pass
    return [s["text"].strip() for s in segments]


def _split_long_segments(segs: List[dict], max_dur: float = 4.5, max_chars: int = 90) -> List[dict]:
    """Split segments at sentence boundaries (./!/?) and then by length so each cue is lip-sync friendly."""
    out: List[dict] = []
    for s in segs:
        text = (s.get("text") or "").strip()
        start = float(s.get("start", 0))
        end = float(s.get("end", start))
        dur = max(0.001, end - start)

        # First pass: split on sentence boundaries if there are multiple sentences
        # Keep the delimiter attached to the preceding chunk
        sentences = re.split(r"(?<=[.!?。])\s+", text)
        sentences = [s for s in (x.strip() for x in sentences) if s]

        if len(sentences) > 1:
            # Distribute duration proportionally by character length
            total_len = sum(len(x) for x in sentences) or 1
            cursor = start
            for sent in sentences:
                sd = dur * (len(sent) / total_len)
                seg_chunk = {"start": round(cursor, 3), "end": round(cursor + sd, 3), "text": sent}
                cursor += sd
                # Recursively split if still too long
                if (seg_chunk["end"] - seg_chunk["start"]) > max_dur or len(sent) > max_chars:
                    out.extend(_split_long_segments([seg_chunk], max_dur, max_chars))
                else:
                    out.append(seg_chunk)
            continue

        # Single sentence — split by length if needed
        if dur <= max_dur and len(text) <= max_chars:
            out.append({"start": start, "end": end, "text": text})
            continue
        words = text.split()
        if not words:
            out.append({"start": start, "end": end, "text": text})
            continue
        n_chunks = max(2, int((dur / max_dur) + 0.5))
        per = max(1, len(words) // n_chunks)
        chunks = [" ".join(words[i:i + per]) for i in range(0, len(words), per)]
        slice_dur = dur / max(1, len(chunks))
        for i, ch in enumerate(chunks):
            out.append({
                "start": round(start + i * slice_dur, 3),
                "end": round(start + (i + 1) * slice_dur, 3),
                "text": ch,
            })
    return out


# ---------- Routes ----------
@api_router.get("/")
async def root():
    return {"message": "TeluguSync Pro API", "ok": True}


@api_router.post("/subtitles/generate", response_model=GenerateResponse)
async def generate_subtitles(file: UploadFile = File(...)):
    if not file.content_type or not file.content_type.startswith("video/"):
        raise HTTPException(status_code=400, detail="Upload a video file")

    video_id = str(uuid.uuid4())
    ext = (file.filename or "video.mp4").split(".")[-1].lower()
    if ext not in {"mp4", "mov", "m4v", "webm", "mpeg", "mpg", "avi"}:
        ext = "mp4"
    path = UPLOAD_DIR / f"{video_id}.{ext}"
    contents = await file.read()
    with open(path, "wb") as f:
        f.write(contents)

    audio_path = UPLOAD_DIR / f"{video_id}.mp3"
    cues: List[Cue] = []

    # Stage 1: Whisper-1 with verbose_json for word-accurate timestamps
    try:
        await _extract_audio(path, audio_path)
        stt = OpenAISpeechToText(api_key=EMERGENT_LLM_KEY)
        with open(str(audio_path), "rb") as af:
            try:
                resp = await stt.transcribe(
                    file=af,
                    model="whisper-1",
                    response_format="verbose_json",
                    timestamp_granularities=["segment"],
                )
            except Exception:
                af.seek(0)
                resp = await stt.transcribe(
                    file=af,
                    model="whisper-1",
                    response_format="verbose_json",
                )

        # litellm returns dict-like response
        segments = []
        if isinstance(resp, dict):
            segments = resp.get("segments") or []
        else:
            # ModelResponse-style
            segments = getattr(resp, "segments", None) or []
            if not segments and hasattr(resp, "model_dump"):
                segments = (resp.model_dump() or {}).get("segments") or []

        # Normalise segments and split long ones
        norm = []
        for s in segments:
            if isinstance(s, dict):
                norm.append({
                    "start": float(s.get("start", 0)),
                    "end": float(s.get("end", 0)),
                    "text": str(s.get("text", "")),
                })
        norm = _split_long_segments(norm)

        if norm:
            # Stage 2: translate everything to Telugu in one Gemini call
            telugu_texts = await _translate_segments_to_telugu(norm)
            for i, (seg, te) in enumerate(zip(norm, telugu_texts)):
                if not te.strip():
                    continue
                cues.append(Cue(index=i + 1, start=seg["start"], end=seg["end"], text=te.strip()))
    except Exception as e:
        logging.warning("Whisper pipeline failed, falling back to Gemini direct: %s", e)

    # Fallback to Gemini direct multimodal if Whisper produced nothing
    if not cues:
        try:
            mime = file.content_type or "video/mp4"
            chat = LlmChat(
                api_key=EMERGENT_LLM_KEY,
                session_id=f"tg-{video_id}",
                system_message=(
                    "You are an expert Telugu subtitle generator. "
                    "Watch the video and produce highly accurate, lip-synced Telugu (తెలుగు) subtitles."
                ),
            ).with_model("gemini", "gemini-2.5-pro")
            video_file = FileContentWithMimeType(file_path=str(path), mime_type=mime)
            prompt = (
                "Generate subtitles for this video in Telugu (తెలుగు) script only. "
                "Output STRICTLY as SRT with HH:MM:SS,mmm timestamps. "
                "Keep cues under 4 seconds. Start with cue 1."
            )
            response = await chat.send_message(UserMessage(text=prompt, file_contents=[video_file]))
            cues = parse_srt(response or "")
        except Exception as e:
            logging.exception("Gemini fallback failed")
            raise HTTPException(status_code=502, detail=f"Subtitle generation failed: {e}")

    # Cleanup audio file
    try:
        if audio_path.exists():
            audio_path.unlink()
    except Exception:
        pass

    video_url = f"/api/uploads/{path.name}"
    return GenerateResponse(video_id=video_id, video_url=video_url, cues=cues)


@api_router.post("/translit/telugu", response_model=TranslitResponse)
async def translit_telugu(req: TranslitRequest):
    text = (req.text or "").strip()
    if not text:
        return TranslitResponse(suggestions=[])

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"translit-{uuid.uuid4()}",
        system_message=(
            "You are a Telugu transliteration engine like Google Input Tools. "
            "Given an English phonetic word, return possible Telugu (తెలుగు) script renderings."
        ),
    ).with_model("gemini", "gemini-2.5-flash")

    prompt = (
        f"English phonetic: '{text}'. "
        'Return ONLY a JSON array of up to 5 most likely Telugu script suggestions, '
        'most likely first. Example for "namaskaram": ["నమస్కారం","నమస్కారమ్","నమస్కరం"]'
    )
    try:
        resp = await chat.send_message(UserMessage(text=prompt))
        m = re.search(r"\[[\s\S]*\]", resp or "")
        if m:
            data = json.loads(m.group(0))
            return TranslitResponse(suggestions=[str(x) for x in data][:5])
    except Exception as e:
        logging.warning("Translit failed: %s", e)

    return TranslitResponse(suggestions=[])


class BurnInRequest(BaseModel):
    video_id: str
    cues: List[Cue]
    resolution: str = "Auto"  # Auto / 1080 / 720 / 480 / Original
    title: Optional[str] = None
    font_size: int = 24
    color: str = "FFFFFFFF"   # ASS BGR (we'll convert)


@api_router.post("/projects", response_model=Project)
async def create_project(p: ProjectIn):
    proj = Project(**p.dict())
    await db.projects.insert_one(proj.dict())
    return proj


@api_router.get("/projects", response_model=List[Project])
async def list_projects():
    docs = await db.projects.find({}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return [Project(**d) for d in docs]


@api_router.get("/projects/{project_id}", response_model=Project)
async def get_project(project_id: str):
    doc = await db.projects.find_one({"id": project_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Project not found")
    return Project(**doc)


def _ts_srt(s: float) -> str:
    if s < 0:
        s = 0
    h = int(s // 3600)
    m = int((s % 3600) // 60)
    sec = int(s % 60)
    ms = int(round((s - int(s)) * 1000))
    if ms == 1000:
        ms = 999
    return f"{h:02d}:{m:02d}:{sec:02d},{ms:03d}"


def cues_to_srt_text(cues: List[Cue]) -> str:
    out = []
    for i, c in enumerate(cues, start=1):
        out.append(f"{i}\n{_ts_srt(c.start)} --> {_ts_srt(c.end)}\n{c.text}\n")
    return "\n".join(out)


@api_router.post("/burnin")
async def burnin(req: BurnInRequest):
    # Find the source video by video_id (the upload from /api/subtitles/generate)
    src = None
    for ext in ("mp4", "mov", "m4v", "webm", "mpeg", "mpg", "avi"):
        candidate = UPLOAD_DIR / f"{req.video_id}.{ext}"
        if candidate.exists():
            src = candidate
            break
    if not src:
        raise HTTPException(status_code=404, detail="Source video not found. Re-upload via /api/subtitles/generate first.")

    if not req.cues:
        raise HTTPException(status_code=400, detail="No cues provided")

    if not Path(TELUGU_FONT).exists():
        raise HTTPException(status_code=500, detail="Telugu font not installed on server")

    # Write a temp .srt next to the video
    job_id = str(uuid.uuid4())
    srt_path = OUTPUT_DIR / f"{job_id}.srt"
    out_path = OUTPUT_DIR / f"{job_id}.mp4"
    srt_path.write_text(cues_to_srt_text(req.cues), encoding="utf-8")

    # Resolution scale
    scale_filter = ""
    if req.resolution == "1080":
        scale_filter = "scale=-2:1080,"
    elif req.resolution == "720":
        scale_filter = "scale=-2:720,"
    elif req.resolution == "480":
        scale_filter = "scale=-2:480,"
    # Auto and Original: no scaling

    # ASS force_style: PrimaryColour is &HBBGGRR (BGR), so swap hex
    c = req.color.lstrip("#")
    if len(c) == 6:
        bgr = c[4:6] + c[2:4] + c[0:2]
    else:
        bgr = "FFFFFF"
    fontsdir = str(Path(TELUGU_FONT).parent)
    style = (
        f"FontName=Noto Sans Telugu,FontSize={req.font_size},"
        f"PrimaryColour=&H00{bgr},"
        "OutlineColour=&H00000000,BorderStyle=3,Outline=2,Shadow=0,Alignment=2,MarginV=30"
    )

    # Escape path for ffmpeg subtitles filter (commas + colons cause issues)
    srt_arg = str(srt_path).replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")
    subs = f"subtitles='{srt_arg}':fontsdir='{fontsdir}':force_style='{style}'"

    vf = scale_filter + subs

    # Optional drawtext for title at the top (only if title given)
    if req.title:
        title_text = req.title.replace(":", r"\:").replace("'", r"\'")
        drawtext = (
            f"drawtext=fontfile='{TELUGU_FONT}':text='{title_text}':"
            f"fontsize={req.font_size + 4}:fontcolor=white:"
            "borderw=2:bordercolor=black@0.8:x=(w-text_w)/2:y=h*0.06"
        )
        vf = vf + "," + drawtext

    cmd = [
        "ffmpeg", "-y",
        "-i", str(src),
        "-vf", vf,
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
        "-c:a", "copy",
        "-movflags", "+faststart",
        str(out_path),
    ]

    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=240)
        if proc.returncode != 0:
            err = (stderr or b"").decode(errors="ignore")[-1200:]
            raise HTTPException(status_code=500, detail=f"ffmpeg failed: {err}")
    except asyncio.TimeoutError:
        try:
            proc.kill()
        except Exception:
            pass
        raise HTTPException(status_code=504, detail="Burn-in timed out (240s). Try a shorter clip.")
    except FileNotFoundError:
        raise HTTPException(status_code=500, detail="ffmpeg not installed on server")

    download_url = f"/api/outputs/{out_path.name}"
    return {"job_id": job_id, "download_url": download_url, "size_bytes": out_path.stat().st_size}


@api_router.get("/health")
async def health():
    return {"ok": True, "ffmpeg": Path("/usr/bin/ffmpeg").exists(), "telugu_font": Path(TELUGU_FONT).exists()}


# Serve uploaded videos via /api prefix so kubernetes ingress routes them
app.include_router(api_router)
app.mount("/api/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")
app.mount("/api/outputs", StaticFiles(directory=str(OUTPUT_DIR)), name="outputs")

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
