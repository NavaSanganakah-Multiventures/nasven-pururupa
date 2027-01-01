import crypto from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { getAdminFirestore } from './firebase-admin-server';
import { redactSecrets } from './redact';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';
export const OAUTH_STATES_COLLECTION = 'server_oauth_states';
export const OAUTH_SESSIONS_COLLECTION = 'server_oauth_sessions';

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

export interface PendingStateEntry {
  nonceHash: string;
  codeVerifier: string;
  expiresAt: number;
}

export interface SessionEntry {
  accessToken: string;
  idToken?: string;
  user: NasvenOidcUser;
  expiresAt: number;
}

export type SessionRevocationResult =
  | { ok: true; removed: SessionEntry | null }
  | { ok: false };

export interface OAuthStore {
  saveState(state: string, entry: PendingStateEntry): Promise<void>;
  consumeState(state: string): Promise<PendingStateEntry | null>;
  saveSession(sessionId: string, entry: SessionEntry): Promise<void>;
  getSession(sessionId: string): Promise<SessionEntry | null>;
  /** Legacy lookup-style deletion; null can mean absent or storage failure. */
  deleteSession(sessionId: string): Promise<SessionEntry | null>;
  /** Logout uses this explicit outcome so storage failure cannot look successful. */
  revokeSession(sessionId: string): Promise<SessionRevocationResult>;
}

export interface OAuthDocSnapshot {
  exists: boolean;
  data(): Record<string, unknown> | undefined;
}

export interface OAuthDocRef {
  get(): Promise<OAuthDocSnapshot>;
  set(data: Record<string, unknown>): Promise<unknown>;
  delete(): Promise<unknown>;
}

