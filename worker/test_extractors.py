"""Unit tests for worker/extractors.py (no paid APIs or external network)."""

from __future__ import annotations

import io
import json
import os
import subprocess
import sys
import types
import unittest
import zipfile
from unittest import mock

import extractors
from extractors import (
    MAX_DIRECT_UPLOAD_BYTES,
    MAX_TEXT_CHARS,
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
        in_idx = cmd.index("-i")
        self.assertEqual(
            cmd[: in_idx + 1] + cmd[in_idx + 2 : -1],
            [
                "/usr/bin/ffmpeg",
                "-y",
                "-nostdin",
                "-protocol_whitelist",
                "file,pipe",
                "-i",
                "-vn",
                "-ac",
                "1",
                "-ar",
                "16000",
                "-t",
                "45",
            ],
        )
        kwargs = seen["kwargs"]
        self.assertFalse(kwargs["shell"])
        self.assertIs(kwargs["stdin"], subprocess.DEVNULL)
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
            self.assertIs(kwargs["stdin"], subprocess.DEVNULL)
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

    def test_probe_media_metadata_protocol_whitelist_and_mime_suffix_sanitization(self) -> None:
        seen: dict[str, object] = {}

        def fake_probe(cmd: list[str], **kwargs: object) -> subprocess.CompletedProcess[str]:
            seen["cmd"] = cmd
            seen["kwargs"] = kwargs
            return subprocess.CompletedProcess(
                args=cmd,
                returncode=0,
                stdout=json.dumps({"format": {"format_name": "mp4"}, "streams": []}),
            )

        with (
            mock.patch.object(extractors.shutil, "which", return_value="/usr/bin/ffprobe"),
            mock.patch.object(extractors.subprocess, "run", side_effect=fake_probe),
        ):
            res = extract_content(b"fake-media", "evil.sh", "video/mp4")

        self.assertTrue(res["metadata"]["probe_ok"])
        cmd = seen["cmd"]
        self.assertIn("-protocol_whitelist", cmd)
        self.assertEqual(cmd[cmd.index("-protocol_whitelist") + 1], "file,pipe")
        self.assertNotIn("-nostdin", cmd)
        self.assertTrue(cmd[-1].endswith(".mp4"))
        self.assertIs(seen["kwargs"]["stdin"], subprocess.DEVNULL)
        self.assertFalse(os.path.exists(cmd[-1]))

    def test_docx_corrupt_and_zip_bomb_rejected_as_value_error(self) -> None:
        with self.assertRaises(ValueError):
            extract_content(
                b"not-a-zip",
                "broken.docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )

        bomb_buf = io.BytesIO()
        with zipfile.ZipFile(bomb_buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("word/document.xml", b"0" * (51 * 1024 * 1024))
        with self.assertRaises(ValueError):
            extract_content(
                bomb_buf.getvalue(),
                "bomb.docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )

    def test_image_corrupt_and_pixel_cap_rejected_as_value_error(self) -> None:
        class _FakeDecompressionBombError(Exception):
            pass

        class _FakeUnidentifiedImageError(Exception):
            pass

        class _FakeImage:
            width = 10_000
            height = 10_000
            format = "PNG"
            mode = "RGB"

            def __enter__(self) -> _FakeImage:
                return self

            def __exit__(self, *args: object) -> None:
                return None

        fake_image_mod = types.SimpleNamespace(
            MAX_IMAGE_PIXELS=None,
            DecompressionBombError=_FakeDecompressionBombError,
            open=lambda _bio: _FakeImage(),
        )
        fake_pil_pkg = types.SimpleNamespace(
            Image=fake_image_mod,
            UnidentifiedImageError=_FakeUnidentifiedImageError,
        )
        with mock.patch.dict(
            sys.modules,
            {"PIL": fake_pil_pkg, "PIL.Image": fake_image_mod},
        ):
            with self.assertRaises(ValueError):
                extract_content(b"png-bytes", "huge.png", "image/png")
            self.assertEqual(fake_image_mod.MAX_IMAGE_PIXELS, extractors.MAX_IMAGE_PIXELS)

            fake_image_mod.open = mock.Mock(side_effect=_FakeUnidentifiedImageError("bad"))
            with self.assertRaises(ValueError):
                extract_content(b"not-an-image", "corrupt.png", "image/png")

    def test_pdf_errors_encrypted_and_incremental_truncation(self) -> None:
        class _FakePdfReadError(Exception):
            pass

        class _FakeFileNotDecryptedError(Exception):
            pass

        fake_errors = types.SimpleNamespace(
            PdfReadError=_FakePdfReadError,
            FileNotDecryptedError=_FakeFileNotDecryptedError,
        )

        class _CorruptReader:
            def __init__(self, _bio: io.BytesIO) -> None:
                raise _FakePdfReadError("corrupt")

        with mock.patch.dict(
            sys.modules,
            {
                "pypdf": types.SimpleNamespace(PdfReader=_CorruptReader),
                "pypdf.errors": fake_errors,
            },
        ):
            with self.assertRaises(ValueError):
                extract_content(b"%PDF-broken", "broken.pdf", "application/pdf")

        class _EncryptedReader:
            is_encrypted = True
            pages: list[object] = []

            def __init__(self, _bio: io.BytesIO) -> None:
                pass

        with mock.patch.dict(
            sys.modules,
            {
                "pypdf": types.SimpleNamespace(PdfReader=_EncryptedReader),
                "pypdf.errors": fake_errors,
            },
        ):
            with self.assertRaises(ValueError):
                extract_content(b"%PDF-enc", "secret.pdf", "application/pdf")

        calls = {"count": 0}

        class _FakePage:
            def __init__(self, text: str) -> None:
                self._text = text

            def extract_text(self) -> str:
                calls["count"] += 1
                return self._text

        class _BigPdfReader:
            is_encrypted = False

            def __init__(self, _bio: io.BytesIO) -> None:
                self.pages = [
                    _FakePage("A" * 60_000),
                    _FakePage("B" * 60_000),
                    _FakePage("C" * 60_000),
                ]

        with mock.patch.dict(
            sys.modules,
            {
                "pypdf": types.SimpleNamespace(PdfReader=_BigPdfReader),
                "pypdf.errors": fake_errors,
            },
        ):
            res = extract_content(b"%PDF-big", "big.pdf", "application/pdf")

        self.assertTrue(res["metadata"]["text_truncated"])
        self.assertEqual(len(res["text"]), MAX_TEXT_CHARS)
        self.assertEqual(calls["count"], 2)


if __name__ == "__main__":
    unittest.main()
