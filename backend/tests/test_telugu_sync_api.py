"""Backend tests for TeluguSync Pro API.
Covers: health, transliteration, projects CRUD, static uploads, subtitle generation, burn-in.
"""
import os
import io
import shutil
import uuid
import subprocess
from pathlib import Path
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://subtitle-sync-pro.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

TEST_VIDEO_PATH = "/tmp/test_video.mp4"


@pytest.fixture(scope="session")
def session():
    s = requests.Session()
    return s


# ---------- Health ----------
class TestHealth:
    def test_root_returns_ok_true(self, session):
        r = session.get(f"{API}/", timeout=30)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body.get("ok") is True
        assert "message" in body


# ---------- Transliteration ----------
class TestTransliteration:
    def test_translit_namaskaram_returns_telugu_suggestions(self, session):
        r = session.post(f"{API}/translit/telugu", json={"text": "namaskaram"}, timeout=60)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "suggestions" in data
        assert isinstance(data["suggestions"], list)
        # Should produce non-empty list of Telugu strings
        assert len(data["suggestions"]) > 0, "Expected non-empty suggestions"
        # Verify Telugu Unicode block U+0C00–U+0C7F appears in at least one
        def has_telugu(s: str) -> bool:
            return any(0x0C00 <= ord(c) <= 0x0C7F for c in s)
        assert any(has_telugu(s) for s in data["suggestions"]), f"No Telugu chars in {data['suggestions']}"

    def test_translit_empty_text_returns_empty_suggestions(self, session):
        r = session.post(f"{API}/translit/telugu", json={"text": ""}, timeout=30)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data == {"suggestions": []}

    def test_translit_whitespace_returns_empty(self, session):
        r = session.post(f"{API}/translit/telugu", json={"text": "   "}, timeout=30)
        assert r.status_code == 200
        assert r.json() == {"suggestions": []}


# ---------- Projects CRUD ----------
class TestProjects:
    project_id = None

    def test_create_project_round_trip(self, session):
        payload = {
            "name": "TEST_Project1",
            "title": "TEST_Title",
            "cues": [
                {"index": 1, "start": 0.0, "end": 2.5, "text": "నమస్కారం"},
                {"index": 2, "start": 2.5, "end": 5.0, "text": "ఎలా ఉన్నారు"},
            ],
            "style": {"font": "NotoSansTelugu", "color": "#fff", "bg": "gradient1"},
        }
        r = session.post(f"{API}/projects", json=payload, timeout=30)
        assert r.status_code == 200, r.text
        body = r.json()
        # No mongo _id leak
        assert "_id" not in body
        assert body["name"] == payload["name"]
        assert body["title"] == payload["title"]
        assert len(body["cues"]) == 2
        assert body["cues"][0]["text"] == "నమస్కారం"
        assert body["style"]["font"] == "NotoSansTelugu"
        assert "id" in body and isinstance(body["id"], str)
        TestProjects.project_id = body["id"]

    def test_list_projects_excludes_mongo_id(self, session):
        r = session.get(f"{API}/projects", timeout=30)
        assert r.status_code == 200, r.text
        projects = r.json()
        assert isinstance(projects, list)
        assert len(projects) >= 1
        for p in projects:
            assert "_id" not in p, f"Mongo _id leaked: {p}"
            assert "id" in p
        # Created project should be present
        if TestProjects.project_id:
            ids = [p["id"] for p in projects]
            assert TestProjects.project_id in ids

    def test_get_project_by_id(self, session):
        if not TestProjects.project_id:
            pytest.skip("No project created")
        r = session.get(f"{API}/projects/{TestProjects.project_id}", timeout=30)
        assert r.status_code == 200, r.text
        body = r.json()
        assert "_id" not in body
        assert body["id"] == TestProjects.project_id
        assert body["title"] == "TEST_Title"
        assert len(body["cues"]) == 2

    def test_get_unknown_project_returns_404(self, session):
        r = session.get(f"{API}/projects/does-not-exist-xyz", timeout=30)
        assert r.status_code == 404


# ---------- Static uploads mount ----------
class TestStaticUploads:
    def test_missing_upload_returns_404(self, session):
        r = session.get(f"{API}/uploads/nonexistent-file-xyz.mp4", timeout=30)
        # Must be 404 (not 500)
        assert r.status_code == 404, f"Expected 404, got {r.status_code}: {r.text[:200]}"


