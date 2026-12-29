"""Unit tests for worker/extractors.py (no paid APIs or external network)."""

from __future__ import annotations

import json
import unittest

from extractors import chunk_text, detect_kind, extract_content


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

    def test_rejects_empty_and_unsupported(self) -> None:
        with self.assertRaises(ValueError):
            extract_content(b"", "empty.txt", "text/plain")
        with self.assertRaises(ValueError):
            extract_content(b"binary", "file.exe", "application/octet-stream")

    def test_chunk_text_overlap_safety(self) -> None:
        text = "a" * 3000
        chunks = chunk_text(text, chunk_size=1000, overlap=200)
        self.assertGreaterEqual(len(chunks), 3)
        self.assertEqual(chunks[0]["start_char"], 0)
        self.assertEqual(chunks[-1]["end_char"], 3000)


if __name__ == "__main__":
    unittest.main()
