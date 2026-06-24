"""Backend tests for TeluguSync Pro API.
Covers: health, transliteration, projects CRUD, static uploads, subtitle generation.
"""
import os
import io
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
            r = session.post(f"{API}/subtitles/generate", files=files, timeout=180)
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
