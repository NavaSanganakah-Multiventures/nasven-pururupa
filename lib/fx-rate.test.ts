import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearFxCacheForTests,
  fetchLiveUsdToInrSnapshot,
  parseFrankfurterUsdToInr,
} from './fx-rate';

test('fx-rate: parses valid USD->INR rate and rejects absurd or malformed values', () => {
  const valid = parseFrankfurterUsdToInr(
    { base: 'USD', rates: { INR: 86.42567 } },
    'api.frankfurter.dev',
    '2026-12-30T22:00:00.000Z'
  );
  assert.ok(valid);
  assert.equal(valid.usdToInr, 86.4257);
  assert.equal(valid.base, 'USD');
  assert.equal(valid.quote, 'INR');

  assert.equal(
    parseFrankfurterUsdToInr({ rates: { INR: 5 } }, 'test', '2026-12-30T22:00:00.000Z'),
    null
  );
  assert.equal(
    parseFrankfurterUsdToInr({ rates: { INR: 999 } }, 'test', '2026-12-30T22:00:00.000Z'),
    null
  );
  assert.equal(parseFrankfurterUsdToInr(null, 'test', '2026-12-30T22:00:00.000Z'), null);
});

test('fx-rate: rejects HTTP endpoints, redirects, and network errors cleanly', async () => {
  clearFxCacheForTests();

  const httpRes = await fetchLiveUsdToInrSnapshot({
    endpoint: 'http://api.frankfurter.dev/v1/latest?base=USD&symbols=INR',
    fetchImpl: async () => new Response(JSON.stringify({ rates: { INR: 86 } }), { status: 200 }),
  });
  assert.equal(httpRes, null);

  const redirectRes = await fetchLiveUsdToInrSnapshot({
    fetchImpl: async () => new Response('', { status: 302 }),
  });
  assert.equal(redirectRes, null);

  const errorRes = await fetchLiveUsdToInrSnapshot({
    fetchImpl: async () => {
      throw new Error('network down');
    },
  });
  assert.equal(errorRes, null);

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
