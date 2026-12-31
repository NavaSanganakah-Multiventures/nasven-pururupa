import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  OAUTH_SESSIONS_COLLECTION,
  OAUTH_STATES_COLLECTION,
  buildNasvenEndpoints,
  consumeOAuthState,
  consumeOAuthStateAsync,
  createFirestoreOAuthStore,
  createOAuthState,
  createOAuthStateAsync,
  deleteSession,
  deleteSessionAsync,
  deriveOAuthDocId,
  generatePkcePair,
  getSession,
  getSessionAsync,
  hashOAuthNonceAsync,
  isValidOpaqueOAuthToken,
  renderOAuthCallbackHtml,
  revokeLocalSession,
  saveSession,
  saveSessionAsync,
  type OAuthDocRef,
  type OAuthFirestoreLike,
} from './oauth';

function makeHexToken(seed: string): string {
  return crypto.createHash('sha256').update(seed, 'utf8').digest('hex');
}

function createMockFirestore() {
  const collections = new Map<string, Map<string, Record<string, unknown>>>();
  let transactionCalls = 0;
  let getCalls = 0;
  let throwOnTransaction: Error | null = null;
  let throwOnGet: Error | null = null;

  const getCollection = (name: string) => {
    let col = collections.get(name);
    if (!col) {
      col = new Map();
      collections.set(name, col);
    }
    return col;
  };

  const makeDocRef = (colName: string, docId: string): OAuthDocRef & { _col: string; _id: string } => ({
    _col: colName,
    _id: docId,
    async get() {
      getCalls += 1;
      if (throwOnGet) throw throwOnGet;
      const doc = getCollection(colName).get(docId);
      return {
        exists: doc !== undefined,
        data: () => doc,
      };
    },
    async set(data) {
      getCollection(colName).set(docId, { ...data });
    },
    async delete() {
      getCollection(colName).delete(docId);
    },
  });

  const db: OAuthFirestoreLike<OAuthDocRef & { _col: string; _id: string }> = {
    collection(name: string) {
      return {
        doc(id: string) {
          return makeDocRef(name, id);
        },
      };
    },
    async runTransaction(fn) {
      transactionCalls += 1;
      if (throwOnTransaction) throw throwOnTransaction;
      return fn({
        async get(docRef) {
          const doc = getCollection(docRef._col).get(docRef._id);
          return {
            exists: doc !== undefined,
            data: () => doc,
          };
        },
        delete(docRef) {
          getCollection(docRef._col).delete(docRef._id);
        },
      });
    },
  };

  return {
    db,
    collections,
    getCollection,
    getTransactionCalls: () => transactionCalls,
    getGetCalls: () => getCalls,
    setThrowOnTransaction: (err: Error | null) => {
      throwOnTransaction = err;
    },
    setThrowOnGet: (err: Error | null) => {
      throwOnGet = err;
    },
  };
}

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

test('oauth async: falls back to in-memory Maps when Admin Firestore is unconfigured', async () => {
  const { codeVerifier } = generatePkcePair();
  const { state, nonce } = await createOAuthStateAsync(codeVerifier);

  const bad = await consumeOAuthStateAsync(state, 'wrong-nonce');
  assert.equal(bad.ok, false);
  assert.equal((await consumeOAuthStateAsync(state, nonce)).ok, false);

  const fresh = await createOAuthStateAsync(codeVerifier);
  const ok = await consumeOAuthStateAsync(fresh.state, fresh.nonce);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.codeVerifier, codeVerifier);
  assert.equal((await consumeOAuthStateAsync(fresh.state, fresh.nonce)).ok, false);

  const sid = 'sid_async_fallback_1';
  await saveSessionAsync(sid, {
    accessToken: 'synthetic-access-token',
    user: { sub: 'usr_async', name: 'Async User', email: 'async@example.com', emailVerified: true },
  });
  const loaded = await getSessionAsync(sid);
  assert.equal(loaded?.user.sub, 'usr_async');

  const removed = await deleteSessionAsync(sid);
  assert.equal(removed?.user.sub, 'usr_async');
  assert.equal(await getSessionAsync(sid), null);
});

