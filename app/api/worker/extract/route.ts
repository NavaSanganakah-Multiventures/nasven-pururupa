import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, getSession } from '@/lib/oauth';
import { redactSecrets } from '@/lib/redact';

const MAX_EXTRACT_BYTES = 50 * 1024 * 1024; // 50 MB

function getValidatedWorkerBaseUrl(): string | null {
  const raw = process.env.PURURUPA_WORKER_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.hostname === '169.254.169.254') return null;
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const sessionId = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = getSession(sessionId);
  if (!session) {
    return NextResponse.json(
      { code: 'UNAUTHORIZED', error: 'कृपया पहले NASVEN Account से साइन इन करें।' },
      { status: 401 }
    );
  }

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

  try {
    const formData = await req.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: 'कृपया एक मान्य फ़ाइल अपलोड करें।' },
        { status: 400 }
      );
    }
    if (file.size <= 0 || file.size > MAX_EXTRACT_BYTES) {
      return NextResponse.json(
        { error: 'फ़ाइल का आकार 50 MB के भीतर होना चाहिए।' },
        { status: 400 }
      );
    }

    const forwardForm = new FormData();
    forwardForm.append('file', file, file.name);

    const upstream = await fetch(`${workerBaseUrl}/extract`, {
      method: 'POST',
      body: forwardForm,
      signal: AbortSignal.timeout(60_000),
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return NextResponse.json(
        {
          code: 'WORKER_ERROR',
          error:
            typeof data.detail === 'string'
              ? redactSecrets(data.detail)
              : 'Python वर्कर से एक्सट्रैक्शन विफल रहा।',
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
