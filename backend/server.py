from fastapi import FastAPI, APIRouter, UploadFile, File, HTTPException
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import re
import json
import logging
import uuid
from pathlib import Path
from typing import List, Optional, Any
from datetime import datetime, timezone
from pydantic import BaseModel, Field

from emergentintegrations.llm.chat import LlmChat, UserMessage, FileContentWithMimeType


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

UPLOAD_DIR = ROOT_DIR / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)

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

    mime = file.content_type or "video/mp4"

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"tg-{video_id}",
        system_message=(
            "You are an expert Telugu subtitle generator. "
            "Watch the video and produce highly accurate, lip-synced Telugu (తెలుగు) subtitles. "
            "Translate spoken content (any language) to natural Telugu. "
            "Keep each cue under 7 words and 3 seconds when possible."
        ),
    ).with_model("gemini", "gemini-2.5-pro")

    video_file = FileContentWithMimeType(file_path=str(path), mime_type=mime)
    prompt = (
        "Generate subtitles for this video in Telugu (తెలుగు) script only. "
        "Output STRICTLY as SRT format with sequential numbers and timestamps "
        "HH:MM:SS,mmm --> HH:MM:SS,mmm. Use Telugu Unicode for the text body. "
        "Do not include any English transliteration or commentary. "
        "Start directly with cue 1. Example:\n"
        "1\n00:00:00,000 --> 00:00:02,500\nనమస్కారం\n\n"
    )

    try:
        response = await chat.send_message(
            UserMessage(text=prompt, file_contents=[video_file])
        )
    except Exception as e:
        logging.exception("Gemini call failed")
        raise HTTPException(status_code=502, detail=f"Subtitle generation failed: {e}")

    cues = parse_srt(response or "")
    if not cues:
        # Try a fallback prompt for JSON output
        try:
            chat2 = LlmChat(
                api_key=EMERGENT_LLM_KEY,
                session_id=f"tg2-{video_id}",
                system_message="Output JSON cues only.",
            ).with_model("gemini", "gemini-2.5-pro")
            response2 = await chat2.send_message(UserMessage(
                text=(
                    "Generate Telugu subtitles for this video. "
                    'Return ONLY a JSON array like [{"start":0.0,"end":2.5,"text":"నమస్కారం"}].'
                ),
                file_contents=[video_file],
            ))
            cues = parse_srt(response2 or "")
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


# Serve uploaded videos via /api prefix so kubernetes ingress routes them
app.include_router(api_router)
app.mount("/api/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")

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
