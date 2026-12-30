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
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any

MAX_DIRECT_UPLOAD_BYTES = 30 * 1024 * 1024  # 30 MiB (safe margin under Cloud Run 32 MiB HTTP/1 limit)
MAX_EXTRACT_BYTES = MAX_DIRECT_UPLOAD_BYTES
MAX_STORAGE_EXTRACT_BYTES = 50 * 1024 * 1024  # 50 MiB ceiling for Phase 2 Firebase Storage (storage_path)
MAX_AUDIO_SNIPPET_SECONDS = 60
MAX_WAV_SNIPPET_BYTES = 2 * 1024 * 1024  # 60s * 16kHz * 16-bit mono PCM (~1.92 MB)
MAX_IMAGE_PIXELS = 40_000_000  # 40 MP cap to prevent decompression bombs on 1 GiB Cloud Run
MAX_DOCX_ENTRIES = 1_000
MAX_DOCX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024  # 50 MiB uncompressed ceiling
MAX_DOCX_PARAGRAPHS = 5_000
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


def _safe_remove(path: str) -> None:
    """Removes a temp file without letting cleanup OSErrors mask caller errors."""
    if not path:
        return
    try:
        os.remove(path)
    except OSError:
        pass


def _sanitize_media_suffix(suffix: str, kind: str = "video") -> str:
    """Allowlists audio/video temp suffixes even when detected via MIME header."""
    normalized = (suffix or "").strip().lower()
    if normalized and not normalized.startswith("."):
        normalized = f".{normalized}"
    if normalized in VIDEO_EXTENSIONS or normalized in AUDIO_EXTENSIONS:
        return normalized
    return ".wav" if kind == "audio" else ".mp4"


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
        "-protocol_whitelist",
        "file,pipe",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        file_path,
    ]
    try:
        # ffprobe does not accept -nostdin; stdin=DEVNULL closes stdin cleanly.
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            stdin=subprocess.DEVNULL,
            timeout=30,
            check=False,
        )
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

    normalized_suffix = _sanitize_media_suffix(suffix, kind="video")
    if isinstance(max_seconds, bool):
        parsed_seconds = MAX_AUDIO_SNIPPET_SECONDS
    else:
        try:
            parsed_seconds = int(max_seconds)
        except (TypeError, ValueError):
            parsed_seconds = MAX_AUDIO_SNIPPET_SECONDS
    safe_seconds = min(max(parsed_seconds, 1), MAX_AUDIO_SNIPPET_SECONDS)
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
            "-nostdin",
            "-protocol_whitelist",
            "file,pipe",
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
            stdin=subprocess.DEVNULL,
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
            wav_bytes = f.read(MAX_WAV_SNIPPET_BYTES + 1)
        if len(wav_bytes) > MAX_WAV_SNIPPET_BYTES:
            return None
        return wav_bytes
    except (subprocess.TimeoutExpired, OSError):
        return None
    finally:
        for path in (in_path, out_path):
            _safe_remove(path)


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
        from pypdf.errors import (  # type: ignore[import-not-found]
            FileNotDecryptedError,
            PdfReadError,
        )

        try:
            reader = PdfReader(io.BytesIO(data))
            if getattr(reader, "is_encrypted", False):
                raise ValueError("एन्क्रिप्टेड/पासवर्ड-सुरक्षित PDF फ़ाइल समर्थित नहीं है।")
            metadata["page_count"] = len(reader.pages)
            parts: list[str] = []
            total_len = 0
            for page in reader.pages:
                sep_len = 2 if parts else 0
                remaining = MAX_TEXT_CHARS - total_len - sep_len
                if remaining <= 0:
                    truncated = True
                    break
                page_text = page.extract_text() or ""
                if len(page_text) > remaining:
                    parts.append(page_text[:remaining])
                    total_len += sep_len + remaining
                    truncated = True
                    break
                parts.append(page_text)
                total_len += sep_len + len(page_text)
            text = "\n\n".join(parts)
        except ValueError:
            raise
        except (PdfReadError, FileNotDecryptedError, KeyError, OSError, TypeError) as exc:
            raise ValueError("PDF फ़ाइल अमान्य या क्षतिग्रस्त है।") from exc

    elif kind == "docx":
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                infos = archive.infolist()
                if len(infos) > MAX_DOCX_ENTRIES:
                    raise ValueError("DOCX फ़ाइल में अत्यधिक आंतरिक प्रविष्टियाँ हैं।")
                total_uncompressed = 0
                for info in infos:
                    if info.file_size < 0:
                        raise ValueError("DOCX फ़ाइल की सामग्री अमान्य है।")
                    total_uncompressed += info.file_size
                    if total_uncompressed > MAX_DOCX_UNCOMPRESSED_BYTES:
                        raise ValueError(
                            "DOCX फ़ाइल अनकंप्रेस होने पर 50 MiB की सुरक्षित सीमा से अधिक है।"
                        )
        except ValueError:
            raise
        except (zipfile.BadZipFile, zipfile.LargeZipFile, OSError) as exc:
            raise ValueError("DOCX फ़ाइल अमान्य या क्षतिग्रस्त है।") from exc

        from docx import Document  # type: ignore[import-not-found]
        from docx.opc.exceptions import PackageNotFoundError  # type: ignore[import-not-found]

        try:
            doc = Document(io.BytesIO(data))
            paragraphs: list[str] = []
            total_len = 0
            for idx, para in enumerate(doc.paragraphs):
                if idx >= MAX_DOCX_PARAGRAPHS:
                    truncated = True
                    break
                para_text = para.text
                if not para_text.strip():
                    continue
                sep_len = 1 if paragraphs else 0
                remaining = MAX_TEXT_CHARS - total_len - sep_len
                if remaining <= 0:
                    truncated = True
                    break
                if len(para_text) > remaining:
                    paragraphs.append(para_text[:remaining])
                    total_len += sep_len + remaining
                    truncated = True
                    break
                paragraphs.append(para_text)
                total_len += sep_len + len(para_text)
            metadata["paragraph_count"] = len(paragraphs)
            text = "\n".join(paragraphs)
        except ValueError:
            raise
        except Exception as exc:
            # python-docx uses lxml, which raises XMLSyntaxError/LxmlError outside stdlib ET.ParseError.
            err_name = type(exc).__name__
            if isinstance(
                exc,
                (PackageNotFoundError, zipfile.BadZipFile, ET.ParseError, KeyError, OSError, TypeError),
            ) or err_name in {"XMLSyntaxError", "LxmlError"}:
                raise ValueError("DOCX फ़ाइल पार्स नहीं हो सकी (अमान्य या क्षतिग्रस्त प्रारूप)।") from exc
            raise

    elif kind == "image":
        import PIL  # type: ignore[import-not-found]
        from PIL import Image  # type: ignore[import-not-found]

        Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS
        try:
            with Image.open(io.BytesIO(data)) as img:
                if img.width <= 0 or img.height <= 0 or (img.width * img.height) > MAX_IMAGE_PIXELS:
                    raise ValueError("इमेज का रिज़ॉल्यूशन सुरक्षित सीमा (40 MP) से अधिक है।")
                metadata["width"] = img.width
                metadata["height"] = img.height
                metadata["format"] = img.format
                metadata["mode"] = img.mode
        except ValueError:
            raise
        except (
            PIL.UnidentifiedImageError,
            Image.DecompressionBombError,
            OSError,
            SyntaxError,
            TypeError,
        ) as exc:
            raise ValueError("इमेज फ़ाइल अमान्य, क्षतिग्रस्त, या अत्यधिक बड़ी है।") from exc

    elif kind in {"video", "audio"}:
        suffix = _sanitize_media_suffix(Path(safe_name).suffix, kind=kind)
        tmp_path = ""
        try:
            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
                tmp.write(data)
                tmp_path = tmp.name
            metadata.update(_probe_media_metadata(tmp_path))
        finally:
            _safe_remove(tmp_path)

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