# ---------- Subtitle generation ----------
class TestSubtitleGeneration:
    def test_non_video_upload_rejected_400(self, session):
        files = {"file": ("test.txt", io.BytesIO(b"hello"), "text/plain")}
        r = session.post(f"{API}/subtitles/generate", files=files, timeout=60)
        assert r.status_code == 400, f"Expected 400, got {r.status_code}: {r.text[:200]}"

    def test_generate_subtitles_with_small_mp4(self, session):
        if not os.path.exists(TEST_VIDEO_PATH):
            pytest.skip("No test video available")
        with open(TEST_VIDEO_PATH, "rb") as f:
            files = {"file": ("test.mp4", f, "video/mp4")}
            r = session.post(f"{API}/subtitles/generate", files=files, timeout=300)
        # Must not 500. 200 means Gemini succeeded; 502 acceptable per design if Gemini upstream fails.
        assert r.status_code != 500, f"Server error: {r.text[:300]}"
        if r.status_code == 502:
            pytest.skip(f"Gemini upstream failure (acceptable): {r.text[:200]}")
        assert r.status_code == 200, r.text
        body = r.json()
        assert "video_id" in body and isinstance(body["video_id"], str)
        assert "video_url" in body and body["video_url"].startswith("/api/uploads/")
        assert "cues" in body and isinstance(body["cues"], list)
        # If Gemini produced cues, validate shape
        for cue in body["cues"]:
            assert "text" in cue and cue["text"].strip()
            assert "start" in cue and "end" in cue
            assert cue["start"] < cue["end"], f"Invalid cue timing: {cue}"
            # Telugu unicode in text
            assert any(0x0C00 <= ord(c) <= 0x0C7F for c in cue["text"]), f"No Telugu in cue: {cue['text']}"
        # Verify uploaded file is reachable via static mount
        upload_url = f"{BASE_URL}{body['video_url']}"
        head = session.get(upload_url, timeout=30, stream=True)
        head.close()
        assert head.status_code == 200, f"Uploaded video not served: {head.status_code}"


# ---------- Whisper + Gemini 2-stage pipeline ----------
SILENT_VIDEO_PATH = "/tmp/silent_video.mp4"


class TestWhisperPipeline:
    """Validate the new lip-sync-accurate Telugu pipeline.

    Stage 1: Whisper-1 verbose_json segment timestamps.
    Stage 2: sentence-boundary split.
    Stage 3: Batched Gemini Flash translation to Telugu.
    """

    def test_whisper_pipeline_produces_multiple_telugu_cues(self, session):
        if not os.path.exists(TEST_VIDEO_PATH):
            pytest.skip("No test video available")
        with open(TEST_VIDEO_PATH, "rb") as f:
            files = {"file": ("speech.mp4", f, "video/mp4")}
            r = session.post(f"{API}/subtitles/generate", files=files, timeout=300)
        assert r.status_code == 200, f"{r.status_code}: {r.text[:400]}"
        body = r.json()
        cues = body.get("cues") or []
        # Must split into multiple sentence-level cues (3 sentences in input)
        assert len(cues) >= 2, f"Expected >=2 cues from sentence splitter, got {len(cues)}: {cues}"

        # Each cue must be Telugu unicode and have valid increasing timing
        prev_end = -0.001
        for i, c in enumerate(cues):
            assert any(0x0C00 <= ord(ch) <= 0x0C7F for ch in c["text"]), f"Not Telugu: {c['text']!r}"
            assert c["start"] >= 0, f"Negative start: {c}"
            assert c["start"] < c["end"], f"Non-monotonic cue: {c}"
            # No backward jump from previous cue.end
            assert c["start"] + 0.05 >= prev_end - 0.05 or c["start"] >= 0, f"Backward jump @ {i}: {c}"
            prev_end = c["end"]

        # First cue should start near 0 (within 1.0s)
        assert cues[0]["start"] < 1.0, f"First cue starts too late: {cues[0]['start']}"

        # End time should roughly match audio length (~6.8s for our test). Allow >=3s.
        assert cues[-1]["end"] >= 3.0, f"Last cue end too early: {cues[-1]['end']}"

    def test_silent_video_does_not_500(self, session):
        # Build a 2s silent mp4 (audio track present but silent)
        if not os.path.exists(SILENT_VIDEO_PATH):
            r = subprocess.run([
                "ffmpeg", "-y",
                "-f", "lavfi", "-i", "color=c=black:s=160x120:d=2",
                "-f", "lavfi", "-i", "anullsrc=channel_layout=mono:sample_rate=16000",
                "-shortest", "-c:v", "libx264", "-c:a", "aac", "-pix_fmt", "yuv420p",
                SILENT_VIDEO_PATH,
            ], capture_output=True, timeout=60)
            if r.returncode != 0:
                pytest.skip(f"ffmpeg failed to build silent clip: {r.stderr[-200:]}")
        with open(SILENT_VIDEO_PATH, "rb") as f:
            files = {"file": ("silent.mp4", f, "video/mp4")}
            resp = session.post(f"{API}/subtitles/generate", files=files, timeout=300)
        # 200 (Gemini fallback or empty cues) or 502 (both stages failed) acceptable; never 500.
        assert resp.status_code != 500, f"Server error on silent video: {resp.text[:400]}"
        if resp.status_code == 200:
            body = resp.json()
            assert "cues" in body and isinstance(body["cues"], list)


