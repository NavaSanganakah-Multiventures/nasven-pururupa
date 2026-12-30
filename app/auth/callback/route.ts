import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthStateAsync,
  getNasvenOidcConfig,
  getRedirectUri,
  renderOAuthCallbackHtml,
  saveSessionAsync,
  type NasvenOidcUser,
} from '@/lib/oauth';
import { redactSecrets } from '@/lib/redact';

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code') ?? undefined;
  const state = request.nextUrl.searchParams.get('state') ?? undefined;
  const error = request.nextUrl.searchParams.get('error') ?? undefined;
  const stateNonce = request.cookies.get(STATE_COOKIE_NAME)?.value;

  const clearStateCookie = (resp: NextResponse) => {
    resp.cookies.set(STATE_COOKIE_NAME, '', {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/auth/callback',
      maxAge: 0,
    });
    return resp;
  };

  const cfg = getNasvenOidcConfig();
  if (!cfg.ok) {
    return clearStateCookie(
      new NextResponse(renderOAuthCallbackHtml(false, cfg.reason), {
        status: 400,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
    );
  }

  if (error || !code) {
    return clearStateCookie(
      new NextResponse(
        renderOAuthCallbackHtml(false, error || 'NASVEN Account से अनुमति रद्द कर दी गई।'),
        { status: 400, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      )
    );
  }

  const stateResult = await consumeOAuthStateAsync(state, stateNonce);
  if (!stateResult.ok) {
    return clearStateCookie(
      new NextResponse(
        renderOAuthCallbackHtml(false, 'अमान्य या समाप्त OAuth state — कृपया पुनः साइन इन करें।'),
        { status: 400, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      )
    );
  }

  try {
    const tokenBody = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: cfg.config.clientId,
      code,
      redirect_uri: getRedirectUri('/auth/callback'),
      code_verifier: stateResult.codeVerifier,
    });
    if (cfg.config.clientSecret) {
      tokenBody.set('client_secret', cfg.config.clientSecret);
    }

    const tokenResp = await fetch(cfg.config.endpoints.tokenUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: tokenBody,
    });

    const tokenData = (await tokenResp.json().catch(() => ({}))) as {
      access_token?: string;
      id_token?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    // Fetch authoritative profile from NASVEN Account /api/v1/oauth/userinfo
    const userInfoResp = await fetch(cfg.config.endpoints.userinfoUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${tokenData.access_token}`,
      },
    });

    if (!userInfoResp.ok) {
      throw new Error('UserInfo lookup failed');
    }

    const info = (await userInfoResp.json().catch(() => ({}))) as Record<string, unknown>;
    const sub = typeof info.sub === 'string' ? info.sub : '';
    if (!sub) {
      throw new Error('Missing sub claim in userinfo response');
    }

    const user: NasvenOidcUser = {
      sub,
      name:
        typeof info.name === 'string' && info.name.trim()
          ? info.name.trim()
          : typeof info.preferred_username === 'string' && info.preferred_username.trim()
            ? info.preferred_username.trim()
            : 'NASVEN उपयोगकर्ता',
      email: typeof info.email === 'string' ? info.email : '',
      emailVerified: info.email_verified === true,
    };

    const sessionId = crypto.randomBytes(32).toString('hex');
    await saveSessionAsync(sessionId, {
      accessToken: tokenData.access_token,
      idToken: tokenData.id_token,
      user,
    });

    const response = new NextResponse(renderOAuthCallbackHtml(true), {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
    response.cookies.set(SESSION_COOKIE_NAME, sessionId, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return clearStateCookie(response);
  } catch (err) {
    console.error('NASVEN OIDC callback error:', redactSecrets(String(err)));
    // Avoid 502/503/504 so AI Studio Nginx proxy does not replace the HTML response.
    return clearStateCookie(
      new NextResponse(
        renderOAuthCallbackHtml(false, 'NASVEN Account से टोकन सत्यापन विफल रहा।'),
        { status: 500, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      )
    );
  }
}
