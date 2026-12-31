import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import {
  requireAuthenticatedSession,
  requireAuthenticatedSessionAsync,
} from './auth-guard.ts';
import {
  SESSION_COOKIE_NAME,
  deleteSession,
  deleteSessionAsync,
  saveSession,
  saveSessionAsync,
  type OAuthStore,
  type SessionEntry,
} from './oauth.ts';

test('auth-guard: returns 401 UNAUTHORIZED when session cookie is missing or invalid', async () => {
  const noCookieReq = new NextRequest('https://pururupa.nasven.com/api/ai/assist', {
    method: 'POST',
  });
  const missingRes = requireAuthenticatedSession(noCookieReq);
  assert.equal(missingRes.ok, false);
  if (!missingRes.ok) {
    assert.equal(missingRes.response.status, 401);
    const body = (await missingRes.response.json()) as { code?: string };
    assert.equal(body.code, 'UNAUTHORIZED');
  }

  const badCookieReq = new NextRequest('https://pururupa.nasven.com/api/ai/assist', {
    method: 'POST',
    headers: { cookie: `${SESSION_COOKIE_NAME}=invalid-session-token` },
  });
  const badRes = requireAuthenticatedSession(badCookieReq);
  assert.equal(badRes.ok, false);
  if (!badRes.ok) {
    assert.equal(badRes.response.status, 401);
  }
});

test('auth-guard: allows requests with a valid active session cookie', () => {
  const sid = 'test-auth-guard-valid-session';
  saveSession(sid, {
    accessToken: 'synthetic-access-token',
    user: {
      sub: 'user-123',
      name: 'Test User',
      email: 'test@example.com',
      emailVerified: true,
    },
  });

  try {
    const req = new NextRequest('https://pururupa.nasven.com/api/ai/assist', {
      method: 'POST',
      headers: { cookie: `${SESSION_COOKIE_NAME}=${sid}` },
    });
    const res = requireAuthenticatedSession(req);
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.session.user.sub, 'user-123');
    }
  } finally {
    deleteSession(sid);
  }
});

test('auth-guard async: works with default fallback store', async () => {
  const missingReq = new NextRequest('https://pururupa.nasven.com/api/ai/assist', {
    method: 'POST',
  });
  const missingRes = await requireAuthenticatedSessionAsync(missingReq);
  assert.equal(missingRes.ok, false);
  if (!missingRes.ok) {
    assert.equal(missingRes.response.status, 401);
  }

  const sid = 'test-auth-guard-async-fallback';
  await saveSessionAsync(sid, {
    accessToken: 'synthetic-access-token',
    user: {
      sub: 'user-async-1',
      name: 'Async Test User',
      email: 'async@example.com',
      emailVerified: true,
    },
  });

  try {
    const req = new NextRequest('https://pururupa.nasven.com/api/ai/assist', {
      method: 'POST',
      headers: { cookie: `${SESSION_COOKIE_NAME}=${sid}` },
    });
    const res = await requireAuthenticatedSessionAsync(req);
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.session.user.sub, 'user-async-1');
    }
  } finally {
    await deleteSessionAsync(sid);
  }
});

test('auth-guard async: uses injected OAuthStore and rejects expired sessions', async () => {
  const backing = new Map<string, SessionEntry>();
  const mockStore: OAuthStore = {
    async saveState() {},
    async consumeState() {
      return null;
    },
    async saveSession(sessionId, entry) {
      backing.set(sessionId, entry);
    },
    async getSession(sessionId) {
      return backing.get(sessionId) ?? null;
    },
    async deleteSession(sessionId) {
      const entry = backing.get(sessionId) ?? null;
      backing.delete(sessionId);
      return entry;
    },
    async revokeSession(sessionId) {
      const entry = backing.get(sessionId) ?? null;
      backing.delete(sessionId);
      return { ok: true, removed: entry && entry.expiresAt > Date.now() ? entry : null };
    },
  };

  const validSid = 'mock-store-valid-sid';
  backing.set(validSid, {
    accessToken: 'synthetic-mock-token',
    user: {
      sub: 'user-mock-store',
      name: 'Mock Store User',
      email: 'mock@example.com',
      emailVerified: true,
    },
    expiresAt: Date.now() + 60_000,
  });

  const okReq = new NextRequest('https://pururupa.nasven.com/api/worker/extract', {
    method: 'POST',
    headers: { cookie: `${SESSION_COOKIE_NAME}=${validSid}` },
  });
  const okRes = await requireAuthenticatedSessionAsync(okReq, mockStore);
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.session.user.sub, 'user-mock-store');
  }

  const expiredSid = 'mock-store-expired-sid';
  backing.set(expiredSid, {
    accessToken: 'synthetic-expired-token',
    user: {
      sub: 'user-expired',
      name: 'Expired User',
      email: 'expired@example.com',
      emailVerified: true,
    },
    expiresAt: Date.now() - 1_000,
  });

  const expReq = new NextRequest('https://pururupa.nasven.com/api/worker/extract', {
    method: 'POST',
    headers: { cookie: `${SESSION_COOKIE_NAME}=${expiredSid}` },
  });
  const expRes = await requireAuthenticatedSessionAsync(expReq, mockStore);
  assert.equal(expRes.ok, false);
  if (!expRes.ok) {
    assert.equal(expRes.response.status, 401);
  }
});
