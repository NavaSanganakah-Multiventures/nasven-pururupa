import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { requireAuthenticatedSession } from './auth-guard.ts';
import { SESSION_COOKIE_NAME, deleteSession, saveSession } from './oauth.ts';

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