test('oauth async: rejects invalid or oversized tokens before scrypt or Firestore lookup', async () => {
  const validToken = makeHexToken('valid-hex-token');
  assert.equal(isValidOpaqueOAuthToken(validToken), true);
  assert.equal(isValidOpaqueOAuthToken(validToken.toUpperCase()), false);
  assert.equal(isValidOpaqueOAuthToken('short'), false);
  assert.equal(isValidOpaqueOAuthToken('a'.repeat(1024)), false);

  const mock = createMockFirestore();
  const store = createFirestoreOAuthStore(mock.db);

  assert.equal(await getSessionAsync('invalid-cookie', store), null);
  assert.equal(await getSessionAsync('f'.repeat(2048), store), null);
  assert.equal(await deleteSessionAsync('invalid-cookie', store), null);
  assert.equal((await consumeOAuthStateAsync('invalid-state', validToken, store)).ok, false);
  assert.equal(mock.getGetCalls(), 0);
  assert.equal(mock.getTransactionCalls(), 0);

  await assert.rejects(() =>
    saveSessionAsync(
      'invalid-session-id',
      {
        accessToken: 'synthetic-access-token',
        user: { sub: 'usr_bad', name: 'Bad', email: 'bad@example.com', emailVerified: true },
      },
      store
    )
  );
});

test('oauth async: Firestore store hashes doc IDs, consumes state atomically, and checks expiration', async () => {
  const mock = createMockFirestore();
  const store = createFirestoreOAuthStore(mock.db);
  const { codeVerifier } = generatePkcePair();

  const created = await createOAuthStateAsync(codeVerifier, store);
  const statesCol = mock.getCollection(OAUTH_STATES_COLLECTION);
  const expectedStateDocId = await deriveOAuthDocId(created.state);
  assert.equal(statesCol.has(created.state), false, 'raw state must never be stored as doc ID');
  assert.equal(statesCol.has(expectedStateDocId), true, 'scrypt hash of state must be doc ID');

  const consumed = await consumeOAuthStateAsync(created.state, created.nonce, store);
  assert.equal(consumed.ok, true);
  if (consumed.ok) assert.equal(consumed.codeVerifier, codeVerifier);
  assert.equal(mock.getTransactionCalls(), 1);
  assert.equal(statesCol.size, 0, 'consumed state doc must be deleted atomically');

  const replay = await consumeOAuthStateAsync(created.state, created.nonce, store);
  assert.equal(replay.ok, false);

  // Expired state stored with epoch ms must be deleted and fail
  const expiredState = makeHexToken('expired_raw_state_token');
  const expiredNonce = makeHexToken('nonce-expired');
  const expiredStateDocId = await deriveOAuthDocId(expiredState);
  statesCol.set(expiredStateDocId, {
    nonceHash: await hashOAuthNonceAsync(expiredNonce),
    codeVerifier,
    expiresAt: Date.now() - 5_000,
  });
  const expiredResult = await consumeOAuthStateAsync(expiredState, expiredNonce, store);
  assert.equal(expiredResult.ok, false);
  assert.equal(statesCol.has(expiredStateDocId), false);

  // Session saved without idToken omits undefined field and uses scrypt doc ID
  const sid = makeHexToken('raw_session_token_abc123');
  const expectedSessionDocId = await deriveOAuthDocId(sid);
  await saveSessionAsync(
    sid,
    {
      accessToken: 'synthetic-access-token',
      user: { sub: 'usr_fs', name: 'FS User', email: 'fs@example.com', emailVerified: true },
    },
    store
  );
  const sessionsCol = mock.getCollection(OAUTH_SESSIONS_COLLECTION);
  assert.equal(sessionsCol.has(sid), false, 'raw sessionId must never be stored as doc ID');
  const savedDoc = sessionsCol.get(expectedSessionDocId);
  assert.ok(savedDoc);
  assert.equal('idToken' in savedDoc, false, 'undefined idToken must not be written to Firestore');

  const activeSession = await getSessionAsync(sid, store);
  assert.equal(activeSession?.user.sub, 'usr_fs');

  // Expired session with plain epoch ms is deleted on read
  const expiredSid = makeHexToken('expired_raw_session_token');
  const expiredSidDocId = await deriveOAuthDocId(expiredSid);
  sessionsCol.set(expiredSidDocId, {
    accessToken: 'expired-token',
    user: { sub: 'usr_exp', name: 'Exp', email: 'exp@example.com', emailVerified: false },
    expiresAt: Date.now() - 10_000,
  });
  assert.equal(await getSessionAsync(expiredSid, store), null);
  assert.equal(sessionsCol.has(expiredSidDocId), false);

  // Explicit delete removes active session
  const deleted = await deleteSessionAsync(sid, store);
  assert.equal(deleted?.user.sub, 'usr_fs');
  assert.equal(sessionsCol.has(expectedSessionDocId), false);
});

