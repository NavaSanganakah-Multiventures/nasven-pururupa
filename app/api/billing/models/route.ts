import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedSessionAsync } from '@/lib/auth-guard';
import {
  AI_MODEL_RATE_CARD,
  DEFAULT_MIN_BILLABLE_MS,
  convertHourlyUsdToInr,
} from '@/lib/compute-billing';
import { fetchLiveUsdToInrSnapshot } from '@/lib/fx-rate';

/**
 * Returns the model-wise time-based (compute-hour / exact millisecond with 3s minimum)
 * rate card in dual currency (USD base + live USD->INR exchange rate when available).
 * Paid / GPU models remain disabled until Director approval.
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
    billingMode: 'shadow',
    billingUnit: 'compute_ms',
    minBillableMs: DEFAULT_MIN_BILLABLE_MS,
    rounding: 'exact_ms_after_min',
    currencies: ['USD', 'INR'],
    fxMode: 'live_snapshot_per_session',
    fxSnapshot,
    noteHi:
      'वर्तमान में Shadow Metering सक्रिय है (₹0 / $0 शुल्क)। प्रत्येक पूर्ण जॉब पर न्यूनतम 3 सेकंड (3,000 ms) और उसके बाद सटीक मिलीसेकंड (ms) गणना होती है; लाइव USD→INR एक्सचेंज रेट स्नैपशॉट उपलब्ध होने पर हर सत्र में लॉक होता है।',
    noteEn:
      'Shadow metering is active (₹0 / $0 charged). Completed jobs use a 3-second (3,000 ms) minimum followed by exact millisecond metering, with live USD→INR FX snapshots locked per session when available.',
    models,
  });
}
