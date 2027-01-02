import { FieldValue } from 'firebase-admin/firestore';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedSessionAsync } from '@/lib/auth-guard';
import { fetchCloudRunIdToken, getValidatedWorkerBaseUrl } from '@/lib/cloud-run-worker';
import { getAdminFirestore } from '@/lib/firebase-admin-server';
import { isValidFirestoreId, sanitizeJobPayload, toSafeFirestoreId } from '@/lib/firebase-validation';
import { isAllowedRequestOrigin } from '@/lib/oauth';
import { requirePaidAccessForSession } from '@/lib/paid-access';
import { redactSecrets } from '@/lib/redact';
import {
  InvalidRenderSubtitlesError,
  RENDER_CANVAS_HEIGHT,
  RENDER_CANVAS_WIDTH,
  RENDER_COST_RESERVATION_MS,
  RENDER_MAX_AUDIO_BYTES,
  RENDER_MAX_CONTENT_LENGTH,
  RENDER_MAX_MEDIA_BYTES,
  RENDER_MAX_ATTEMPTS,
  RENDER_METERING_MODEL_ID,
  canRenderJyotishProject,
  deriveRenderJobId,
  isStaleRenderJob,
  parseRenderSubtitles,
  renderMediaKindFromMimeOrName,
} from '@/lib/render-jobs';
import type { ProcessingJob } from '@/lib/types';
import {
  InvalidMultipartRequestError,
  RequestBodyTooLargeError,
  readBoundedFormData,
} from '@/lib/upload-limits';
import { recordShadowUsageSession } from '@/lib/usage-recorder';

const MAX_OUTPUT_BYTES = 100 * 1024 * 1024;
const WORKER_TIMEOUT_MS = 180_000;

function renderError(code: string, error: string, status: number, extra?: Record<string, string>) {
  return NextResponse.json({ code, error, ...extra }, { status });
}

/**
 * MP4 render (slice-4 v1, sync worker)।
 * Auth + paid gate + Jyotish approval gate → Firestore job record
 * (idempotent) → Python FFmpeg worker → MP4 bytes।
 * Durable queue (Cloud Tasks) + GCS output अगले चरण में आएँगे;
 * job fields अभी से वैसे ही हैं।
 */
