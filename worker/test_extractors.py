"""Unit tests for worker/extractors.py (no paid APIs or external network)."""

from __future__ import annotations

import json
import os
import subprocess
import unittest
from unittest import mock

import extractors
from extractors import (
    MAX_DIRECT_UPLOAD_BYTES,
    chunk_text,
    detect_kind,
    extract_audio_snippet_wav,
    extract_content,
)


class TestExtractors(unittest.TestCase):
    def test_detect_kind(self) -> None:
        self.assertEqual(detect_kind("report.pdf"), "pdf")
        self.assertEqual(detect_kind("notes.docx"), "docx")
        self.assertEqual(detect_kind("script.md"), "document")
        self.assertEqual(detect_kind("subtitles.srt"), "document")
        self.assertEqual(detect_kind("photo.webp"), "image")
        self.assertEqual(detect_kind("voice.mp3"), "audio")
        self.assertEqual(detect_kind("clip.mp4"), "video")
        self.assertEqual(detect_kind("malware.exe"), "unsupported")

    def test_extract_plain_text_and_chunks(self) -> None:
        sample = ("नमस्ते पुरुरूपा एआई स्टूडियो।\n" * 60).encode("utf-8")
        res = extract_content(sample, "script.txt", "text/plain")
        self.assertTrue(res["ok"])
        self.assertEqual(res["kind"], "document")
        self.assertTrue(res["ready_for_agent"])
        self.assertGreaterEqual(res["chunk_count"], 1)
        self.assertEqual(res["metadata"]["line_count"], 61)

    def test_extract_json_document(self) -> None:
        payload = json.dumps({"title": "Pururupa", "lang": "hi"}).encode("utf-8")
        res = extract_content(payload, "meta.json", "application/json")
        self.assertEqual(res["kind"], "document")
        self.assertEqual(res["metadata"]["json_root_type"], "dict")

    def test_extract_invalid_json_document(self) -> None:
        res = extract_content(b"{invalid json", "broken.json", "application/json")
        self.assertTrue(res["ok"])
        self.assertEqual(res["kind"], "document")
        self.assertFalse(res["metadata"]["json_valid"])
        self.assertNotIn("json_root_type", res["metadata"])

    def test_rejects_empty_and_unsupported(self) -> None:
        with self.assertRaises(ValueError):
            extract_content(b"", "empty.txt", "text/plain")
        with self.assertRaises(ValueError):
            extract_content(b"binary", "file.exe", "application/octet-stream")

    def test_rejects_over_30_mib_limit(self) -> None:
        self.assertEqual(MAX_DIRECT_UPLOAD_BYTES, 30 * 1024 * 1024)
        oversized = b"x" * (MAX_DIRECT_UPLOAD_BYTES + 1)
        with self.assertRaises(ValueError) as ctx:
            extract_content(oversized, "huge.txt", "text/plain")
        self.assertIn("30 MiB", str(ctx.exception))
        self.assertIn("storage_path", str(ctx.exception))

    def test_chunk_text_overlap_safety(self) -> None:
        text = "a" * 3000
        chunks = chunk_text(text, chunk_size=1000, overlap=200)
        self.assertGreaterEqual(len(chunks), 3)
        self.assertEqual(chunks[0]["start_char"], 0)
        self.assertEqual(chunks[-1]["end_char"], 3000)

    def test_extract_audio_snippet_wav_missing_ffmpeg(self) -> None:
        with mock.patch.object(extractors.shutil, "which", return_value=None):
            result = extract_audio_snippet_wav(b"fake-video", ".mp4", max_seconds=15)
        self.assertIsNone(result)

    def test_extract_audio_snippet_wav_mocked_success_and_cleanup(self) -> None:
        seen: dict[str, object] = {}

        def fake_run(cmd: list[str], **kwargs: object) -> subprocess.CompletedProcess[bytes]:
            seen["cmd"] = cmd
            seen["kwargs"] = kwargs
            in_path = cmd[cmd.index("-i") + 1]
            out_path = cmd[-1]
            seen["in_path"] = in_path
            seen["out_path"] = out_path
            with open(out_path, "wb") as f:
                f.write(b"RIFFmockwav")
            return subprocess.CompletedProcess(args=cmd, returncode=0)

        with (
            mock.patch.object(extractors.shutil, "which", return_value="/usr/bin/ffmpeg"),
            mock.patch.object(extractors.subprocess, "run", side_effect=fake_run),
        ):
            result = extract_audio_snippet_wav(b"fake-video", ".mov", max_seconds=45)

        self.assertEqual(result, b"RIFFmockwav")
        cmd = seen["cmd"]
        self.assertIsInstance(cmd, list)
        self.assertEqual(
            cmd[:3] + cmd[4:-1],
            ["/usr/bin/ffmpeg", "-y", "-i", "-vn", "-ac", "1", "-ar", "16000", "-t", "45"],
        )
        kwargs = seen["kwargs"]
        self.assertFalse(kwargs["shell"])
        self.assertEqual(kwargs["timeout"], 30)
        self.assertFalse(os.path.exists(str(seen["in_path"])))
        self.assertFalse(os.path.exists(str(seen["out_path"])))

    def test_extract_audio_snippet_wav_sanitizes_and_handles_errors(self) -> None:
        captured_paths: list[str] = []

        def fake_fail(cmd: list[str], **kwargs: object) -> subprocess.CompletedProcess[bytes]:
            captured_paths.extend([cmd[cmd.index("-i") + 1], cmd[-1]])
            self.assertTrue(cmd[cmd.index("-i") + 1].endswith(".mp4"))
            self.assertEqual(cmd[cmd.index("-t") + 1], "60")
            self.assertFalse(kwargs["shell"])
            return subprocess.CompletedProcess(args=cmd, returncode=1)

        with (
            mock.patch.object(extractors.shutil, "which", return_value="/usr/bin/ffmpeg"),
            mock.patch.object(extractors.subprocess, "run", side_effect=fake_fail),
        ):
            result = extract_audio_snippet_wav(b"video", "../../evil.sh", max_seconds=999)
        self.assertIsNone(result)
        for path in captured_paths:
            self.assertFalse(os.path.exists(path))

        timeout_paths: list[str] = []

        def fake_timeout(cmd: list[str], **kwargs: object) -> subprocess.CompletedProcess[bytes]:
            timeout_paths.extend([cmd[cmd.index("-i") + 1], cmd[-1]])
            raise subprocess.TimeoutExpired(cmd=cmd, timeout=30)

        with (
            mock.patch.object(extractors.shutil, "which", return_value="/usr/bin/ffmpeg"),
            mock.patch.object(extractors.subprocess, "run", side_effect=fake_timeout),
        ):
            result = extract_audio_snippet_wav(b"video", ".mp4", max_seconds=10)
        self.assertIsNone(result)
        for path in timeout_paths:
            self.assertFalse(os.path.exists(path))

        self.assertIsNone(extract_audio_snippet_wav(b"", ".mp4"))
        with self.assertRaises(ValueError):
            extract_audio_snippet_wav(b"x" * (MAX_DIRECT_UPLOAD_BYTES + 1), ".mp4")

    def test_probe_media_metadata_handles_timeout_and_bad_json(self) -> None:
        with (
            mock.patch.object(extractors.shutil, "which", return_value="/usr/bin/ffprobe"),
            mock.patch.object(
                extractors.subprocess,
                "run",
                side_effect=subprocess.TimeoutExpired(cmd=["ffprobe"], timeout=30),
            ),
        ):
            res_timeout = extract_content(b"fake-mp4", "clip.mp4", "video/mp4")
        self.assertTrue(res_timeout["metadata"]["ffprobe_available"])
        self.assertFalse(res_timeout["metadata"]["probe_ok"])

        bad_json_proc = subprocess.CompletedProcess(
            args=["ffprobe"], returncode=0, stdout="{not-json"
        )
        with (
            mock.patch.object(extractors.shutil, "which", return_value="/usr/bin/ffprobe"),
            mock.patch.object(extractors.subprocess, "run", return_value=bad_json_proc),
        ):
            res_bad_json = extract_content(b"fake-mp3", "audio.mp3", "audio/mpeg")
        self.assertTrue(res_bad_json["metadata"]["ffprobe_available"])
        self.assertFalse(res_bad_json["metadata"]["probe_ok"])

        bad_duration_proc = subprocess.CompletedProcess(
            args=["ffprobe"],
            returncode=0,
            stdout=json.dumps(
                {
                    "format": {"format_name": "mp4", "duration": "N/A"},
                    "streams": [{"codec_type": "video", "width": 1280, "height": 720}],
                }
            ),
        )
        with (
            mock.patch.object(extractors.shutil, "which", return_value="/usr/bin/ffprobe"),
            mock.patch.object(extractors.subprocess, "run", return_value=bad_duration_proc),
        ):
            res_bad_dur = extract_content(b"fake-mp4", "clip.mp4", "video/mp4")
        self.assertTrue(res_bad_dur["metadata"]["probe_ok"])
        self.assertIsNone(res_bad_dur["metadata"]["duration_sec"])


if __name__ == "__main__":
    unittest.main()
