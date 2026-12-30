"""NASVEN Pururupa — Python Media, Document & AI Agent Worker.

Runs identically on:
1) Always-on serverful Compute Engine VM (via Docker Compose), OR
2) Managed Cloud Run (`--min-instances 1` always-warm or `--min-instances 0` idle ₹0).

Called privately by Firebase App Hosting (Next.js API routes) using Google Cloud
IAM ID tokens (`--no-allow-unauthenticated`).

RULES/PROJECT_RULES.md compliance:
- Paid video generation and voice cloning remain disabled (HTTP 503) until
  explicit Director approval (`PURURUPA_ENABLE_PAID_WORKER_MODELS=true`).
- Voice cloning requests strictly require explicit speaker consent.
"""

from __future__ import annotations

import os
import shutil
from typing import Literal, Optional
from urllib.parse import unquote

from fastapi import FastAPI, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from extractors import (
    DIRECT_UPLOAD_LIMIT_ERROR,
    MAX_DIRECT_UPLOAD_BYTES,
    MAX_STORAGE_EXTRACT_BYTES,
    extract_content,
)

app = FastAPI(
    title="NASVEN Pururupa Media & Extraction Worker",
    version="0.2.0",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)


def _paid_models_enabled() -> bool:
    return os.getenv("PURURUPA_ENABLE_PAID_WORKER_MODELS", "false").lower() == "true"


class MediaJobRequest(BaseModel):
    job_id: str = Field(min_length=4, max_length=128)
    project_id: str = Field(min_length=1, max_length=128)
    owner_id: str = Field(
        min_length=1,
        max_length=128,
        pattern=r"^[a-zA-Z0-9_-]{1,128}$",
    )
    kind: Literal["ffmpeg_render", "ai_video_generate", "voice_clone"]
    idempotency_key: str = Field(min_length=8, max_length=128)
    input_storage_path: Optional[str] = Field(default=None, max_length=512)
    prompt: Optional[str] = Field(default=None, max_length=1200)
    duration_sec: float = Field(default=10.0, ge=1.0, le=120.0)
    aspect_ratio: Literal["16:9", "9:16", "1:1", "4:3"] = "9:16"
    voice_consent_confirmed: bool = False


def _is_safe_owner_storage_path(path: str, owner_id: str) -> bool:
    """Validates storage paths strictly against owner prefix and N-level traversal encodings."""
    prefix = f"users/{owner_id}/"
    current = path
    for _ in range(6):
        if (
            "\x00" in current
            or "\\" in current
            or not current.startswith(prefix)
            or ".." in current.split("/")
        ):
            return False
        lowered = current.lower()
        if any(token in lowered for token in ("%2e%2e", "%2f", "%5c", "%00")):
            return False
        decoded = unquote(current)
        if decoded == current:
            return True
        current = decoded
    # Reject paths that still mutate after 5 decoding rounds (deeply nested encoding).
    return False


@app.get("/health")
def health() -> dict[str, object]:
    """Liveness and FFmpeg readiness probe for Cloud Run / Compute Engine."""
    return {
        "status": "ok",
        "service": "nasven-pururupa-worker",
        "version": "0.2.0",
        "ffmpeg_available": shutil.which("ffmpeg") is not None,
        "ffprobe_available": shutil.which("ffprobe") is not None,
        "paid_models_enabled": _paid_models_enabled(),
    }


@app.get("/capabilities")
def capabilities() -> dict[str, object]:
    """Honest status report of worker extraction & media capabilities."""
    paid = _paid_models_enabled()
    return {
        "ffmpeg_available": shutil.which("ffmpeg") is not None,
        "ffprobe_available": shutil.which("ffprobe") is not None,
        "max_direct_upload_bytes": MAX_DIRECT_UPLOAD_BYTES,
        "max_extract_bytes": MAX_DIRECT_UPLOAD_BYTES,
        "max_storage_extract_bytes_phase2": MAX_STORAGE_EXTRACT_BYTES,
        "cloud_run_http1_limit_note": (
            "Google Cloud Run की HTTP/1 अनुरोध सीमा 32 MiB है; इसलिए सीधा multipart "
            "अपलोड 30 MiB पर सीमित है। 30–50 MB की फ़ाइलें Phase 2 में Firebase Storage "
            "(storage_path) के माध्यम से प्रोसेस होंगी।"
        ),
        "capabilities": [
            {
                "id": "extract_content",
                "title": "वीडियो, ऑडियो, इमेज, PDF और दस्तावेज़ एक्सट्रैक्शन",
                "status": "live",
                "endpoint": "/extract",
                "formats": ["mp4", "mov", "webm", "mp3", "wav", "m4a", "png", "jpg", "webp", "pdf", "docx", "txt", "md", "csv", "json", "srt", "vtt"],
            },
            {
                "id": "ffmpeg_render",
                "title": "वीडियो ट्रिम, मर्ज व रेंडर (FFmpeg)",
                "status": "blueprint_ready",
            },
            {
                "id": "ai_video_generate",
                "title": "AI वीडियो निर्माण",
                "status": "live" if paid else "approval_required",
            },
            {
                "id": "voice_clone",
                "title": "सहमति-आधारित वॉइस क्लोनिंग",
                "status": "live" if paid else "approval_required",
                "safeguard": "वक्ता की स्पष्ट सहमति के बिना अवरुद्ध।",
            },
        ],
    }


@app.post("/extract")
async def extract_upload(file: UploadFile = File(...)) -> dict[str, object]:
    """Extracts structured metadata, text, and AI-agent-ready chunks from any supported file."""
    data = await file.read(MAX_DIRECT_UPLOAD_BYTES + 1)
    if len(data) > MAX_DIRECT_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail=DIRECT_UPLOAD_LIMIT_ERROR,
        )
    try:
        return await run_in_threadpool(
            extract_content,
            data=data,
            filename=file.filename or "upload",
            content_type=file.content_type or "",
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/jobs/dispatch")
def dispatch_job(job: MediaJobRequest) -> dict[str, object]:
    """Validates job request and enforces consent & cost gates before execution."""
    if job.input_storage_path and not _is_safe_owner_storage_path(
        job.input_storage_path, job.owner_id
    ):
        raise HTTPException(
            status_code=403,
            detail="इनपुट मीडिया पथ उपयोगकर्ता के अपने संग्रह क्षेत्र के बाहर है।",
        )

    if job.kind == "voice_clone" and not job.voice_consent_confirmed:
        raise HTTPException(
            status_code=400,
            detail="वॉइस क्लोनिंग से पहले वक्ता की स्पष्ट सहमति और गैर-प्रतिरूपण पुष्टि अनिवार्य है।",
        )

    if job.kind in {"ai_video_generate", "voice_clone"} and not _paid_models_enabled():
        raise HTTPException(
            status_code=503,
            detail={
                "code": "APPROVAL_REQUIRED",
                "error": "यह सुविधा सशुल्क/Phase 2 श्रेणी में है। डायरेक्टर अनुमोदन के बिना निष्क्रिय है।",
            },
        )

    return {
        "accepted": False,
        "code": "WORKER_EXECUTION_PENDING_PHASE2",
        "job_id": job.job_id,
        "kind": job.kind,
        "message": "वर्कर कॉन्ट्रैक्ट सत्यापित हो गया; लाइव रेंडरिंग पाइपलाइन Phase 2 में सक्रिय होगी।",
    }