export interface OAuthFirestoreLike<TDocRef extends OAuthDocRef = OAuthDocRef> {
  collection(name: string): {
    doc(id: string): TDocRef;
  };
  runTransaction<T>(
    fn: (tx: {
      get(docRef: TDocRef): Promise<OAuthDocSnapshot>;
      delete(docRef: TDocRef): unknown;
    }) => Promise<T>
  ): Promise<T>;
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

const OAUTH_DOC_ID_CONTEXT = 'nasven-pururupa-oauth-doc-id-v1';
const OAUTH_SCRYPT_OPTIONS: crypto.ScryptOptions = { N: 16384, r: 8, p: 1 };
const OAUTH_HASH_BYTES = 32;
const OAUTH_TOKEN_HEX_RE = /^[0-9a-f]{64}$/;

/**
 * Validates that an opaque CSPRNG OAuth token (`state`, `nonce`, or `sessionId`)
 * is exactly 64 lowercase hex characters before running memory-hard scrypt.
 */
export function isValidOpaqueOAuthToken(value: string | undefined): value is string {
  return typeof value === 'string' && OAUTH_TOKEN_HEX_RE.test(value);
}

function scryptAsync(value: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(value, salt, OAUTH_HASH_BYTES, OAUTH_SCRYPT_OPTIONS, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

/**
 * Derives a deterministic 64-hex-char Firestore document ID from a high-entropy
 * CSPRNG OAuth token (`state` or `sessionId`) using scrypt so raw tokens are
 * never stored as document IDs.
 */
export async function deriveOAuthDocId(token: string): Promise<string> {
  const derived = await scryptAsync(token, OAUTH_DOC_ID_CONTEXT);
  return derived.toString('hex');
}

function hashOAuthNonceSync(nonce: string, saltHex?: string): string {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto
    .scryptSync(nonce, salt, OAUTH_HASH_BYTES, OAUTH_SCRYPT_OPTIONS)
    .toString('hex');
  return `${salt}:${derived}`;
}

export async function hashOAuthNonceAsync(nonce: string, saltHex?: string): Promise<string> {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(nonce, salt)).toString('hex');
  return `${salt}:${derived}`;
}

function verifyNonceHashSync(storedHash: string, cookieNonce: string): boolean {
  if (!isValidOpaqueOAuthToken(cookieNonce)) return false;
  const sep = storedHash.indexOf(':');
  if (sep <= 0) return false;
  const saltHex = storedHash.slice(0, sep);
  const actual = hashOAuthNonceSync(cookieNonce, saltHex);
  const expectedBuf = Buffer.from(storedHash, 'utf8');
  const actualBuf = Buffer.from(actual, 'utf8');
  return (
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf)
  );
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
    nonceHash: hashOAuthNonceSync(nonce),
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

  if (!verifyNonceHashSync(entry.nonceHash, cookieNonce)) {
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

function toEpochMs(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value === 'object') {
    const maybeTs = value as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof maybeTs.toMillis === 'function') {
      const ms = maybeTs.toMillis();
      if (Number.isFinite(ms)) return ms;
    }
    if (typeof maybeTs.seconds === 'number' && Number.isFinite(maybeTs.seconds)) {
      const nanos =
        typeof maybeTs.nanoseconds === 'number' && Number.isFinite(maybeTs.nanoseconds)
          ? maybeTs.nanoseconds
          : 0;
      return maybeTs.seconds * 1000 + Math.floor(nanos / 1_000_000);
    }
  }
  return 0;
}

function parsePendingState(data: Record<string, unknown> | undefined): PendingStateEntry | null {
  if (!data) return null;
  if (typeof data.nonceHash !== 'string' || typeof data.codeVerifier !== 'string') return null;
  const expiresAt = toEpochMs(data.expiresAt);
  if (!expiresAt) return null;
  return {
    nonceHash: data.nonceHash,
    codeVerifier: data.codeVerifier,
    expiresAt,
  };
}

function parseSessionEntry(data: Record<string, unknown> | undefined): SessionEntry | null {
  if (!data) return null;
  if (typeof data.accessToken !== 'string' || !data.user || typeof data.user !== 'object') {
    return null;
  }
  const u = data.user as Record<string, unknown>;
  if (typeof u.sub !== 'string' || !u.sub) return null;
  const expiresAt = toEpochMs(data.expiresAt);
  if (!expiresAt) return null;

  return {
    accessToken: data.accessToken,
    ...(typeof data.idToken === 'string' && data.idToken ? { idToken: data.idToken } : {}),
    user: {
      sub: u.sub,
      name: typeof u.name === 'string' ? u.name : 'NASVEN उपयोगकर्ता',
      email: typeof u.email === 'string' ? u.email : '',
      emailVerified: u.emailVerified === true,
    },
    expiresAt,
  };
}

async function verifyNonceHashAsync(storedHash: string, cookieNonce: string): Promise<boolean> {
  if (!isValidOpaqueOAuthToken(cookieNonce)) return false;
  const sep = storedHash.indexOf(':');
  if (sep <= 0) return false;
  const saltHex = storedHash.slice(0, sep);
  const actual = await hashOAuthNonceAsync(cookieNonce, saltHex);
  const expectedBuf = Buffer.from(storedHash, 'utf8');
  const actualBuf = Buffer.from(actual, 'utf8');
  return (
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf)
  );
}

/**
 * In-memory OAuthStore backed by process-local Maps (fallback for local dev and unit tests).
 * Shares state/session Maps with the synchronous helpers.
 */
