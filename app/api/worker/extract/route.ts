import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedSessionAsync } from '@/lib/auth-guard';
import { redactSecrets } from '@/lib/redact';

const MAX_DIRECT_EXTRACT_BYTES = 30 * 1024 * 1024; // 30 MiB (fits under Cloud Run 32 MiB HTTP/1 limit)
const MAX_MULTIPART_CONTENT_LENGTH = 31 * 1024 * 1024; // allows multipart framing overhead under 32 MiB
const PAYLOAD_TOO_LARGE_ERROR =
  'सीधे HTTP/1 अपलोड की सीमा 30 MiB है (Google Cloud Run की 32 MiB HTTP/1 अनुरोध सीमा के कारण)। 30–50 MB तक की बड़ी फ़ाइलों के लिए Phase 2 में Cloud Storage अपलोड का उपयोग करें।';

function getValidatedWorkerBaseUrl(): string | null {
  const raw = process.env.PURURUPA_WORKER_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      host === 'metadata.goog'
    ) {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

async function fetchCloudRunIdToken(audience: string): Promise<string | null> {
  if (process.env.PURURUPA_WORKER_USE_IAM_TOKEN !== 'true') {
    return null;
  }
  try {
    const metadataUrl = `http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=${encodeURIComponent(audience)}`;
    const resp = await fetch(metadataUrl, {
      method: 'GET',
      headers: { 'Metadata-Flavor': 'Google' },
      signal: AbortSignal.timeout(3_000),
    });
    if (!resp.ok) {
      console.error(`Worker IAM ID token fetch failed with HTTP ${resp.status}`);
      return null;
    }
    const token = (await resp.text()).trim();
    return token.length > 0 ? token : null;
  } catch (err) {
    console.error(
      'Worker IAM ID token fetch error:',
      redactSecrets(err instanceof Error ? err.message : String(err))
    );
    return null;
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedSessionAsync(req);
  if (!auth.ok) return auth.response;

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
    const idToken = await fetchCloudRunIdToken(new URL(workerBaseUrl).origin);
    if (idToken) {
      headers.set('Authorization', `Bearer ${idToken}`);
    }

    const upstream = await fetch(`${workerBaseUrl}/extract`, {
      method: 'POST',
      headers,
      body: forwardForm,
      signal: AbortSignal.timeout(60_000),
    });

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

    return NextResponse.json(data);
  } catch (err) {
    const message = redactSecrets(
      err instanceof Error ? err.message : 'वर्कर से संपर्क नहीं हो सका।'
    );
    return NextResponse.json({ code: 'UPSTREAM_ERROR', error: message }, { status: 502 });
  }
}
