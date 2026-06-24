# TeluguSync Pro — PRD

## Overview
Mobile (Expo / React Native) app that takes an uploaded video and auto-generates accurate, lip-synced **Telugu (తెలుగు)** subtitles via Google Gemini multimodal, then lets the user style, preview, and export them.

## Core Flow
1. **Upload** a video from device gallery.
2. **Generate** — backend uploads the video to Gemini 2.5 Pro which returns SRT-formatted Telugu cues; parsed into JSON cues.
3. **Preview** with live scrubbing — subtitles and custom title burn in on top of the video inside a safe-area frame.
4. **Style** via bottom sheet: text color, gradient background (2 colors + angle slider), font, size, block & line alignment, wrap mode, 12 entrance animations, 9 text effects.
5. **Custom Telugu title** with Google-Input-Tools-style transliteration (type "namaskaram" → tap నమస్కారం).
6. **Safe-area overlay** with presets (9:16, 1:1, 16:9, Cinema 2.39:1, Custom) + adjustable safe margin.
7. **Lip-sync QA** toggle: per-cue severity blocks (green/amber/red), syllable ticks, click-to-seek.
8. **Export** .SRT (always) plus JSON/CSV of QA report (when QA on).
9. **Share presets** chips for WhatsApp 9:16, Reels 9:16, Square 1:1, YouTube 16:9 — switch frame for preview.

## Tech
- **Backend**: FastAPI + Motor (MongoDB) + emergentintegrations (Gemini 2.5 Pro for video → SRT; Gemini 2.5 Flash for transliteration).
- **Frontend**: Expo SDK 54, expo-router, expo-video, expo-image-picker, expo-linear-gradient, @react-native-community/slider, @expo/vector-icons.
- **Storage**: MongoDB `projects` collection (no `_id` leak).
- **Uploads**: served from `/api/uploads/*`.

## API
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/` | Health |
| POST | `/api/subtitles/generate` (multipart) | Upload video → Telugu cues |
| POST | `/api/translit/telugu` | English phonetic → Telugu suggestions |
| POST | `/api/projects` | Save project |
| GET | `/api/projects` | List projects |
| GET | `/api/projects/{id}` | Fetch one |
| GET | `/api/uploads/{file}` | Serve uploaded videos |

## Scope honestly stated
- Burning subtitles into an MP4 server-side is **not** implemented (would need ffmpeg). The app exports `.SRT` for use in any standard player and offers a fully-styled live in-app preview.
- Social media URL ingestion is intentionally not supported (unreliable on mobile runtime); upload-only.
