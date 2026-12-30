import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearFxCacheForTests,
  fetchLiveUsdToInrSnapshot,
  parseFrankfurterUsdToInr,
} from './fx-rate';
import { deriveUsageSessionId, recordShadowUsageSession } from './usage-recorder';

test('fx-rate: parses valid USD->INR rate and rejects absurd, non-finite, or malformed values', () => {
  const valid = parseFrankfurterUsdToInr(
    { base: 'USD', rates: { INR: 86.42567 } },
    'api.frankfurter.dev',
    '2026-12-30T22:00:00.000Z'
  );
  assert.ok(valid);
  assert.equal(valid.usdToInr, 86.4257);
  assert.equal(valid.base, 'USD');
  assert.equal(valid.quote, 'INR');

  for (const bad of [5, 999, Number.NaN, Number.POSITIVE_INFINITY, '86.5']) {
    assert.equal(
      parseFrankfurterUsdToInr({ rates: { INR: bad } }, 'test', '2026-12-30T22:00:00.000Z'),
      null
    );
  }
  assert.equal(parseFrankfurterUsdToInr(null, 'test', '2026-12-30T22:00:00.000Z'), null);
});

test('fx-rate: rejects HTTP endpoints, redirects, 5xx, non-JSON, and network errors cleanly', async () => {
  clearFxCacheForTests();

  assert.equal(
    await fetchLiveUsdToInrSnapshot({
      endpoint: 'http://api.frankfurter.dev/v1/latest?base=USD&symbols=INR',
      fetchImpl: async () => new Response(JSON.stringify({ rates: { INR: 86 } }), { status: 200 }),
    }),
    null
  );
  assert.equal(
    await fetchLiveUsdToInrSnapshot({
      fetchImpl: async () => new Response('', { status: 302 }),
    }),
    null
  );
  assert.equal(
    await fetchLiveUsdToInrSnapshot({
      fetchImpl: async () => new Response('upstream error', { status: 503 }),
    }),
    null
  );
  assert.equal(
    await fetchLiveUsdToInrSnapshot({
      fetchImpl: async () => new Response('not-json', { status: 200 }),
    }),
    null
  );
  assert.equal(
    await fetchLiveUsdToInrSnapshot({
      fetchImpl: async () => {
        throw new Error('network down');
      },
    }),
    null
  );

  const okRes = await fetchLiveUsdToInrSnapshot({
    nowMs: 1_700_000_000_000,
    fetchImpl: async () =>
      new Response(JSON.stringify({ rates: { INR: 86.75 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
  });
  assert.ok(okRes);
  assert.equal(okRes.usdToInr, 86.75);
  assert.equal(okRes.source, 'api.frankfurter.dev');
});

test('usage-recorder: derives deterministic sessionId from idempotencyKey and fails open without DB', async () => {
  const idA = deriveUsageSessionId('req_idem_123');
  const idB = deriveUsageSessionId('req_idem_123');
  const idC = deriveUsageSessionId('req_idem_456');
  assert.equal(idA, idB);
  assert.notEqual(idA, idC);
  assert.match(idA, /^sess_[0-9a-f]{20}$/);

  const record = await recordShadowUsageSession({
    ownerSub: 'user_1',
    modelId: 'extract-cpu-v1',
    startedAtMs: 1_000_000,
    endedAtMs: 1_004_250,
    outcome: 'completed',
    idempotencyKey: 'req_idem_123',
    fxSnapshot: {
      base: 'USD',
      quote: 'INR',
      usdToInr: 86.5,
      source: 'test',
      fetchedAt: '2026-12-30T22:00:00.000Z',
    },
  });
  assert.ok(record);
  assert.equal(record.sessionId, idA);
  assert.equal(record.billingMode, 'shadow');
  assert.equal(record.billableMs, 4_250);
  assert.equal(record.billedAmountInr, 0);
  assert.equal(record.billedAmountUsd, 0);
});
