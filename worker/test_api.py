"""Unit tests for worker/main.py endpoints (gracefully runs without httpx or fastapi)."""

from __future__ import annotations

import asyncio
import os
import unittest
from unittest import mock

from extractors import MAX_DIRECT_UPLOAD_BYTES

try:
    from fastapi import HTTPException
    from pydantic import ValidationError
    import main as worker_main

    HAS_FASTAPI = True
except ModuleNotFoundError:
    HTTPException = Exception  # type: ignore[misc,assignment]
    ValidationError = Exception  # type: ignore[misc,assignment]
    worker_main = None  # type: ignore[assignment]
    HAS_FASTAPI = False

try:
    if HAS_FASTAPI:
        from fastapi.testclient import TestClient

        import httpx  # noqa: F401

        HAS_TESTCLIENT = True
    else:
        TestClient = None  # type: ignore[misc,assignment]
        HAS_TESTCLIENT = False
except (ModuleNotFoundError, RuntimeError):
    TestClient = None  # type: ignore[misc,assignment]
    HAS_TESTCLIENT = False


class _FakeUploadFile:
    def __init__(self, data: bytes, filename: str, content_type: str) -> None:
        self._data = data
        self.filename = filename
        self.content_type = content_type

    async def read(self, size: int = -1) -> bytes:
        if size < 0:
            return self._data
        return self._data[:size]


def _job_payload(
    *,
    kind: str = "ffmpeg_render",
    owner_id: str = "user_a",
    input_storage_path: str | None = "users/user_a/projects/p1/clip.mp4",
    voice_consent_confirmed: bool = False,
) -> dict[str, object]:
    return {
        "job_id": "job_0001",
        "project_id": "proj_1",
        "owner_id": owner_id,
        "kind": kind,
        "idempotency_key": "idem_key_0001",
        "input_storage_path": input_storage_path,
        "voice_consent_confirmed": voice_consent_confirmed,
    }


@unittest.skipUnless(HAS_FASTAPI, "fastapi/pydantic not installed; skipping API tests")
class TestWorkerApiDirect(unittest.TestCase):
    def test_openapi_schema_disabled(self) -> None:
        assert worker_main is not None
        self.assertIsNone(worker_main.app.docs_url)
        self.assertIsNone(worker_main.app.redoc_url)
        self.assertIsNone(worker_main.app.openapi_url)

    def test_health(self) -> None:
        assert worker_main is not None
        with mock.patch.dict(os.environ, {"PURURUPA_ENABLE_PAID_WORKER_MODELS": "false"}):
            body = worker_main.health()
        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["service"], "nasven-pururupa-worker")
        self.assertIsInstance(body["ffmpeg_available"], bool)
        self.assertIsInstance(body["ffprobe_available"], bool)
        self.assertFalse(body["paid_models_enabled"])

    def test_capabilities_reports_30_mib_limit_and_cloud_run_note(self) -> None:
        assert worker_main is not None
        with mock.patch.dict(os.environ, {"PURURUPA_ENABLE_PAID_WORKER_MODELS": "false"}):
            body = worker_main.capabilities()
        self.assertEqual(body["max_direct_upload_bytes"], MAX_DIRECT_UPLOAD_BYTES)
        self.assertEqual(body["max_extract_bytes"], 30 * 1024 * 1024)
        note = str(body["cloud_run_http1_limit_note"])
        self.assertIn("32 MiB", note)
        self.assertIn("30 MiB", note)
        self.assertIn("Firebase Storage", note)
        by_id = {cap["id"]: cap for cap in body["capabilities"]}
        self.assertEqual(by_id["extract_content"]["status"], "live")
        self.assertIn(by_id["ffmpeg_render"]["status"], ("live", "unavailable"))
        self.assertEqual(by_id["ffmpeg_render"]["endpoint"], "/render/mp4")
        self.assertEqual(by_id["ai_video_generate"]["status"], "approval_required")
        self.assertEqual(by_id["voice_clone"]["status"], "approval_required")

    def test_extract_valid_and_bad_input_via_threadpool(self) -> None:
        assert worker_main is not None
        ok_file = _FakeUploadFile(
            data="नमस्ते पुरुरूपा".encode("utf-8"),
            filename="hello.txt",
            content_type="text/plain",
        )
        res = asyncio.run(worker_main.extract_upload(file=ok_file))  # type: ignore[arg-type]
        self.assertTrue(res["ok"])
        self.assertEqual(res["kind"], "document")

        bad_file = _FakeUploadFile(
            data=b"binary",
            filename="malware.exe",
            content_type="application/octet-stream",
        )
        with self.assertRaises(HTTPException) as ctx:
            asyncio.run(worker_main.extract_upload(file=bad_file))  # type: ignore[arg-type]
        self.assertEqual(ctx.exception.status_code, 400)

    def test_extract_rejects_over_30_mib_with_413(self) -> None:
        assert worker_main is not None
        fake_file = _FakeUploadFile(
            data=b"a" * (MAX_DIRECT_UPLOAD_BYTES + 1),
            filename="huge.txt",
            content_type="text/plain",
        )
        with self.assertRaises(HTTPException) as ctx:
            asyncio.run(worker_main.extract_upload(file=fake_file))  # type: ignore[arg-type]
        self.assertEqual(ctx.exception.status_code, 413)
        self.assertIn("30 MiB", str(ctx.exception.detail))
        self.assertIn("storage_path", str(ctx.exception.detail))

    def test_dispatch_rejects_invalid_owner_id(self) -> None:
        assert worker_main is not None
        for bad_owner in ("user/a", "user\\a", "../admin", "user a", "user:a"):
            with self.assertRaises(ValidationError):
                worker_main.MediaJobRequest(**_job_payload(owner_id=bad_owner))

    def test_dispatch_rejects_cross_user_and_traversal_paths_403(self) -> None:
        assert worker_main is not None
        for bad_path in (
            "users/user_b/projects/p1/clip.mp4",
            "users/user_a/../user_b/clip.mp4",
            "users/user_a/%2e%2e/user_b/clip.mp4",
            "users/user_a/%252e%252e/user_b/clip.mp4",
            "users/user_a/sub\\..\\..\\user_b/clip.mp4",
            "users/user_a/projects/p1/clip\x00.mp4",
            "users/user_a/%2fuser_b/clip.mp4",
        ):
            job = worker_main.MediaJobRequest(
                **_job_payload(owner_id="user_a", input_storage_path=bad_path)
            )
            with self.assertRaises(HTTPException) as ctx:
                worker_main.dispatch_job(job)
            self.assertEqual(ctx.exception.status_code, 403, f"expected 403 for {bad_path!r}")

    def test_dispatch_voice_clone_requires_consent_400(self) -> None:
        assert worker_main is not None
        job = worker_main.MediaJobRequest(
            **_job_payload(kind="voice_clone", voice_consent_confirmed=False)
        )
        with self.assertRaises(HTTPException) as ctx:
            worker_main.dispatch_job(job)
        self.assertEqual(ctx.exception.status_code, 400)

    def test_dispatch_paid_models_disabled_503(self) -> None:
        assert worker_main is not None
        with mock.patch.dict(os.environ, {"PURURUPA_ENABLE_PAID_WORKER_MODELS": "false"}):
            for kind in ("ai_video_generate", "voice_clone"):
                job = worker_main.MediaJobRequest(
                    **_job_payload(
                        kind=kind,
                        voice_consent_confirmed=(kind == "voice_clone"),
                    )
                )
                with self.assertRaises(HTTPException) as ctx:
                    worker_main.dispatch_job(job)
                self.assertEqual(ctx.exception.status_code, 503)
                self.assertEqual(ctx.exception.detail["code"], "APPROVAL_REQUIRED")

    def test_dispatch_ffmpeg_render_returns_phase2_pending(self) -> None:
        assert worker_main is not None
        job = worker_main.MediaJobRequest(**_job_payload(kind="ffmpeg_render"))
        res = worker_main.dispatch_job(job)
        self.assertFalse(res["accepted"])
        self.assertEqual(res["code"], "WORKER_EXECUTION_PENDING_PHASE2")
        self.assertEqual(res["job_id"], "job_0001")
        self.assertEqual(res["kind"], "ffmpeg_render")


