import { NextRequest, NextResponse } from 'next/server';
import {
  SESSION_COOKIE_NAME,
  deleteSessionAsync,
  getNasvenOidcConfig,
  isAllowedRequestOrigin,
} from '@/lib/oauth';

export async function POST(request: NextRequest) {
  // Enforce exact Origin match on SameSite=None cookie mutations (CSRF defense)
  if (!isAllowedRequestOrigin(request.headers.get('origin') ?? undefined)) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
  }

  const sid = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const removed = await deleteSessionAsync(sid);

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

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
    maxAge: 0,
  });
  return response;
}
