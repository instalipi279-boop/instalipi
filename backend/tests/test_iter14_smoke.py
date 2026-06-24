"""Iteration 14 — INSTA LIPI final pre-deploy smoke regression.
Focused on the 5 backend smoke checks requested by the main agent.
"""
import os
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://subtitle-sync-pro.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"


@pytest.fixture(scope="module")
def s():
    return requests.Session()


# 1) GET /api/ -> {message:'INSTA LIPI API', ok:true}
def test_root_returns_insta_lipi_api(s):
    r = s.get(f"{API}/", timeout=30)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body.get("ok") is True
    assert body.get("message") == "INSTA LIPI API", f"Got message={body.get('message')!r}"


# 2) GET /api/health -> {ok:true, ffmpeg:true, telugu_font:true}
def test_health_reports_true(s):
    r = s.get(f"{API}/health", timeout=30)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body.get("ok") is True
    assert body.get("ffmpeg") is True, f"ffmpeg flag: {body}"
    assert body.get("telugu_font") is True, f"telugu_font flag: {body}"


# 3) POST /api/translit/telugu {text:'namaskaram'} -> suggestions with Telugu unicode
def test_translit_namaskaram_returns_telugu(s):
    r = s.post(f"{API}/translit/telugu", json={"text": "namaskaram"}, timeout=60)
    assert r.status_code == 200, r.text
    data = r.json()
    assert isinstance(data.get("suggestions"), list) and len(data["suggestions"]) > 0
    assert any(any(0x0C00 <= ord(c) <= 0x0C7F for c in s_) for s_ in data["suggestions"]), \
        f"No Telugu unicode in suggestions: {data['suggestions']}"


# 4) GET /api/projects -> 200 + array
def test_projects_returns_array(s):
    r = s.get(f"{API}/projects", timeout=30)
    assert r.status_code == 200, r.text
    arr = r.json()
    assert isinstance(arr, list)
    for p in arr:
        assert "_id" not in p, f"Mongo _id leaked: {p}"


# 5) POST /api/burnin with {} -> 422 (validation error confirms endpoint mounted)
def test_burnin_empty_body_returns_422(s):
    r = s.post(f"{API}/burnin", json={}, timeout=30)
    assert r.status_code == 422, f"Expected 422, got {r.status_code}: {r.text[:300]}"
