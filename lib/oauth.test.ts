import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  buildNasvenEndpoints,
  consumeOAuthState,
  createOAuthState,
  deleteSession,
  generatePkcePair,
  getSession,
  renderOAuthCallbackHtml,
  saveSession,
} from './oauth';

test('oauth: builds exact nasven-system OIDC endpoints and rejects HTTP or private hosts', () => {
  const ok = buildNasvenEndpoints('https://api.nasven.com/');
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.endpoints.discoveryUrl, 'https://api.nasven.com/.well-known/openid-configuration');
    assert.equal(ok.endpoints.authorizeUrl, 'https://api.nasven.com/api/v1/oauth/authorize');
    assert.equal(ok.endpoints.tokenUrl, 'https://api.nasven.com/api/v1/oauth/token');
    assert.equal(ok.endpoints.userinfoUrl, 'https://api.nasven.com/api/v1/oauth/userinfo');
    assert.equal(ok.endpoints.logoutUrl, 'https://api.nasven.com/api/v1/oauth/logout');
  }

  assert.equal(buildNasvenEndpoints('http://api.nasven.com').ok, false);
  assert.equal(buildNasvenEndpoints('https://localhost:8000').ok, false);
  assert.equal(buildNasvenEndpoints('https://127.0.0.1').ok, false);
  assert.equal(buildNasvenEndpoints('https://169.254.169.254').ok, false);
});

test('oauth: generates valid PKCE S256 pair', () => {
  const { codeVerifier, codeChallenge } = generatePkcePair();
  assert.ok(codeVerifier.length >= 43);
  const expected = crypto
    .createHash('sha256')
    .update(codeVerifier, 'ascii')
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  assert.equal(codeChallenge, expected);
});

test('oauth: enforces single-use CSRF state bound to browser nonce cookie', () => {
  const { codeVerifier } = generatePkcePair();
  const { state, nonce } = createOAuthState(codeVerifier);

  // Wrong nonce must fail and consume state
  const bad = consumeOAuthState(state, 'wrong-nonce');
  assert.equal(bad.ok, false);

  // Replaying consumed state must fail even with real nonce
  const replay = consumeOAuthState(state, nonce);
  assert.equal(replay.ok, false);

  // Fresh state succeeds once and returns the stored codeVerifier
  const fresh = createOAuthState(codeVerifier);
  const ok = consumeOAuthState(fresh.state, fresh.nonce);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.codeVerifier, codeVerifier);
  assert.equal(consumeOAuthState(fresh.state, fresh.nonce).ok, false);
});

test('oauth: manages server-side sessions and escapes callback HTML safely', () => {
  saveSession('sid_test_1', {
    accessToken: 'secret-token',
    user: { sub: 'usr_1', name: 'Test User', email: 'test@example.com', emailVerified: true },
  });
  const loaded = getSession('sid_test_1');
  assert.equal(loaded?.user.sub, 'usr_1');
  deleteSession('sid_test_1');
  assert.equal(getSession('sid_test_1'), null);

  const html = renderOAuthCallbackHtml(false, '</script><script>alert(1)</script>');
  assert.ok(!html.includes('</script><script>'));
  assert.ok(html.includes('\\u003c/script>'));
});
