"""FFmpeg 9:16 MP4 render composition for NASVEN Pururupa worker.

Sync v1 pipeline: Next.js route (auth + paid gate + Jyotish approval gate)
multipart-uploads project media (+ optional voiceover audio) here; this
module composes a 1080x1920 MP4 (scale/crop, subtitle burn-in, optional
title/branding drawtext) and returns the file bytes to the caller.
Durable queue (Cloud Tasks) + Cloud Storage output come in a later phase;
the job record on the Next.js side already carries the fields for that.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from pathlib import Path

CANVAS_WIDTH = 1080
CANVAS_HEIGHT = 1920
MAX_MEDIA_BYTES = 50 * 1024 * 1024
MAX_AUDIO_BYTES = 25 * 1024 * 1024
MAX_OUTPUT_BYTES = 100 * 1024 * 1024
MAX_RENDER_DURATION_SEC = 180
RENDER_TIMEOUT_SEC = 120

_VIDEO_EXTENSIONS = {".mp4", ".mov", ".webm", ".mkv", ".m4v"}
_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
_AUDIO_EXTENSIONS = {".mp3", ".wav", ".m4a", ".ogg", ".aac", ".flac"}


class RenderError(Exception):
    """Render failure carrying an HTTP status/code safe to surface to the caller."""

    def __init__(self, message: str, status_code: int = 422, code: str = "RENDER_FAILED") -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


def media_kind_from_mime_or_name(mime_type: str, file_name: str) -> str | None:
    mime = (mime_type or "").strip().lower()
    if mime.startswith("image/"):
        return "image"
    if mime.startswith("video/"):
        return "video"
    ext = Path(file_name or "").suffix.lower()
    if ext in _IMAGE_EXTENSIONS:
        return "image"
    if ext in _VIDEO_EXTENSIONS:
        return "video"
    return None


def is_audio_upload(mime_type: str, file_name: str) -> bool:
    mime = (mime_type or "").strip().lower()
    if mime.startswith("audio/"):
        return True
    return Path(file_name or "").suffix.lower() in _AUDIO_EXTENSIONS


def suffix_for_upload(file_name: str, fallback: str) -> str:
    ext = Path(file_name or "").suffix.lower()
    if ext in _VIDEO_EXTENSIONS | _IMAGE_EXTENSIONS | _AUDIO_EXTENSIONS:
        return ext
    return fallback


def _clamp_seconds(value: object, fallback: float) -> float:
    try:
        num = float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return fallback
    if num != num or num in (float("inf"), float("-inf")):
        return fallback
    return max(0.0, min(7200.0, num))


def format_srt_time(seconds: float) -> str:
    total_ms = int(round(max(0.0, float(seconds)) * 1000))
    hours, rem = divmod(total_ms, 3_600_000)
    minutes, rem = divmod(rem, 60_000)
    secs, ms = divmod(rem, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{ms:03d}"


def parse_subtitle_cues(raw_json: str) -> list[dict[str, object]]:
    """Parse + clamp subtitles JSON (mirror of lib/render-jobs.ts rules)."""
    if not raw_json or not raw_json.strip():
        return []
    try:
        parsed = json.loads(raw_json)
    except (json.JSONDecodeError, TypeError) as exc:
        raise RenderError("सबटाइटल डेटा अमान्य है।", 400, "INVALID_SUBTITLES") from exc
    if not isinstance(parsed, list):
        raise RenderError("सबटाइटल डेटा अमान्य है।", 400, "INVALID_SUBTITLES")

    cues: list[dict[str, object]] = []
    for idx, entry in enumerate(parsed[:200]):
        if not isinstance(entry, dict):
            continue
        text = str(entry.get("text") or "").strip()[:400]
        if not text:
            continue
        start = _clamp_seconds(entry.get("startSec"), float(idx * 3))
        end = _clamp_seconds(entry.get("endSec"), start + 3)
        if end <= start:
            end = min(7200.0, start + 1)
        if end <= start:
            continue
        cues.append({"startSec": start, "endSec": end, "text": text})
    cues.sort(key=lambda cue: float(cue["startSec"]))
    return cues


def build_srt(cues: list[dict[str, object]]) -> str:
    blocks: list[str] = []
    for i, cue in enumerate(cues, start=1):
        blocks.append(
            f"{i}\n{format_srt_time(float(cue['startSec']))} --> {format_srt_time(float(cue['endSec']))}\n{cue['text']}\n"
        )
    return "\n".join(blocks)


def escape_drawtext_text(text: str) -> str:
    cleaned = " ".join(str(text).split())
    return (
        cleaned.replace("\\", "\\\\")
        .replace(":", "\\:")
        .replace("'", "\\'")
        .replace("%", "\\%")
        .replace("[", "\\[")
        .replace("]", "\\]")
    )


def _escape_filter_path(path: Path) -> str:
    text = str(path).replace("\\", "/")
    return text.replace(":", "\\:").replace("'", "\\'")


def _find_font() -> str | None:
    env_font = os.getenv("RENDER_FONT_PATH", "").strip()
    candidates = [
        env_font,
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\arial.ttf",
    ]
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            return candidate
    return None


def _run_ffprobe_json(args: list[str]) -> dict:
    proc = subprocess.run(args, capture_output=True, text=True, timeout=30, check=False)
    if proc.returncode != 0:
        raise RenderError("मीडिया जाँच विफल रही।", 400, "INVALID_MEDIA")
    try:
        return json.loads(proc.stdout or "{}")
    except json.JSONDecodeError as exc:
        raise RenderError("मीडिया जाँच विफल रही।", 400, "INVALID_MEDIA") from exc


def probe_video(path: Path) -> dict[str, object]:
    data = _run_ffprobe_json(
        [
            "ffprobe", "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream=width,height,codec_type",
            "-show_entries", "format=duration",
            "-of", "json", str(path),
        ]
    )
    streams = data.get("streams") or []
    if not streams:
        raise RenderError("इनपुट में मान्य इमेज/वीडियो नहीं मिला।", 400, "INVALID_MEDIA")
    duration_raw = ((data.get("format") or {}).get("duration"))
    try:
        duration = float(duration_raw) if duration_raw is not None else None
    except (TypeError, ValueError):
        duration = None
    return {
        "width": streams[0].get("width"),
        "height": streams[0].get("height"),
        "durationSec": duration,
    }


def probe_duration(path: Path) -> float | None:
    data = _run_ffprobe_json(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)]
    )
    raw = (data.get("format") or {}).get("duration")
    try:
        return float(raw) if raw is not None else None
    except (TypeError, ValueError):
        return None


def compose_render_mp4(
    *,
    media_path: Path,
    media_kind: str,
    audio_path: Path | None,
    cues: list[dict[str, object]],
    title: str,
    branding_text: str,
    output_path: Path,
) -> dict[str, object]:
    """Compose a 1080x1920 MP4 from media (+audio/subtitles/title) on disk."""
    if shutil.which("ffmpeg") is None or shutil.which("ffprobe") is None:
        raise RenderError("वर्कर पर FFmpeg उपलब्ध नहीं है।", 503, "FFMPEG_UNAVAILABLE")

    info = probe_video(media_path)

    # Duration policy (cost guard): effective output length is the shortest
    # authoritative duration (audio/video probe), else cue end / default 5s.
    # FFmpeg runs with -shortest when audio is present, so reported duration
    # must reflect the effective (cut) length, not the longest input.
    audio_duration = probe_duration(audio_path) if audio_path is not None else None
    raw_video_duration = info.get("durationSec")
    video_duration = (
        float(raw_video_duration)
        if media_kind == "video" and isinstance(raw_video_duration, (int, float))
        else None
    )
    if audio_duration is not None and video_duration is not None:
        target_duration = min(audio_duration, video_duration)
        apply_t = False  # -shortest handles trimming
    elif audio_duration is not None:
        target_duration = audio_duration
        apply_t = False  # image loop + -shortest follows audio
    elif video_duration is not None:
        target_duration = video_duration
        apply_t = True  # explicit trim guard for video-only renders
    else:
        cue_end = max((float(cue["endSec"]) for cue in cues), default=0.0)
        target_duration = cue_end if cue_end > 0 else 5.0
        apply_t = media_kind == "image"
    if target_duration > MAX_RENDER_DURATION_SEC:
        raise RenderError(
            "रेंडर अवधि अधिकतम 180 सेकंड तक सीमित है।",
            413,
            "RENDER_DURATION_TOO_LARGE",
        )

    workdir = output_path.parent
    filters: list[str] = [
        f"scale={CANVAS_WIDTH}:{CANVAS_HEIGHT}:force_original_aspect_ratio=increase",
        f"crop={CANVAS_WIDTH}:{CANVAS_HEIGHT}",
        "setsar=1",
        "fps=30",
    ]
    if cues:
        (workdir / "subs.srt").write_text(build_srt(cues), encoding="utf-8")
        filters.append(
            "subtitles=subs.srt:force_style="
            "'FontSize=30,PrimaryColour=&HFFFFFF,OutlineColour=&H80000000,Outline=2,Alignment=2,MarginV=56'"
        )

    font = _find_font()
    if font and title.strip():
        filters.append(
            "drawtext="
            f"fontfile='{_escape_filter_path(Path(font))}':"
            f"text='{escape_drawtext_text(title.strip()[:120])}':"
            "fontcolor=white:fontsize=62:x=(w-text_w)/2:y=72:"
            "box=1:boxcolor=black@0.45:boxborderw=18"
        )
    if font and branding_text.strip():
        filters.append(
            "drawtext="
            f"fontfile='{_escape_filter_path(Path(font))}':"
            f"text='{escape_drawtext_text(branding_text.strip()[:120])}':"
            "fontcolor=white:fontsize=36:x=w-tw-40:y=h-150:"
            "box=1:boxcolor=black@0.45:boxborderw=12"
        )

    cmd: list[str] = ["ffmpeg", "-y", "-v", "error"]
    if media_kind == "image":
        cmd += ["-loop", "1", "-framerate", "30"]
    cmd += ["-i", str(media_path)]
    if audio_path is not None:
        cmd += ["-i", str(audio_path)]
    cmd += [
        "-filter_complex", f"[0:v]{','.join(filters)}[v]",
        "-map", "[v]",
    ]
    if audio_path is not None:
        cmd += ["-map", "1:a:0", "-c:a", "aac", "-b:a", "128k", "-shortest"]
    cmd += [
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "medium",
        "-crf", "20", "-r", "30", "-movflags", "+faststart",
    ]
    if apply_t:
        cmd += ["-t", f"{target_duration:.3f}"]
    cmd.append(str(output_path))

    try:
        proc = subprocess.run(
            cmd, capture_output=True, text=True, timeout=RENDER_TIMEOUT_SEC,
            check=False, cwd=str(workdir),
        )
    except subprocess.TimeoutExpired as exc:
        raise RenderError("रेंडर समय-सीमा पार हो गई।", 504, "RENDER_TIMEOUT") from exc
    if proc.returncode != 0:
        # Never log raw FFmpeg stderr — it can contain internal temp paths.
        print(f"FFmpeg render failed (returncode={proc.returncode})")
        raise RenderError("MP4 रेंडर विफल रहा।", 422, "RENDER_FAILED")
    if not output_path.is_file() or output_path.stat().st_size <= 0:
        raise RenderError("MP4 रेंडर विफल रहा।", 422, "RENDER_FAILED")

    return {
        "width": CANVAS_WIDTH,
        "height": CANVAS_HEIGHT,
        "durationSec": round(float(target_duration), 3),
        "sizeBytes": output_path.stat().st_size,
    }
