"""Pure-Python & FFmpeg multi-format extraction engine for NASVEN Pururupa.

Supports extracting structured content for the Pururupa AI agent pipeline from:
- Video (metadata via ffprobe, optional audio track extraction via ffmpeg)
- Audio (metadata via ffprobe)
- Image (dimensions, format, mode, size via Pillow)
- PDF (page count and clean text via pypdf)
- Documents (.txt, .md, .csv, .json, .docx)

All limits are bounded to prevent memory exhaustion / DoS.
"""

from __future__ import annotations

import io
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any

MAX_DIRECT_UPLOAD_BYTES = 30 * 1024 * 1024  # 30 MiB (safe margin under Cloud Run 32 MiB HTTP/1 limit)
MAX_EXTRACT_BYTES = MAX_DIRECT_UPLOAD_BYTES
MAX_STORAGE_EXTRACT_BYTES = 50 * 1024 * 1024  # 50 MiB ceiling for Phase 2 Firebase Storage (storage_path)
MAX_AUDIO_SNIPPET_SECONDS = 60
DIRECT_UPLOAD_LIMIT_ERROR = (
    "सीधे HTTP/1 अपलोड की सीमा 30 MiB है (Cloud Run 32 MiB HTTP/1 सीमा के कारण)। "
    "30–50 MB की फ़ाइलों के लिए Phase 2 में Firebase Storage (storage_path) का उपयोग होगा।"
)
MAX_TEXT_CHARS = 100_000
CHUNK_SIZE_CHARS = 1_200
CHUNK_OVERLAP_CHARS = 150

TEXT_EXTENSIONS = {".txt", ".md", ".csv", ".json", ".srt", ".vtt"}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".tiff"}
AUDIO_EXTENSIONS = {".mp3", ".wav", ".m4a", ".ogg", ".flac", ".aac"}
VIDEO_EXTENSIONS = {".mp4", ".mov", ".webm", ".mkv", ".avi"}
DOCX_EXTENSIONS = {".docx"}
PDF_EXTENSIONS = {".pdf"}


