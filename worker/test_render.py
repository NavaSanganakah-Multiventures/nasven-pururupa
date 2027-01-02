"""Tests for worker/rendering.py (FFmpeg 9:16 composition).

Pure helpers always run; compose integration tests require ffmpeg/ffprobe
and are skipped gracefully when unavailable (e.g. minimal CI containers).
"""

from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

import rendering


class TestRenderHelpers(unittest.TestCase):
    def test_format_srt_time(self) -> None:
        self.assertEqual(rendering.format_srt_time(0), "00:00:00,000")
        self.assertEqual(rendering.format_srt_time(3661.5), "01:01:01,500")
        self.assertEqual(rendering.format_srt_time(-3), "00:00:00,000")

    def test_parse_subtitle_cues_clamps_and_skips(self) -> None:
        raw = json.dumps(
            [
                {"startSec": 0, "endSec": 2.5, "text": " नमस्ते "},
                {"startSec": -5, "endSec": 99999, "text": "दूसरी"},
                {"startSec": 10, "endSec": 9, "text": "ठीक समय"},
                {"startSec": 1, "endSec": 2, "text": "  "},
                "garbage",
            ],
            ensure_ascii=False,
        )
        cues = rendering.parse_subtitle_cues(raw)
        self.assertEqual(len(cues), 3)
        self.assertEqual(cues[0]["text"], "नमस्ते")
        self.assertEqual(cues[1]["startSec"], 0.0)
        self.assertEqual(cues[1]["endSec"], 7200.0)
        self.assertEqual(cues[2]["endSec"], 11.0)

    def test_parse_subtitle_cues_invalid_json_raises(self) -> None:
        with self.assertRaises(rendering.RenderError):
            rendering.parse_subtitle_cues("{not json")
        with self.assertRaises(rendering.RenderError):
            rendering.parse_subtitle_cues('{"text":"x"}')

    def test_build_srt_and_escape(self) -> None:
        srt = rendering.build_srt([{"startSec": 0, "endSec": 1.5, "text": "नमस्ते"}])
        self.assertIn("00:00:00,000 --> 00:00:01,500", srt)
        self.assertIn("नमस्ते", srt)
        escaped = rendering.escape_drawtext_text("a:b'c%d\\e")
        self.assertIn("\\:", escaped)
        self.assertIn("\\'", escaped)
        self.assertIn("\\%", escaped)

    def test_media_kind_detection(self) -> None:
        self.assertEqual(rendering.media_kind_from_mime_or_name("image/png", "x.bin"), "image")
        self.assertEqual(rendering.media_kind_from_mime_or_name("", "clip.MP4"), "video")
        self.assertIsNone(rendering.media_kind_from_mime_or_name("audio/mpeg", "song.mp3"))
        self.assertTrue(rendering.is_audio_upload("audio/mpeg", "song.bin"))
        self.assertTrue(rendering.is_audio_upload("", "voice.wav"))
        self.assertFalse(rendering.is_audio_upload("video/mp4", "clip.mp4"))


@unittest.skipUnless(
    shutil.which("ffmpeg") and shutil.which("ffprobe"),
    "ffmpeg/ffprobe not installed; skipping render integration tests",
)
class TestComposeRender(unittest.TestCase):
    def _make_video(self, tmp: Path) -> Path:
        video = tmp / "in.mp4"
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error",
                "-f", "lavfi", "-i", "color=c=orange:s=640x360:d=1:r=30",
                "-c:v", "libx264", "-pix_fmt", "yuv420p", str(video),
            ],
            check=True,
            timeout=60,
        )
        return video

    def _probe_output(self, path: Path) -> tuple[int, int]:
        proc = subprocess.run(
            [
                "ffprobe", "-v", "error", "-select_streams", "v:0",
                "-show_entries", "stream=width,height", "-of", "json", str(path),
            ],
            capture_output=True,
            text=True,
            timeout=30,
            check=True,
        )
        stream = (json.loads(proc.stdout or "{}").get("streams") or [{}])[0]
        return int(stream.get("width") or 0), int(stream.get("height") or 0)

    def test_compose_video_with_cues_to_1080x1920(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            video = self._make_video(tmp_path)
            out = tmp_path / "output.mp4"
            info = rendering.compose_render_mp4(
                media_path=video,
                media_kind="video",
                audio_path=None,
                cues=[{"startSec": 0.0, "endSec": 1.0, "text": "नमस्ते पंचांग"}],
                title="Panchang Test",
                branding_text="",
                output_path=out,
            )
            self.assertTrue(out.is_file())
            self.assertGreater(out.stat().st_size, 0)
            self.assertEqual((info["width"], info["height"]), (1080, 1920))
            self.assertEqual(self._probe_output(out), (1080, 1920))

    def test_compose_image_without_audio_uses_cue_duration(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            image = tmp_path / "in.png"
            subprocess.run(
                [
                    "ffmpeg", "-y", "-v", "error",
                    "-f", "lavfi", "-i", "color=c=teal:s=800x600",
                    "-frames:v", "1", str(image),
                ],
                check=True,
                timeout=60,
            )
            out = tmp_path / "output.mp4"
            info = rendering.compose_render_mp4(
                media_path=image,
                media_kind="image",
                audio_path=None,
                cues=[{"startSec": 0.0, "endSec": 2.0, "text": "Test cue"}],
                title="",
                branding_text="",
                output_path=out,
            )
            self.assertTrue(out.is_file())
            self.assertEqual(self._probe_output(out), (1080, 1920))
            self.assertAlmostEqual(float(info["durationSec"]), 2.0, delta=0.01)


if __name__ == "__main__":
    unittest.main()
