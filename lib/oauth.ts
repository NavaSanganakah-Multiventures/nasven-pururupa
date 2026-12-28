import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export interface NasvenOidcUser {
  sub: string;
  name: string;
  email: string;
  emailVerified: boolean;
}

export interface NasvenOidcEndpoints {
  issuerUrl: string;
  discoveryUrl: string;
  authorizeUrl: string;
  tokenUrl: string;
  userinfoUrl: string;
  logoutUrl: string;
}

export interface NasvenOidcConfig {
  endpoints: NasvenOidcEndpoints;
  clientId: string;
  clientSecret?: string;
  scopes: string;
}

interface PendingStateEntry {
  nonceHash: string;
  codeVerifier: string;
  expiresAt: number;
}

interface SessionEntry {
  accessToken: string;
  idToken?: string;
  user: NasvenOidcUser;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __nasvenOAuthPendingStates?: Map<string, PendingStateEntry>;
  __nasvenOAuthSessions?: Map<string, SessionEntry>;
};

const pendingStates = (globalStore.__nasvenOAuthPendingStates ??= new Map());
const sessions = (globalStore.__nasvenOAuthSessions ??= new Map());

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  return Boolean(originHeader && originHeader === getExpectedOrigin());
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function isDisallowedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower === '169.254.169.254' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4 = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

/**
 * Exact OIDC endpoints documented in NavaSanganakah-Multiventures/nasven-system.
 */
export function buildNasvenEndpoints(rawIssuer: string): {
  ok: true;
  endpoints: NasvenOidcEndpoints;
} | {
  ok: false;
  reason: string;
} {
  let parsed: URL;
  try {
    parsed = new URL(rawIssuer.trim());
  } catch {
    return { ok: false, reason: 'NASVEN_OIDC_ISSUER का URL प्रारूप अमान्य है।' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'NASVEN_OIDC_ISSUER के लिए केवल HTTPS अनुमत है।' };
  }

  if (isDisallowedHost(parsed.hostname)) {
    return { ok: false, reason: 'NASVEN_OIDC_ISSUER में निजी या लोकल पता अनुमत नहीं है।' };
  }

  const base = parsed.origin + parsed.pathname.replace(/\/+$/, '');
  return {
    ok: true,
    endpoints: {
      issuerUrl: base,
      discoveryUrl: `${base}/.well-known/openid-configuration`,
      authorizeUrl: `${base}/api/v1/oauth/authorize`,
      tokenUrl: `${base}/api/v1/oauth/token`,
      userinfoUrl: `${base}/api/v1/oauth/userinfo`,
      logoutUrl: `${base}/api/v1/oauth/logout`,
    },
  };
}

export function getNasvenOidcConfig(): {
  ok: true;
  config: NasvenOidcConfig;
} | {
  ok: false;
  reason: string;
} {
  const issuer = process.env['NASVEN_OIDC_ISSUER']?.trim() || '';
  const clientId = process.env['NASVEN_OIDC_CLIENT_ID']?.trim() || '';
  const clientSecret = process.env['NASVEN_OIDC_CLIENT_SECRET']?.trim() || undefined;

  if (!issuer || !clientId) {
    return {
      ok: false,
      reason:
        'NASVEN_OIDC_ISSUER और NASVEN_OIDC_CLIENT_ID अभी सेट नहीं हैं। कृपया Settings > Secrets में इन्हें जोड़ें।',
    };
  }

  const built = buildNasvenEndpoints(issuer);
  if (!built.ok) return built;

  return {
    ok: true,
    config: {
      endpoints: built.endpoints,
      clientId,
      clientSecret,
      scopes: 'openid profile email',
    },
  };
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function base64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = base64Url(crypto.randomBytes(32));
  const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier, 'ascii').digest());
  return { codeVerifier, codeChallenge };
}

export function createOAuthState(codeVerifier: string): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { ok: true; codeVerifier: string } | { ok: false } {
  if (!incomingState || !cookieNonce) return { ok: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { ok: false };
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return { ok: false };

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return { ok: false };
  }
  return { ok: true, codeVerifier: entry.codeVerifier };
}

export function saveSession(
  sessionId: string,
  payload: { accessToken: string; idToken?: string; user: NasvenOidcUser }
): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, {
    accessToken: payload.accessToken,
    idToken: payload.idToken,
    user: payload.user,
    expiresAt: now + SESSION_TTL_MS,
  });
}

export function getSession(sessionId: string | undefined): SessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteSession(sessionId: string | undefined): SessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId) ?? null;
  sessions.delete(sessionId);
  return entry;
}

export function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'प्रमाणीकरण सफल नहीं हो सका।' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'NASVEN Account से सफलतापूर्वक साइन इन हो गया। यह विंडो अपने आप बंद हो जाएगी।'
    : 'साइन इन सफल नहीं हो सका। आप इस विंडो को बंद करके पुनः प्रयास कर सकते हैं।';

  return `<!doctype html>
<html lang="hi">
  <head><meta charset="utf-8" /><title>NASVEN Account OAuth</title></head>
  <body style="font-family: system-ui, sans-serif; padding: 24px; color: #0f172a;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