def chunk_text(
    text: str,
    chunk_size: int = CHUNK_SIZE_CHARS,
    overlap: int = CHUNK_OVERLAP_CHARS,
) -> list[dict[str, Any]]:
    """Splits extracted text into bounded overlapping chunks for AI agent use."""
    cleaned = text.strip()
    if not cleaned:
        return []

    safe_overlap = min(max(overlap, 0), max(chunk_size // 2, 0))
    step = max(chunk_size - safe_overlap, 1)
    chunks: list[dict[str, Any]] = []
    start = 0
    idx = 0
    while start < len(cleaned) and idx < 200:
        end = min(start + chunk_size, len(cleaned))
        chunks.append(
            {
                "index": idx,
                "start_char": start,
                "end_char": end,
                "text": cleaned[start:end],
            }
        )
        if end >= len(cleaned):
            break
        start += step
        idx += 1
    return chunks


def detect_kind(filename: str, content_type: str = "") -> str:
    """Detects high-level media/document kind from extension and MIME type."""
    ext = Path(filename).suffix.lower()
    mime = (content_type or "").lower()

    if ext in PDF_EXTENSIONS or mime == "application/pdf":
        return "pdf"
    if ext in DOCX_EXTENSIONS or "wordprocessingml.document" in mime:
        return "docx"
    if ext in TEXT_EXTENSIONS or mime.startswith("text/") or mime == "application/json":
        return "document"
    if ext in IMAGE_EXTENSIONS or mime.startswith("image/"):
        return "image"
    if ext in AUDIO_EXTENSIONS or mime.startswith("audio/"):
        return "audio"
    if ext in VIDEO_EXTENSIONS or mime.startswith("video/"):
        return "video"
    return "unsupported"


def _probe_media_metadata(file_path: str) -> dict[str, Any]:
    """Extracts video/audio stream metadata using ffprobe when available."""
    ffprobe = shutil.which("ffprobe")
    if not ffprobe:
        return {"ffprobe_available": False}

    cmd = [
        ffprobe,
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        file_path,
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30, check=False)
    except (subprocess.TimeoutExpired, OSError):
        return {"ffprobe_available": True, "probe_ok": False}

    if proc.returncode != 0 or not proc.stdout:
        return {"ffprobe_available": True, "probe_ok": False}

    try:
        data = json.loads(proc.stdout)
    except (json.JSONDecodeError, ValueError, TypeError):
        return {"ffprobe_available": True, "probe_ok": False}

    if not isinstance(data, dict):
        return {"ffprobe_available": True, "probe_ok": False}

    fmt = data.get("format") if isinstance(data.get("format"), dict) else {}
    raw_streams = data.get("streams")
    streams = raw_streams if isinstance(raw_streams, list) else []
    video_streams = [s for s in streams if isinstance(s, dict) and s.get("codec_type") == "video"]
    audio_streams = [s for s in streams if isinstance(s, dict) and s.get("codec_type") == "audio"]

    duration_sec: float | None = None
    if fmt.get("duration") is not None:
        try:
            duration_sec = float(fmt["duration"])
        except (ValueError, TypeError):
            duration_sec = None

    result: dict[str, Any] = {
        "ffprobe_available": True,
        "probe_ok": True,
        "format_name": fmt.get("format_name"),
        "duration_sec": duration_sec,
        "has_video": len(video_streams) > 0,
        "has_audio": len(audio_streams) > 0,
    }
    if video_streams:
        vs = video_streams[0]
        result["width"] = vs.get("width")
        result["height"] = vs.get("height")
        result["video_codec"] = vs.get("codec_name")
    if audio_streams:
        aus = audio_streams[0]
        result["audio_codec"] = aus.get("codec_name")
        result["sample_rate"] = aus.get("sample_rate")
        result["channels"] = aus.get("channels")
    return result


def extract_audio_snippet_wav(
    video_bytes: bytes,
    suffix: str = ".mp4",
    max_seconds: int = MAX_AUDIO_SNIPPET_SECONDS,
) -> bytes | None:
    """Extracts a bounded mono 16 kHz WAV audio snippet via ffmpeg (safe list args).

    Returns None gracefully when video_bytes is empty, ffmpeg is unavailable,
    conversion fails, or conversion exceeds the 30-second timeout.
    Raises ValueError if video_bytes exceeds MAX_DIRECT_UPLOAD_BYTES (30 MiB).
    """
    if not video_bytes:
        return None
    if len(video_bytes) > MAX_DIRECT_UPLOAD_BYTES:
        raise ValueError(DIRECT_UPLOAD_LIMIT_ERROR)

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return None

    normalized_suffix = suffix.lower() if suffix else ".mp4"
    if not normalized_suffix.startswith("."):
        normalized_suffix = f".{normalized_suffix}"
    if (
        normalized_suffix not in VIDEO_EXTENSIONS
        and normalized_suffix not in AUDIO_EXTENSIONS
    ):
        normalized_suffix = ".mp4"

    safe_seconds = min(max(int(max_seconds), 1), MAX_AUDIO_SNIPPET_SECONDS)
    in_path = ""
    out_path = ""
    try:
        with tempfile.NamedTemporaryFile(suffix=normalized_suffix, delete=False) as tmp_in:
            tmp_in.write(video_bytes)
            in_path = tmp_in.name
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp_out:
            out_path = tmp_out.name

        cmd = [
            ffmpeg,
            "-y",
            "-i",
            in_path,
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-t",
            str(safe_seconds),
            out_path,
        ]
        proc = subprocess.run(
            cmd,
            capture_output=True,
            timeout=30,
            check=False,
            shell=False,
        )
        if (
            proc.returncode != 0
            or not os.path.exists(out_path)
            or os.path.getsize(out_path) == 0
        ):
            return None
        with open(out_path, "rb") as f:
            return f.read()
    except (subprocess.TimeoutExpired, OSError):
        return None
    finally:
        for path in (in_path, out_path):
            if path and os.path.exists(path):
                os.remove(path)


def extract_content(
    data: bytes,
    filename: str,
    content_type: str = "",
) -> dict[str, Any]:
    """Extracts structured metadata, text, and AI-ready chunks from uploaded bytes."""
    if len(data) <= 0:
        raise ValueError("फ़ाइल खाली है।")
    if len(data) > MAX_DIRECT_UPLOAD_BYTES:
        raise ValueError(DIRECT_UPLOAD_LIMIT_ERROR)

    kind = detect_kind(filename, content_type)
    if kind == "unsupported":
        raise ValueError(f"असमर्थित फ़ाइल प्रारूप: {Path(filename).suffix or content_type}")

    safe_name = Path(filename).name[:180]
    metadata: dict[str, Any] = {
        "filename": safe_name,
        "size_bytes": len(data),
        "content_type": content_type or None,
    }
    text = ""
    truncated = False

    if kind == "document":
        text = data.decode("utf-8", errors="replace")
        metadata["line_count"] = text.count("\n") + 1
        if Path(safe_name).suffix.lower() == ".json":
            try:
                parsed = json.loads(text)
                metadata["json_root_type"] = type(parsed).__name__
            except json.JSONDecodeError:
                metadata["json_valid"] = False

    elif kind == "pdf":
        from pypdf import PdfReader  # type: ignore[import-not-found]

        reader = PdfReader(io.BytesIO(data))
        metadata["page_count"] = len(reader.pages)
        parts: list[str] = []
        total_len = 0
        for page in reader.pages:
            page_text = page.extract_text() or ""
            parts.append(page_text)
            total_len += len(page_text)
            if total_len >= MAX_TEXT_CHARS:
                truncated = True
                break
        text = "\n\n".join(parts)

    elif kind == "docx":
        from docx import Document  # type: ignore[import-not-found]

        doc = Document(io.BytesIO(data))
        paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
        metadata["paragraph_count"] = len(paragraphs)
        text = "\n".join(paragraphs)

    elif kind == "image":
        from PIL import Image  # type: ignore[import-not-found]

        with Image.open(io.BytesIO(data)) as img:
            metadata["width"] = img.width
            metadata["height"] = img.height
            metadata["format"] = img.format
            metadata["mode"] = img.mode

    elif kind in {"video", "audio"}:
        suffix = Path(safe_name).suffix.lower() or (".mp4" if kind == "video" else ".wav")
        tmp_path = ""
        try:
            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
                tmp.write(data)
                tmp_path = tmp.name
            metadata.update(_probe_media_metadata(tmp_path))
        finally:
            if tmp_path and os.path.exists(tmp_path):
                os.remove(tmp_path)

    if len(text) > MAX_TEXT_CHARS:
        text = text[:MAX_TEXT_CHARS]
        truncated = True

    metadata["text_truncated"] = truncated
    metadata["char_count"] = len(text)
    chunks = chunk_text(text) if text else []

    return {
        "ok": True,
        "kind": kind,
        "metadata": metadata,
        "text": text,
        "chunks": chunks,
        "chunk_count": len(chunks),
        "ready_for_agent": True,
    }
