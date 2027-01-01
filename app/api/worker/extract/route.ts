import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedSessionAsync } from '@/lib/auth-guard';
import { isAllowedRequestOrigin } from '@/lib/oauth';
import { fetchLiveUsdToInrSnapshot } from '@/lib/fx-rate';
import { requirePaidAccessForSession } from '@/lib/paid-access';
import { redactSecrets } from '@/lib/redact';
import { recordShadowUsageSession } from '@/lib/usage-recorder';

const MAX_DIRECT_EXTRACT_BYTES = 30 * 1024 * 1024; // 30 MiB (fits under Cloud Run 32 MiB HTTP/1 limit)
const MAX_MULTIPART_CONTENT_LENGTH = 31 * 1024 * 1024; // allows multipart framing overhead under 32 MiB
const IAM_TOKEN_CACHE_TTL_MS = 45 * 60 * 1000; // 45 minutes (Cloud Run ID tokens expire in 60 min)
const PAYLOAD_TOO_LARGE_ERROR =
  'सीधे HTTP/1 अपलोड की सीमा 30 MiB है (Google Cloud Run की 32 MiB HTTP/1 अनुरोध सीमा के कारण)। 30–50 MB तक की बड़ी फ़ाइलों के लिए Phase 2 में Cloud Storage अपलोड का उपयोग करें।';

let cachedIamToken: { audience: string; token: string; expiresAt: number } | null = null;

function isBlockedWorkerHost(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (
    !host ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '169.254.169.254' ||
    host.startsWith('169.254.') ||
    host === '::ffff:169.254.169.254' ||
    host === '::ffff:a9fe:a9fe' ||
    host.startsWith('::ffff:169.254.') ||
    host.startsWith('::ffff:a9fe:') ||
    host.startsWith('fe80:') ||
    host === 'metadata.google.internal' ||
    host.endsWith('.metadata.google.internal') ||
    host === 'metadata.goog'
  ) {
    return true;
  }
  return false;
}

