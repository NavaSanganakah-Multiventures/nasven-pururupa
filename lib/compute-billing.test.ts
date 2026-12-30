import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_MODEL_RATE_CARD,
  DEFAULT_MIN_BILLABLE_MS,
  calculateBillableMs,
  calculateTimeBasedChargeFromMs,
  convertHourlyUsdToInr,
  getModelRateCardEntry,
  settleUsageSessionRecord,
  type LiveFxSnapshot,
} from './compute-billing';

const SAMPLE_FX: LiveFxSnapshot = {
  base: 'USD',
  quote: 'INR',
  usdToInr: 86.5,
  source: 'test-live-fx',
  fetchedAt: '2026-12-30T22:00:00.000Z',
};

test('compute-billing: paid GPU models stay disabled and use 3s (3,000 ms) minimum', () => {
  for (const model of AI_MODEL_RATE_CARD) {
    assert.equal(model.minBillableMs, DEFAULT_MIN_BILLABLE_MS);
    if (model.upstreamType === 'cloud_run_gpu') {
      assert.equal(model.enabled, false, `${model.modelId} must remain disabled`);
    }
  }
});

test('compute-billing: enforces 3,000 ms minimum then exact millisecond precision with concurrency', () => {
  assert.equal(calculateBillableMs(0, 3_000, 300_000), 0);
  assert.equal(calculateBillableMs(-500, 3_000, 300_000), 0);
  assert.equal(calculateBillableMs(1_200, 3_000, 300_000), 3_000);
  assert.equal(calculateBillableMs(3_000, 3_000, 300_000), 3_000);
  assert.equal(calculateBillableMs(3_457, 3_000, 300_000), 3_457);
  assert.equal(calculateBillableMs(999_000, 3_000, 300_000), 300_000);
  assert.equal(calculateBillableMs(4_250, 3_000, 300_000, 3), 12_750);
});

test('compute-billing: charges zero in shadow mode and exact ms proportion in live mode', () => {
  assert.equal(calculateTimeBasedChargeFromMs(3_600_000, 120, 'shadow'), 0);
  assert.equal(calculateTimeBasedChargeFromMs(3_600_000, 120, 'live'), 120);
  assert.equal(calculateTimeBasedChargeFromMs(1_800_000, 120, 'live'), 60);
  assert.equal(calculateTimeBasedChargeFromMs(3_600, 120, 'live'), 0.12);
  assert.equal(calculateTimeBasedChargeFromMs(0, 120, 'live'), 0);
});

test('compute-billing: converts hourly USD rate using live FX snapshot safely', () => {
  assert.equal(convertHourlyUsdToInr(1.4, SAMPLE_FX), 121.1);
  assert.equal(convertHourlyUsdToInr(1.4, null), null);
  assert.equal(convertHourlyUsdToInr(1.4, { ...SAMPLE_FX, usdToInr: 0 }), null);
});

test('compute-billing: failed or cancelled jobs refund with zero billable ms', () => {
  const model = getModelRateCardEntry('voice-clone-l4-v1');
  assert.ok(model);

  const failed = settleUsageSessionRecord({
    sessionId: 'sess_fail',
    jobId: 'job_fail',
    model,
    startedAtMs: 1_000_000,
    endedAtMs: 1_045_123,
    outcome: 'failed',
    idempotencyKey: 'idem_1',
    fxSnapshot: SAMPLE_FX,
    billingMode: 'live',
  });

  assert.equal(failed.status, 'refunded');
  assert.equal(failed.billableMs, 0);
  assert.equal(failed.billedAmountInr, 0);
  assert.equal(failed.billedAmountUsd, 0);
  assert.equal(failed.activeDurationMs, 45_123);
  assert.equal(failed.fxSnapshot?.usdToInr, 86.5);
});

test('compute-billing: completed job locks live FX snapshot and bills exact milliseconds', () => {
  const model = getModelRateCardEntry('voice-clone-l4-v1');
  assert.ok(model);

  const settledLive = settleUsageSessionRecord({
    sessionId: 'sess_ok',
    jobId: 'job_ok',
    model,
    startedAtMs: 1_000_000,
    endedAtMs: 1_003_600, // exact 3,600 ms = 1/1000 of an hour
    outcome: 'completed',
    idempotencyKey: 'idem_2',
    fxSnapshot: SAMPLE_FX,
    billingMode: 'live',
  });

  assert.equal(settledLive.status, 'settled');
  assert.equal(settledLive.billableMs, 3_600);
  assert.equal(settledLive.rateSnapshotHourlyUsd, 1.4);
  assert.equal(settledLive.rateSnapshotHourlyInr, 121.1);
  assert.equal(settledLive.billedAmountUsd, 0.0014);
  assert.equal(settledLive.billedAmountInr, 0.1211);

  const settledShadow = settleUsageSessionRecord({
    sessionId: 'sess_shadow',
    jobId: 'job_shadow',
    model,
    startedAtMs: 1_000_000,
    endedAtMs: 1_003_600,
    outcome: 'completed',
    idempotencyKey: 'idem_3',
    fxSnapshot: SAMPLE_FX,
  });

  assert.equal(settledShadow.billingMode, 'shadow');
  assert.equal(settledShadow.billableMs, 3_600);
  assert.equal(settledShadow.billedAmountInr, 0);
  assert.equal(settledShadow.billedAmountUsd, 0);
});
