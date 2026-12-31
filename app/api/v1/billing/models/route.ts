import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedSessionAsync } from '@/lib/auth-guard';
import {
  AI_MODEL_RATE_CARD,
  DEFAULT_MIN_BILLABLE_MS,
  convertHourlyUsdToInr,
} from '@/lib/compute-billing';
import { fetchLiveUsdToInrSnapshot } from '@/lib/fx-rate';

/**
 * Versioned API v1: Returns model-wise time-based rate card with live FX snapshot.
 * Legacy `/api/billing/models` remains active for zero-downtime compatibility.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedSessionAsync(req);
  if (!auth.ok) return auth.response;

  const fxSnapshot = await fetchLiveUsdToInrSnapshot();
  const models = AI_MODEL_RATE_CARD.map((model) => ({
    ...model,
    liveHourlyRateInr: convertHourlyUsdToInr(model.hourlyRateUsd, fxSnapshot),
  }));

  return NextResponse.json({
    apiVersion: 'v1',
    billingMode: 'shadow',
    billingUnit: 'compute_ms',
    minBillableMs: DEFAULT_MIN_BILLABLE_MS,
    rounding: 'exact_ms_after_min',
    currencies: ['USD', 'INR'],
    fxMode: 'live_snapshot_per_session',
    fxSnapshot,
    models,
  });
}