function getValidatedWorkerBaseUrl(): string | null {
  const raw = process.env.PURURUPA_WORKER_URL?.trim();
  if (!raw) return null;
  const requireHttps = process.env.PURURUPA_WORKER_USE_IAM_TOKEN === 'true';
  try {
    const parsed = new URL(raw);
    if (requireHttps) {
      if (parsed.protocol !== 'https:') return null;
    } else if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (parsed.username || parsed.password) return null;
    if (isBlockedWorkerHost(parsed.hostname)) return null;
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

async function fetchCloudRunIdToken(audience: string): Promise<string | null> {
  if (process.env.PURURUPA_WORKER_USE_IAM_TOKEN !== 'true') {
    return null;
  }
  if (
    cachedIamToken &&
    cachedIamToken.audience === audience &&
    cachedIamToken.expiresAt > Date.now()
  ) {
    return cachedIamToken.token;
  }
  try {
    const metadataUrl = `http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=${encodeURIComponent(audience)}`;
    const resp = await fetch(metadataUrl, {
      method: 'GET',
      headers: { 'Metadata-Flavor': 'Google' },
      redirect: 'manual',
      signal: AbortSignal.timeout(3_000),
    });
    if (!resp.ok) {
      console.error(`Worker IAM ID token fetch failed with HTTP ${resp.status}`);
      return null;
    }
    const token = (await resp.text()).trim();
    if (!token) return null;
    cachedIamToken = {
      audience,
      token,
      expiresAt: Date.now() + IAM_TOKEN_CACHE_TTL_MS,
    };
    return token;
  } catch (err) {
    console.error(
      'Worker IAM ID token fetch error:',
      redactSecrets(err instanceof Error ? err.message : String(err))
    );
    return null;
  }
}

export async function POST(req: NextRequest) {
  if (!isAllowedRequestOrigin(req.headers.get('origin') ?? undefined)) {
    return NextResponse.json(
      { code: 'FORBIDDEN_ORIGIN', error: 'अमान्य अनुरोध स्रोत।' },
      { status: 403 }
    );
  }

  const auth = await requireAuthenticatedSessionAsync(req);
  if (!auth.ok) return auth.response;

  const paid = await requirePaidAccessForSession(auth.session);
  if (!paid.ok) return paid.response;

  const workerBaseUrl = getValidatedWorkerBaseUrl();
  if (!workerBaseUrl) {
    return NextResponse.json(
      {
        code: 'WORKER_NOT_CONFIGURED',
        error:
          'Python एक्सट्रैक्शन वर्कर (PURURUPA_WORKER_URL) अभी कॉन्फ़िगर नहीं है। Compute Engine या Cloud Run वर्कर डिप्लॉय होने के बाद यह सक्रिय होगा।',
      },
      { status: 503 }
    );
  }

  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_MULTIPART_CONTENT_LENGTH) {
      return NextResponse.json(
        { code: 'PAYLOAD_TOO_LARGE', error: PAYLOAD_TOO_LARGE_ERROR },
        { status: 413 }
      );
    }
  }

  try {
    const formData = await req.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: 'कृपया एक मान्य फ़ाइल अपलोड करें।' },
        { status: 400 }
      );
    }
    if (file.size <= 0) {
      return NextResponse.json(
        { error: 'कृपया एक मान्य फ़ाइल अपलोड करें।' },
        { status: 400 }
      );
    }
    if (file.size > MAX_DIRECT_EXTRACT_BYTES) {
      return NextResponse.json(
        { code: 'PAYLOAD_TOO_LARGE', error: PAYLOAD_TOO_LARGE_ERROR },
        { status: 413 }
      );
    }

    const forwardForm = new FormData();
    forwardForm.append('file', file, file.name);

    const headers = new Headers();
    const useIamToken = process.env.PURURUPA_WORKER_USE_IAM_TOKEN === 'true';
    if (useIamToken) {
      const idToken = await fetchCloudRunIdToken(new URL(workerBaseUrl).origin);
      if (!idToken) {
        return NextResponse.json(
          {
            code: 'WORKER_AUTH_UNAVAILABLE',
            error: 'Python वर्कर प्रमाणीकरण टोकन प्राप्त नहीं हो सका। कृपया पुनः प्रयास करें।',
          },
          { status: 503 }
        );
      }
      headers.set('Authorization', `Bearer ${idToken}`);
    }

    const fxSnapshot = await fetchLiveUsdToInrSnapshot();
    const startedAtMs = Date.now();
    let outcome: 'completed' | 'failed' = 'failed';
    try {
      const upstream = await fetch(`${workerBaseUrl}/extract`, {
        method: 'POST',
        headers,
        body: forwardForm,
        redirect: 'manual',
        signal: AbortSignal.timeout(60_000),
      });

      if (upstream.status >= 300 && upstream.status < 400) {
        return NextResponse.json(
          {
            code: 'WORKER_REDIRECT_BLOCKED',
            error: 'Python वर्कर से अमान्य रीडायरेक्ट प्राप्त हुआ।',
          },
          { status: 502 }
        );
      }

      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        const detail =
          data && typeof data === 'object' && 'detail' in data && typeof data.detail === 'string'
            ? redactSecrets(data.detail)
            : 'Python वर्कर से एक्सट्रैक्शन विफल रहा।';
        return NextResponse.json(
          {
            code: 'WORKER_ERROR',
            error: detail,
          },
          { status: upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502 }
        );
      }

      outcome = 'completed';
      return NextResponse.json(data);
    } finally {
      const endedAtMs = Date.now();
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          recordShadowUsageSession({
            ownerSub: auth.session.user.sub,
            modelId: 'extract-cpu-v1',
            startedAtMs,
            endedAtMs,
            outcome,
            fxSnapshot,
          }),
          new Promise<void>((resolve) => {
            timeoutId = setTimeout(resolve, 1_500);
          }),
        ]);
      } catch (meterErr) {
        console.warn(
          'Shadow metering failed safely:',
          redactSecrets(meterErr instanceof Error ? meterErr.message : String(meterErr))
        );
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
      }
    }
  } catch (err) {
    const message = redactSecrets(
      err instanceof Error ? err.message : 'वर्कर से संपर्क नहीं हो सका।'
    );
    return NextResponse.json({ code: 'UPSTREAM_ERROR', error: message }, { status: 502 });
  }
}
