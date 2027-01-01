import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluatePaidAccess,
  fetchRemotePururupaEntitlement,
  normalizeNasvenSystemApiUrl,
  parsePaidBetaAllowlist,
  resolvePaidAccessMode,
} from './paid-access';

test('paid allowlist: trims, drops empties and dedupes via set semantics', () => {
  const allowlist = parsePaidBetaAllowlist(' sub_a , sub_b,,sub_a , ');
  assert.equal(allowlist.size, 2);
  assert.ok(allowlist.has('sub_a'));
  assert.ok(allowlist.has('sub_b'));
  assert.equal(parsePaidBetaAllowlist(undefined).size, 0);
  assert.equal(parsePaidBetaAllowlist('').size, 0);
});

test('paid mode: explicit value wins; unset enforces only when ops configured', () => {
  assert.equal(resolvePaidAccessMode('enforce', { allowlistSize: 0, hasRemoteApi: false }), 'enforce');
  assert.equal(resolvePaidAccessMode('shadow', { allowlistSize: 3, hasRemoteApi: true }), 'shadow');
  assert.equal(resolvePaidAccessMode('ENFORCE ', { allowlistSize: 0, hasRemoteApi: false }), 'enforce');
  assert.equal(resolvePaidAccessMode(undefined, { allowlistSize: 1, hasRemoteApi: false }), 'enforce');
  assert.equal(resolvePaidAccessMode(undefined, { allowlistSize: 0, hasRemoteApi: true }), 'enforce');
  assert.equal(resolvePaidAccessMode(undefined, { allowlistSize: 0, hasRemoteApi: false }), 'shadow');
  assert.equal(resolvePaidAccessMode('unknown-value', { allowlistSize: 0, hasRemoteApi: false }), 'shadow');
});

test('paid evaluation: shadow allows everyone; enforce fails closed', () => {
  assert.deepEqual(
    evaluatePaidAccess({ mode: 'shadow', allowlisted: false, remoteEntitled: null }),
    { allowed: true, mode: 'shadow', reason: 'SHADOW_MODE' }
  );
  assert.deepEqual(
    evaluatePaidAccess({ mode: 'enforce', allowlisted: true, remoteEntitled: null }),
    { allowed: true, mode: 'enforce', reason: 'ALLOWLISTED' }
  );
  assert.deepEqual(
    evaluatePaidAccess({ mode: 'enforce', allowlisted: false, remoteEntitled: true }),
    { allowed: true, mode: 'enforce', reason: 'REMOTE_ENTITLED' }
  );
  assert.deepEqual(
    evaluatePaidAccess({ mode: 'enforce', allowlisted: false, remoteEntitled: false }),
    { allowed: false, mode: 'enforce', reason: 'NOT_ENTITLED' }
  );
  assert.deepEqual(
    evaluatePaidAccess({ mode: 'enforce', allowlisted: false, remoteEntitled: null }),
    { allowed: false, mode: 'enforce', reason: 'ENTITLEMENT_UNAVAILABLE' }
  );
});

test('nasven system url: https required (localhost http allowed), no credentials, no trailing slash', () => {
  assert.equal(normalizeNasvenSystemApiUrl('https://api.nasven.com/'), 'https://api.nasven.com');
  assert.equal(normalizeNasvenSystemApiUrl('http://api.nasven.com'), null);
  assert.equal(normalizeNasvenSystemApiUrl('http://localhost:8787/'), 'http://localhost:8787');
  assert.equal(normalizeNasvenSystemApiUrl('https://user:pass@api.nasven.com'), null);
  assert.equal(normalizeNasvenSystemApiUrl('not-a-url'), null);
  assert.equal(normalizeNasvenSystemApiUrl(''), null);
});

function fakeFetch(payload: unknown, ok = true): typeof fetch {
  return (async () =>
    ({
      ok,
      json: async () => payload,
    }) as Response) as typeof fetch;
}

test('remote entitlement: pururupa_studio feature confirms paid access', async () => {
  const entitled = await fetchRemotePururupaEntitlement({
    apiUrl: 'https://api.nasven.com',
    accessToken: 'token-123',
    fetcher: fakeFetch({ success: true, data: { effectiveFeatures: ['lms', 'pururupa_studio'] } }),
  });
  assert.equal(entitled, true);

  const topLevel = await fetchRemotePururupaEntitlement({
    apiUrl: 'https://api.nasven.com',
    accessToken: 'token-123',
    fetcher: fakeFetch({ effectiveFeatures: ['pururupa_studio'] }),
  });
  assert.equal(topLevel, true);
});

test('remote entitlement: missing feature is a definitive refusal, errors are unavailable', async () => {
  const notEntitled = await fetchRemotePururupaEntitlement({
    apiUrl: 'https://api.nasven.com',
    accessToken: 'token-123',
    fetcher: fakeFetch({ success: true, data: { effectiveFeatures: ['lms'] } }),
  });
  assert.equal(notEntitled, false);

  const httpError = await fetchRemotePururupaEntitlement({
    apiUrl: 'https://api.nasven.com',
    accessToken: 'token-123',
    fetcher: fakeFetch({}, false),
  });
  assert.equal(httpError, null);

  const throwing = await fetchRemotePururupaEntitlement({
    apiUrl: 'https://api.nasven.com',
    accessToken: 'token-123',
    fetcher: (async () => {
      throw new Error('network down');
    }) as typeof fetch,
  });
  assert.equal(throwing, null);

  assert.equal(
    await fetchRemotePururupaEntitlement({ apiUrl: null, accessToken: 'token-123', fetcher: fakeFetch({}) }),
    null
  );
  assert.equal(
    await fetchRemotePururupaEntitlement({
      apiUrl: 'https://api.nasven.com',
      accessToken: '',
      fetcher: fakeFetch({}),
    }),
    null
  );

  const unknownShape = await fetchRemotePururupaEntitlement({
    apiUrl: 'https://api.nasven.com',
    accessToken: 'token-123',
    fetcher: fakeFetch({ success: true, data: { quotas: {} } }),
  });
  assert.equal(unknownShape, null);
});
