import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_MODEL_RATE_CARD,
  calculateBillableSeconds,
  calculateTimeBasedCharge,
  getModelRateCardEntry,
  settleUsageSessionRecord,
} from './compute-billing';

test('compute-billing: paid GPU models stay disabled by default', () => {
  for (const model of AI_MODEL_RATE_CARD) {
    if (model.upstreamType === 'cloud_run_gpu') {
      assert.equal(model.enabled, false, `${model.modelId} must remain disabled`);
    }
  }
});

test('compute-billing: rounds up active duration and clamps to min/max per concurrency', () => {
  assert.equal(calculateBillableSeconds(0, 30, 600), 0);
  assert.equal(calculateBillableSeconds(-500, 30, 600), 0);
  assert.equal(calculateBillableSeconds(1200, 5, 300), 5);
  assert.equal(calculateBillableSeconds(12_001, 5, 300), 13);
  assert.equal(calculateBillableSeconds(999_000, 5, 300), 300);
  assert.equal(calculateBillableSeconds(60_000, 5, 300, 3), 180);
});

test('compute-billing: charges zero in shadow mode and exact hourly proportion in live mode', () => {
  assert.equal(calculateTimeBasedCharge(3600, 120, 'shadow'), 0);
  assert.equal(calculateTimeBasedCharge(3600, 120, 'live'), 120);
  assert.equal(calculateTimeBasedCharge(1800, 120, 'live'), 60);
  assert.equal(calculateTimeBasedCharge(60, 120, 'live'), 2);
  assert.equal(calculateTimeBasedCharge(0, 120, 'live'), 0);
});

test('compute-billing: failed or cancelled jobs refund with zero billable seconds', () => {
  const model = getModelRateCardEntry('voice-clone-l4-v1');
  assert.ok(model);

  const failed = settleUsageSessionRecord({
    sessionId: 'sess_fail',
    jobId: 'job_fail',
    model,
    startedAtMs: 1_000_000,
    endedAtMs: 1_045_000,
    outcome: 'failed',
    idempotencyKey: 'idem_1',
    billingMode: 'live',
  });

  assert.equal(failed.status, 'refunded');
  assert.equal(failed.billableSeconds, 0);
  assert.equal(failed.billedAmountInr, 0);
  assert.equal(failed.billedAmountUsd, 0);
  assert.equal(failed.activeDurationMs, 45_000);
});

test('compute-billing: completed job locks rate snapshot and bills active duration', () => {
  const model = getModelRateCardEntry('voice-clone-l4-v1');
  assert.ok(model);

  const settledLive = settleUsageSessionRecord({
    sessionId: 'sess_ok',
    jobId: 'job_ok',
    model,
    startedAtMs: 1_000_000,
    endedAtMs: 1_120_000,
    outcome: 'completed',
    idempotencyKey: 'idem_2',
    billingMode: 'live',
  });

  assert.equal(settledLive.status, 'settled');
  assert.equal(settledLive.billableSeconds, 120);
  assert.equal(settledLive.rateSnapshotHourlyInr, 120);
  assert.equal(settledLive.billedAmountInr, 4);

  const settledShadow = settleUsageSessionRecord({
    sessionId: 'sess_shadow',
    jobId: 'job_shadow',
    model,
    startedAtMs: 1_000_000,
    endedAtMs: 1_120_000,
    outcome: 'completed',
    idempotencyKey: 'idem_3',
  });

  assert.equal(settledShadow.billingMode, 'shadow');
  assert.equal(settledShadow.billableSeconds, 120);
  assert.equal(settledShadow.billedAmountInr, 0);
  assert.equal(settledShadow.billedAmountUsd, 0);
});
