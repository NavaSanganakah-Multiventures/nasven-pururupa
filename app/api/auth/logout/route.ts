import { NextRequest, NextResponse } from 'next/server';
import {
  SESSION_COOKIE_NAME,
  revokeLocalSession,
  getNasvenOidcConfig,
  isAllowedRequestOrigin,
} from '@/lib/oauth';
import { redactSecrets } from '@/lib/redact';

export async function POST(request: NextRequest) {
  // Enforce exact Origin match on SameSite=None cookie mutations (CSRF defense)
  if (!isAllowedRequestOrigin(request.headers.get('origin') ?? undefined)) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
  }

  const sid = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  let revoked: Awaited<ReturnType<typeof revokeLocalSession>>;
  try {
    revoked = await revokeLocalSession(sid);
  } catch (err) {
    console.error('Unexpected logout error:', redactSecrets(err instanceof Error ? err.message : String(err)));
    return clearSessionCookie(
      NextResponse.json(
        { ok: false, code: 'LOGOUT_ERROR', error: 'सर्वर सत्र समाप्त नहीं हो सका।' },
        { status: 500 }
      )
    );
  }
  if (!revoked.ok) {
    return clearSessionCookie(
      NextResponse.json(
        { ok: false, code: 'SESSION_REVOCATION_FAILED', error: 'सर्वर सत्र समाप्त नहीं हो सका।' },
        { status: 503 }
      )
    );
  }
  const removed = revoked.removed;

  // Best-effort upstream logout notification (never fails local sign-out)
  if (removed?.accessToken) {
    const cfg = getNasvenOidcConfig();
    if (cfg.ok) {
      fetch(cfg.config.endpoints.logoutUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${removed.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(
          removed.idToken ? { id_token_hint: removed.idToken } : {}
        ),
      }).catch(() => {});
    }
  }

  return clearSessionCookie(NextResponse.json({ ok: true }));
}

function clearSessionCookie(response: NextResponse) {
  // Clear the browser's own session even if server-side revocation failed.
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
    maxAge: 0,
  });
  return response;
}
