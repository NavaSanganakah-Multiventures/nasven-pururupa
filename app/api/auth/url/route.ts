import { NextResponse } from 'next/server';
import {
  STATE_COOKIE_NAME,
  createOAuthState,
  generatePkcePair,
  getNasvenOidcConfig,
  getRedirectUri,
} from '@/lib/oauth';

export async function GET() {
  const cfg = getNasvenOidcConfig();
  if (!cfg.ok) {
    return NextResponse.json(
      { configured: false, error: cfg.reason },
      { status: 503 }
    );
  }

  const { codeVerifier, codeChallenge } = generatePkcePair();
  const { state, nonce } = createOAuthState(codeVerifier);
  const redirectUri = getRedirectUri('/auth/callback');

  const params = new URLSearchParams({
    client_id: cfg.config.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: cfg.config.scopes,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  const response = NextResponse.json({
    configured: true,
    url: `${cfg.config.endpoints.authorizeUrl}?${params.toString()}`,
  });

  response.cookies.set(STATE_COOKIE_NAME, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/callback',
    maxAge: 600,
  });

  return response;
}
