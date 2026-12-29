import { NextRequest, NextResponse } from 'next/server';
import {
  SESSION_COOKIE_NAME,
  getNasvenOidcConfig,
  getRedirectUri,
  getSessionAsync,
} from '@/lib/oauth';

export async function GET(request: NextRequest) {
  const cfg = getNasvenOidcConfig();
  const sid = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await getSessionAsync(sid);

  let issuerHost: string | null = null;
  if (cfg.ok) {
    try {
      issuerHost = new URL(cfg.config.endpoints.issuerUrl).host;
    } catch {
      issuerHost = null;
    }
  }

  return NextResponse.json({
    configured: cfg.ok,
    configError: cfg.ok ? null : cfg.reason,
    issuerHost,
    redirectUri: getRedirectUri('/auth/callback'),
    authenticated: Boolean(session),
    user: session ? session.user : null,
  });
}