export async function POST(req: NextRequest) {
  if (!isAllowedRequestOrigin(req.headers.get('origin') ?? undefined)) {
    return renderError('FORBIDDEN_ORIGIN', 'अमान्य अनुरोध स्रोत।', 403);
  }

  const auth = await requireAuthenticatedSessionAsync(req);
  if (!auth.ok) return auth.response;

  const paid = await requirePaidAccessForSession(auth.session);
  if (!paid.ok) return paid.response;

  const admin = getAdminFirestore();
  if (!admin.ok) {
    return renderError(
      'CONFIG_MISSING',
      'रेंडर जॉब दर्ज करने के लिए Firestore अभी कॉन्फ़िगर नहीं है।',
      503
    );
  }
  const ownerId = toSafeFirestoreId(auth.session.user.sub, 'nasven_user');

  let formData: FormData;
  try {
    formData = await readBoundedFormData(req, RENDER_MAX_CONTENT_LENGTH);
  } catch (err) {
    if (err instanceof RequestBodyTooLargeError) {
      return renderError('PAYLOAD_TOO_LARGE', 'रेंडर अनुरोध का आकार सीमा से अधिक है।', 413);
    }
    if (err instanceof InvalidMultipartRequestError) {
      return renderError('INVALID_MULTIPART', 'कृपया मान्य मीडिया फ़ाइल अपलोड करें।', 400);
    }
    throw err;
  }

  const textField = (name: string): string => {
    const value = formData.get(name);
    return typeof value === 'string' ? value.trim() : '';
  };

  const projectId = textField('projectId');
  if (!isValidFirestoreId(projectId)) {
    return renderError('INVALID_PROJECT', 'मान्य projectId आवश्यक है।', 400);
  }
  const idempotencyKey = textField('idempotencyKey');
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(idempotencyKey)) {
    return renderError('INVALID_IDEMPOTENCY_KEY', 'मान्य idempotencyKey आवश्यक है।', 400);
  }

  const mediaFile = formData.get('media');
  if (!(mediaFile instanceof File) || mediaFile.size <= 0) {
    return renderError('INVALID_MEDIA', 'मान्य image/video फ़ाइल अपलोड करें।', 400);
  }
  if (mediaFile.size > RENDER_MAX_MEDIA_BYTES) {
    return renderError(
      'PAYLOAD_TOO_LARGE',
      `मीडिया फ़ाइल अधिकतम ${RENDER_MAX_MEDIA_BYTES / (1024 * 1024)} MiB तक सीमित है।`,
      413
    );
  }
  if (!renderMediaKindFromMimeOrName(mediaFile.type, mediaFile.name)) {
    return renderError('INVALID_MEDIA', 'मान्य image/video फ़ाइल अपलोड करें।', 400);
  }

  const audioValue = formData.get('audio');
  const audioFile = audioValue instanceof File && audioValue.size > 0 ? audioValue : null;
  if (audioFile) {
    if (audioFile.size > RENDER_MAX_AUDIO_BYTES) {
      return renderError(
        'PAYLOAD_TOO_LARGE',
        `ऑडियो फ़ाइल अधिकतम ${RENDER_MAX_AUDIO_BYTES / (1024 * 1024)} MiB तक सीमित है।`,
        413
      );
    }
    const audioKindOk =
      audioFile.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(audioFile.name);
    if (!audioKindOk) {
      return renderError('INVALID_AUDIO', 'मान्य audio फ़ाइल अपलोड करें।', 400);
    }
  }

  let cues;
  try {
    cues = parseRenderSubtitles(textField('subtitlesJson') || '[]');
  } catch (err) {
    if (err instanceof InvalidRenderSubtitlesError) {
      return renderError('INVALID_SUBTITLES', 'सबटाइटल डेटा अमान्य है।', 400);
    }
    throw err;
  }
  const title = textField('title').slice(0, 120);
  const brandingText = textField('brandingText').slice(0, 120);

  // Project ownership + Jyotish approval gate (server-side, Admin SDK)।
  const projectRef = admin.db.collection('users').doc(ownerId).collection('projects').doc(projectId);
  const projectSnap = await projectRef.get();
  if (!projectSnap.exists) {
    return renderError('PROJECT_NOT_FOUND', 'प्रोजेक्ट नहीं मिला।', 404);
  }
  const gate = canRenderJyotishProject({
    jyotishTemplateId: projectSnap.data()?.jyotishTemplateId,
    approvalStatus: projectSnap.data()?.approvalStatus,
  });
  if (!gate.ok) {
    return renderError(
      gate.code,
      'ज्योतिष प्रोजेक्ट का रेंडर केवल स्वीकृत स्थिति में होगा।',
      403
    );
  }

  const workerBaseUrl = getValidatedWorkerBaseUrl();
  if (!workerBaseUrl) {
    return renderError(
      'WORKER_NOT_CONFIGURED',
      'Python रेंडर वर्कर (PURURUPA_WORKER_URL) अभी कॉन्फ़िगर नहीं है।',
      503
    );
  }

  const startedAtMs = Date.now();
  const nowIso = () => new Date().toISOString();
  const jobId = deriveRenderJobId(idempotencyKey);
  const jobRef = admin.db.collection('users').doc(ownerId).collection('jobs').doc(jobId);
  // GCS output (next phase) buildRenderOutputPath(ownerId, projectId, jobId)
  // पर जाएगा; v1 में MP4 bytes सीधे caller को लौटते हैं, इसलिए outputPath खाली रहता है।

  const recordUsage = async (outcome: 'completed' | 'failed') => {
    try {
      await recordShadowUsageSession({
        ownerSub: auth.session.user.sub,
        modelId: RENDER_METERING_MODEL_ID,
        startedAtMs,
        endedAtMs: Date.now(),
        outcome,
        jobId,
        idempotencyKey,
      });
    } catch (err) {
      console.warn(
        'Render usage recording skipped:',
        redactSecrets(err instanceof Error ? err.message : String(err))
      );
    }
  };

  const failJob = async (message: string) => {
    try {
      await jobRef.update({
        status: 'failed',
        progress: 100,
        errorMessage: message.slice(0, 500),
        heartbeatAt: nowIso(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } catch (err) {
      console.warn(
        'Render job failure update skipped:',
        redactSecrets(err instanceof Error ? err.message : String(err))
      );
    }
  };

  // Idempotent job record: नई create, या failed की retry, या 409 (चल रहा/पूर्ण)।
  let jobStarted = false;
  try {
    const sanitized = sanitizeJobPayload(ownerId, {
      id: jobId,
      projectId,
      kind: 'render_mp4',
      label: 'MP4 रेंडर (9:16)',
      status: 'queued',
      progress: 0,
      idempotencyKey,
      provider: 'cloud-run-worker',
      attempts: 0,
      errorMessage: '',
      outputPath: '',
      heartbeatAt: '',
      costReservationMs: RENDER_COST_RESERVATION_MS,
      createdAt: '',
      updatedAt: '',
    } satisfies ProcessingJob);
    await jobRef.create({
      ...sanitized,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    await jobRef.update({
      status: 'running',
      progress: 10,
      attempts: 1,
      heartbeatAt: nowIso(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    jobStarted = true;
  } catch (createErr) {
    const existing = await jobRef.get().catch(() => null);
    const existingData = existing?.exists ? existing.data() : undefined;
    const existingStatus = existingData?.status;
    const attemptsNow = typeof existingData?.attempts === 'number' ? existingData.attempts : 0;
    const updatedRaw = existingData?.updatedAt as
      | { toDate?: () => Date }
      | string
      | undefined;
    const updatedAtMs =
      updatedRaw && typeof updatedRaw !== 'string' && typeof updatedRaw.toDate === 'function'
        ? updatedRaw.toDate().getTime()
        : typeof updatedRaw === 'string'
          ? Date.parse(updatedRaw)
          : Number.NaN;
    const recoverable =
      existingStatus === 'failed' ||
      isStaleRenderJob({
        status: existingStatus,
        heartbeatAt: existingData?.heartbeatAt,
        updatedAtMs,
        nowMs: Date.now(),
      });
    if (existing?.exists && recoverable) {
      if (attemptsNow >= RENDER_MAX_ATTEMPTS) {
        return renderError(
          'RENDER_RETRY_EXHAUSTED',
          'इस रेंडर अनुरोध के प्रयास पूरे हो चुके हैं; नया अनुरोध भेजें।',
          409,
          { jobId }
        );
      }
      await jobRef.update({
        status: 'running',
        progress: 10,
        attempts: FieldValue.increment(1),
        errorMessage: '',
        heartbeatAt: nowIso(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      jobStarted = true;
    } else if (existing?.exists) {
      return renderError(
        existingStatus === 'completed' ? 'RENDER_ALREADY_COMPLETED' : 'RENDER_IN_PROGRESS',
        existingStatus === 'completed'
          ? 'इस रेंडर अनुरोध के लिए MP4 पहले ही तैयार है।'
          : 'यह रेंडर अनुरोध पहले से चल रहा है।',
        409,
        { jobId }
      );
    } else {
      console.error(
        'Render job create failed:',
        redactSecrets(createErr instanceof Error ? createErr.message : String(createErr))
      );
      return renderError('JOB_CREATE_FAILED', 'रेंडर जॉब दर्ज नहीं हो सका। कृपया पुनः प्रयास करें।', 500);
    }
  }

  try {
    const headers = new Headers();
    if (process.env.PURURUPA_WORKER_USE_IAM_TOKEN === 'true') {
      const idToken = await fetchCloudRunIdToken(new URL(workerBaseUrl).origin);
      if (!idToken) {
        await failJob('वर्कर प्रमाणीकरण विफल।');
        await recordUsage('failed');
        return renderError(
          'WORKER_AUTH_UNAVAILABLE',
          'Python वर्कर प्रमाणीकरण टोकन प्राप्त नहीं हो सका। कृपया पुनः प्रयास करें।',
          503
        );
      }
      headers.set('Authorization', `Bearer ${idToken}`);
    }

    const forwardForm = new FormData();
    forwardForm.append('media', mediaFile, mediaFile.name);
    if (audioFile) forwardForm.append('audio', audioFile, audioFile.name);
    forwardForm.append('subtitles_json', JSON.stringify(cues));
    forwardForm.append('title', title);
    forwardForm.append('branding_text', brandingText);

    const upstream = await fetch(`${workerBaseUrl}/render/mp4`, {
      method: 'POST',
      headers,
      body: forwardForm,
      redirect: 'manual',
      signal: AbortSignal.timeout(WORKER_TIMEOUT_MS),
    });

    if (upstream.status >= 300 && upstream.status < 400) {
      await failJob('वर्कर से अमान्य रीडायरेक्ट।');
      await recordUsage('failed');
      return renderError('WORKER_REDIRECT_BLOCKED', 'Python वर्कर से अमान्य रीडायरेक्ट प्राप्त हुआ।', 502);
    }

    if (!upstream.ok) {
      const detail = (await upstream.json().catch(() => null)) as {
        detail?: { error?: string } | string;
      } | null;
      const workerMessage =
        detail?.detail && typeof detail.detail === 'object' && typeof detail.detail.error === 'string'
          ? detail.detail.error
          : 'MP4 रेंडर विफल रहा।';
      await failJob(workerMessage);
      await recordUsage('failed');
      return renderError('RENDER_FAILED', workerMessage, 502);
    }

    const bytes = await upstream.arrayBuffer();
    if (bytes.byteLength <= 0 || bytes.byteLength > MAX_OUTPUT_BYTES) {
      await failJob('रेंडर आउटपुट अमान्य है।');
      await recordUsage('failed');
      return renderError('RENDER_FAILED', 'रेंडर आउटपुट अमान्य है।', 502);
    }

    await jobRef.update({
      status: 'completed',
      progress: 100,
      errorMessage: '',
      heartbeatAt: nowIso(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    await recordUsage('completed');

    return new NextResponse(Buffer.from(bytes), {
      headers: {
        'Content-Type': 'video/mp4',
        'X-Job-Id': jobId,
        'X-Output-Width': upstream.headers.get('X-Output-Width') ?? String(RENDER_CANVAS_WIDTH),
        'X-Output-Height': upstream.headers.get('X-Output-Height') ?? String(RENDER_CANVAS_HEIGHT),
      },
    });
  } catch (err) {
    if (jobStarted) {
      await failJob('रेंडर अनुरोध विफल रहा।');
      await recordUsage('failed');
    }
    const raw = err instanceof Error ? err.message : 'रेंडर सेवा उपलब्ध नहीं है।';
    return renderError('UPSTREAM_ERROR', redactSecrets(raw), 502);
  }
}
