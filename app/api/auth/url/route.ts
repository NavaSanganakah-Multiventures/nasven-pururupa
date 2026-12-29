import { NextResponse } from 'next/server';
import {
  STATE_COOKIE_NAME,
  createOAuthStateAsync,
  generatePkcePair,
  getNasvenOidcConfig,
  getRedirectUri,
} from '@/lib/oauth';
import { redactSecrets } from '@/lib/redact';

export async function GET() {
  const cfg = getNasvenOidcConfig();
  if (!cfg.ok) {
    return NextResponse.json(
      { configured: false, error: cfg.reason },
      { status: 503 }
    );
  }

  const { codeVerifier, codeChallenge } = generatePkcePair();
  let state: string;
  let nonce: string;
  try {
    const created = await createOAuthStateAsync(codeVerifier);
    state = created.state;
    nonce = created.nonce;
  } catch (err) {
    return NextResponse.json(
      {
        configured: true,
        error: redactSecrets(
          err instanceof Error
            ? `OAuth state सहेजने में त्रुटि हुई: ${err.message}`
            : 'OAuth state सहेजने में त्रुटि हुई।'
        ),
      },
      { status: 503 }
    );
  }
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