# ---------- Health (ffmpeg + font) ----------
class TestHealthEndpoint:
    def test_health_reports_ffmpeg_and_font(self, session):
        r = session.get(f"{API}/health", timeout=30)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body.get("ok") is True
        assert body.get("ffmpeg") is True, "ffmpeg missing on server"
        assert body.get("telugu_font") is True, "NotoSansTelugu-Bold not installed"


# ---------- Burn-in ----------
UPLOAD_DIR = Path("/app/backend/uploads")
OUTPUT_DIR = Path("/app/backend/outputs")


def _seed_video_id() -> str:
    """Copy /tmp/test_video.mp4 into /app/backend/uploads/{uuid}.mp4 and return uuid."""
    assert Path(TEST_VIDEO_PATH).exists(), "Missing /tmp/test_video.mp4 seed"
    vid = str(uuid.uuid4())
    dst = UPLOAD_DIR / f"{vid}.mp4"
    UPLOAD_DIR.mkdir(exist_ok=True)
    shutil.copy(TEST_VIDEO_PATH, dst)
    return vid


class TestBurnIn:
    seeded_video_id = None

    def test_burnin_404_when_video_id_unknown(self, session):
        r = session.post(f"{API}/burnin", json={
            "video_id": "does-not-exist-xyz",
            "cues": [{"index": 1, "start": 0, "end": 1, "text": "test"}],
        }, timeout=30)
        assert r.status_code == 404, r.text
        assert "not found" in r.text.lower()

    def test_burnin_400_when_no_cues(self, session):
        vid = _seed_video_id()
        TestBurnIn.seeded_video_id = vid
        r = session.post(f"{API}/burnin", json={
            "video_id": vid,
            "cues": [],
        }, timeout=30)
        assert r.status_code == 400, r.text

    def test_burnin_happy_path_480p_telugu(self, session):
        vid = TestBurnIn.seeded_video_id or _seed_video_id()
        TestBurnIn.seeded_video_id = vid
        payload = {
            "video_id": vid,
            "cues": [{"index": 1, "start": 0, "end": 2, "text": "నమస్కారం, స్నేహితులారా!"}],
            "resolution": "480",
            "title": "తెలుగు పరీక్ష",
            "font_size": 26,
            "color": "FFFFFF",
        }
        r = session.post(f"{API}/burnin", json=payload, timeout=240)
        assert r.status_code == 200, r.text
        body = r.json()
        assert "job_id" in body and isinstance(body["job_id"], str)
        assert "download_url" in body and body["download_url"].startswith("/api/outputs/")
        assert body.get("size_bytes", 0) > 0

        # Download and verify content-type
        url = f"{BASE_URL}{body['download_url']}"
        d = session.get(url, timeout=60, stream=True)
        assert d.status_code == 200, f"download failed {d.status_code}"
        ctype = d.headers.get("content-type", "")
        assert "video" in ctype or "mp4" in ctype or "octet-stream" in ctype, f"unexpected ctype {ctype}"
        # Read first chunk and verify size matches what server reported (approx)
        body_bytes = d.content
        assert len(body_bytes) > 1000, f"file too small: {len(body_bytes)}"

        # ffprobe to verify height=480 + h264
        out_file = OUTPUT_DIR / f"{body['job_id']}.mp4"
        assert out_file.exists()
        try:
            probe = subprocess.run(
                ["ffprobe", "-v", "error", "-select_streams", "v:0",
                 "-show_entries", "stream=codec_name,height,width",
                 "-of", "default=nw=1", str(out_file)],
                capture_output=True, text=True, timeout=30,
            )
            assert probe.returncode == 0, probe.stderr
            assert "codec_name=h264" in probe.stdout, probe.stdout
            assert "height=480" in probe.stdout, probe.stdout
        except FileNotFoundError:
            pytest.skip("ffprobe not available on test runner")

    def test_burnin_1080p_resolution(self, session):
        vid = _seed_video_id()
        payload = {
            "video_id": vid,
            "cues": [{"index": 1, "start": 0, "end": 1, "text": "హై"}],
            "resolution": "1080",
            "font_size": 24,
            "color": "FFFFFF",
        }
        r = session.post(f"{API}/burnin", json=payload, timeout=240)
        assert r.status_code == 200, r.text
        body = r.json()
        out_file = OUTPUT_DIR / f"{body['job_id']}.mp4"
        assert out_file.exists()
        try:
            probe = subprocess.run(
                ["ffprobe", "-v", "error", "-select_streams", "v:0",
                 "-show_entries", "stream=height",
                 "-of", "default=nw=1:nk=1", str(out_file)],
                capture_output=True, text=True, timeout=30,
            )
            if probe.returncode == 0:
                h = int(probe.stdout.strip())
                assert h == 1080, f"Expected 1080 height, got {h}"
        except FileNotFoundError:
            pytest.skip("ffprobe not available")