export const memoryOAuthStore: OAuthStore = {
  async saveState(state, entry) {
    const now = Date.now();
    for (const [key, existing] of pendingStates.entries()) {
      if (existing.expiresAt <= now) pendingStates.delete(key);
    }
    while (pendingStates.size >= MAX_PENDING_STATES) {
      const oldestKey = pendingStates.keys().next().value;
      if (!oldestKey) break;
      pendingStates.delete(oldestKey);
    }
    pendingStates.set(state, entry);
  },

  async consumeState(state) {
    const entry = pendingStates.get(state);
    if (!entry) return null;
    pendingStates.delete(state);
    if (entry.expiresAt <= Date.now()) return null;
    return entry;
  },

  async saveSession(sessionId, entry) {
    const now = Date.now();
    for (const [key, existing] of sessions.entries()) {
      if (existing.expiresAt <= now) sessions.delete(key);
    }
    while (sessions.size >= MAX_SESSIONS) {
      const oldestKey = sessions.keys().next().value;
      if (!oldestKey) break;
      sessions.delete(oldestKey);
    }
    sessions.set(sessionId, entry);
  },

  async getSession(sessionId) {
    const entry = sessions.get(sessionId);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      sessions.delete(sessionId);
      return null;
    }
    return entry;
  },

  async revokeSession(sessionId) {
    const entry = sessions.get(sessionId) ?? null;
    sessions.delete(sessionId);
    return { ok: true, removed: entry && entry.expiresAt > Date.now() ? entry : null };
  },

  async deleteSession(sessionId) {
    const result = await memoryOAuthStore.revokeSession(sessionId);
    return result.ok ? result.removed : null;
  },
};

/**
 * Firestore Admin SDK OAuthStore for multi-instance Cloud Run / App Hosting deployments.
 * Uses scrypt-derived hashes of `state` and `sessionId` as document IDs (never raw tokens) and
 * atomic transactions to guarantee single-use OAuth state consumption.
 */
export function createFirestoreOAuthStore<TDocRef extends OAuthDocRef>(
  db: OAuthFirestoreLike<TDocRef>
): OAuthStore {
  const store: OAuthStore = {
    async saveState(state, entry) {
      if (!isValidOpaqueOAuthToken(state)) {
        throw new Error('Invalid OAuth state token format');
      }
      const docRef = db.collection(OAUTH_STATES_COLLECTION).doc(await deriveOAuthDocId(state));
      try {
        await docRef.set({
          nonceHash: entry.nonceHash,
          codeVerifier: entry.codeVerifier,
          expiresAt: Timestamp.fromMillis(entry.expiresAt),
        });
      } catch (err) {
        console.error(
          'OAuth state save failed:',
          redactSecrets(err instanceof Error ? err.message : String(err))
        );
        throw err;
      }
    },

    async consumeState(state) {
      if (!isValidOpaqueOAuthToken(state)) return null;
      const docRef = db.collection(OAUTH_STATES_COLLECTION).doc(await deriveOAuthDocId(state));
      try {
        return await db.runTransaction(async (tx) => {
          const snap = await tx.get(docRef);
          if (!snap.exists) return null;
          // Single-use: always delete atomically inside the transaction, even if expired or malformed.
          tx.delete(docRef);
          const entry = parsePendingState(snap.data());
          if (!entry || entry.expiresAt <= Date.now()) return null;
          return entry;
        });
      } catch (err) {
        console.error(
          'OAuth state consume failed:',
          redactSecrets(err instanceof Error ? err.message : String(err))
        );
        return null;
      }
    },

    async saveSession(sessionId, entry) {
      if (!isValidOpaqueOAuthToken(sessionId)) {
        throw new Error('Invalid OAuth session token format');
      }
      const docRef = db.collection(OAUTH_SESSIONS_COLLECTION).doc(await deriveOAuthDocId(sessionId));
      try {
        const docPayload: Record<string, unknown> = {
          accessToken: entry.accessToken,
          user: entry.user,
          expiresAt: Timestamp.fromMillis(entry.expiresAt),
        };
        if (entry.idToken) {
          docPayload.idToken = entry.idToken;
        }
        await docRef.set(docPayload);
      } catch (err) {
        console.error(
          'OAuth session save failed:',
          redactSecrets(err instanceof Error ? err.message : String(err))
        );
        throw err;
      }
    },

    async getSession(sessionId) {
      if (!isValidOpaqueOAuthToken(sessionId)) return null;
      const docRef = db.collection(OAUTH_SESSIONS_COLLECTION).doc(await deriveOAuthDocId(sessionId));
      try {
        const snap = await docRef.get();
        if (!snap.exists) return null;
        const entry = parseSessionEntry(snap.data());
        if (!entry || entry.expiresAt <= Date.now()) {
          await docRef.delete().catch(() => {});
          return null;
        }
        return entry;
      } catch (err) {
        console.error(
          'OAuth session read failed:',
          redactSecrets(err instanceof Error ? err.message : String(err))
        );
        return null;
      }
    },

    async revokeSession(sessionId) {
      if (!isValidOpaqueOAuthToken(sessionId)) return { ok: true, removed: null };
      const docRef = db.collection(OAUTH_SESSIONS_COLLECTION).doc(await deriveOAuthDocId(sessionId));
      try {
        const removed = await db.runTransaction(async (tx) => {
          const snap = await tx.get(docRef);
          if (!snap.exists) return null;
          tx.delete(docRef);
          const entry = parseSessionEntry(snap.data());
          if (!entry || entry.expiresAt <= Date.now()) return null;
          return entry;
        });
        return { ok: true, removed };
      } catch (err) {
        console.error(
          'OAuth session delete failed:',
          redactSecrets(err instanceof Error ? err.message : String(err))
        );
        return { ok: false };
      }
    },

    async deleteSession(sessionId) {
      const result = await store.revokeSession(sessionId);
      return result.ok ? result.removed : null;
    },
  };
  return store;
}