test('oauth async: Firestore errors fail closed and redact secrets in logs', async () => {
  const mock = createMockFirestore();
  const store = createFirestoreOAuthStore(mock.db);
  const originalError = console.error;
  const logged: string[] = [];
  console.error = (...args: unknown[]) => {
    logged.push(args.map((a) => String(a)).join(' '));
  };

  try {
    mock.setThrowOnTransaction(new Error('Upstream error Bearer verySecretTokenValue12345'));
    const stateRes = await consumeOAuthStateAsync(
      makeHexToken('err-state'),
      makeHexToken('err-nonce'),
      store
    );
    assert.equal(stateRes.ok, false);

    mock.setThrowOnGet(new Error('Read failed with AIzaSyFakeKeyForTesting1234567890'));
    const sessionRes = await getSessionAsync(makeHexToken('err-session'), store);
    assert.equal(sessionRes, null);

    const joined = logged.join('\n');
    assert.equal(joined.includes('verySecretTokenValue12345'), false);
    assert.equal(joined.includes('AIzaSyFakeKeyForTesting1234567890'), false);
    assert.equal(joined.includes('[REDACTED]'), true);
  } finally {
    console.error = originalError;
  }
});

test('logout: revocation failure does not look like a successful idempotent logout', async () => {
  const mock = createMockFirestore();
  const store = createFirestoreOAuthStore(mock.db);
  const sid = makeHexToken('logout-revocation-regression');
  await saveSessionAsync(sid, {
    accessToken: 'synthetic-access-token',
    user: { sub: 'usr_logout', name: 'Logout', email: '', emailVerified: true },
  }, store);

  const originalError = console.error;
  console.error = () => {};
  try {
    mock.setThrowOnTransaction(new Error('synthetic transient storage failure'));
    assert.equal(await deleteSessionAsync(sid, store), null, 'legacy deletion keeps its null contract');
    assert.deepEqual(await revokeLocalSession(sid, store), { ok: false });
    assert.equal((await getSessionAsync(sid, store))?.user.sub, 'usr_logout');
  } finally {
    console.error = originalError;
    mock.setThrowOnTransaction(null);
  }

  const retry = await revokeLocalSession(sid, store);
  assert.equal(retry.ok, true);
  if (retry.ok) assert.equal(retry.removed?.user.sub, 'usr_logout');
  assert.equal(await getSessionAsync(sid, store), null);
  assert.deepEqual(await revokeLocalSession(sid, store), { ok: true, removed: null });
  assert.deepEqual(await revokeLocalSession(undefined, store), { ok: true, removed: null });
});

test('logout: unexpected store errors propagate rather than report a known transaction failure', async () => {
  const store = createFirestoreOAuthStore(createMockFirestore().db);
  await assert.rejects(
    revokeLocalSession(makeHexToken('unexpected-logout'), {
      ...store,
      async revokeSession() { throw new Error('synthetic unexpected error'); },
    }),
    /synthetic unexpected error/
  );
});