@unittest.skipUnless(
    HAS_TESTCLIENT, "httpx/TestClient not installed; skipping HTTP client tests"
)
class TestWorkerApiTestClient(unittest.TestCase):
    def setUp(self) -> None:
        assert worker_main is not None and TestClient is not None
        self.client = TestClient(worker_main.app)

    def test_http_health_and_capabilities(self) -> None:
        r_health = self.client.get("/health")
        self.assertEqual(r_health.status_code, 200)
        self.assertEqual(r_health.json()["status"], "ok")

        r_caps = self.client.get("/capabilities")
        self.assertEqual(r_caps.status_code, 200)
        data = r_caps.json()
        self.assertEqual(data["max_direct_upload_bytes"], MAX_DIRECT_UPLOAD_BYTES)
        self.assertIn("cloud_run_http1_limit_note", data)

    def test_http_dispatch_gates(self) -> None:
        with mock.patch.dict(os.environ, {"PURURUPA_ENABLE_PAID_WORKER_MODELS": "false"}):
            r_403 = self.client.post(
                "/jobs/dispatch",
                json=_job_payload(input_storage_path="users/user_b/clip.mp4"),
            )
            self.assertEqual(r_403.status_code, 403)

            r_400 = self.client.post(
                "/jobs/dispatch",
                json=_job_payload(kind="voice_clone", voice_consent_confirmed=False),
            )
            self.assertEqual(r_400.status_code, 400)

            r_503_video = self.client.post(
                "/jobs/dispatch",
                json=_job_payload(kind="ai_video_generate"),
            )
            self.assertEqual(r_503_video.status_code, 503)

            r_503_voice = self.client.post(
                "/jobs/dispatch",
                json=_job_payload(kind="voice_clone", voice_consent_confirmed=True),
            )
            self.assertEqual(r_503_voice.status_code, 503)

            r_ok = self.client.post(
                "/jobs/dispatch",
                json=_job_payload(kind="ffmpeg_render"),
            )
            self.assertEqual(r_ok.status_code, 200)
            self.assertEqual(r_ok.json()["code"], "WORKER_EXECUTION_PENDING_PHASE2")


if __name__ == "__main__":
    unittest.main()