function resolveOAuthStore(override?: OAuthStore): OAuthStore {
  if (override) return override;
  const admin = getAdminFirestore();
  if (admin.ok) {
    return createFirestoreOAuthStore(admin.db);
  }
  return memoryOAuthStore;
}

export async function createOAuthStateAsync(
  codeVerifier: string,
  store?: OAuthStore
): Promise<{ state: string; nonce: string }> {
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  await resolveOAuthStore(store).saveState(state, {
    nonceHash: await hashOAuthNonceAsync(nonce),
    codeVerifier,
    expiresAt: Date.now() + STATE_TTL_MS,
  });
  return { state, nonce };
}

export async function consumeOAuthStateAsync(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
  store?: OAuthStore
): Promise<{ ok: true; codeVerifier: string } | { ok: false }> {
  if (!incomingState || !cookieNonce) return { ok: false };
  const entry = await resolveOAuthStore(store).consumeState(incomingState);
  if (!entry || entry.expiresAt <= Date.now()) return { ok: false };
  if (!(await verifyNonceHashAsync(entry.nonceHash, cookieNonce))) return { ok: false };
  return { ok: true, codeVerifier: entry.codeVerifier };
}

export async function saveSessionAsync(
  sessionId: string,
  payload: { accessToken: string; idToken?: string; user: NasvenOidcUser },
  store?: OAuthStore
): Promise<void> {
  await resolveOAuthStore(store).saveSession(sessionId, {
    accessToken: payload.accessToken,
    ...(payload.idToken ? { idToken: payload.idToken } : {}),
    user: payload.user,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
}

export async function getSessionAsync(
  sessionId: string | undefined,
  store?: OAuthStore
): Promise<SessionEntry | null> {
  if (!sessionId) return null;
  const entry = await resolveOAuthStore(store).getSession(sessionId);
  if (!entry || entry.expiresAt <= Date.now()) return null;
  return entry;
}

export async function deleteSessionAsync(
  sessionId: string | undefined,
  store?: OAuthStore
): Promise<SessionEntry | null> {
  if (!sessionId) return null;
  return resolveOAuthStore(store).deleteSession(sessionId);
}

/** Keep a failed revocation distinct from successful/idempotent local sign-out. */
export async function revokeLocalSession(
  sessionId: string | undefined,
  store?: OAuthStore
): Promise<SessionRevocationResult> {
  if (!sessionId) return { ok: true, removed: null };
  // Only the store's transaction failure is classified as revocation failure.
  // Unexpected configuration/programming errors propagate to the route.
  return resolveOAuthStore(store).revokeSession(sessionId);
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
