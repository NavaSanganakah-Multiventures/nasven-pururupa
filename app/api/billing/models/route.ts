import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedSessionAsync } from '@/lib/auth-guard';
import { AI_MODEL_RATE_CARD } from '@/lib/compute-billing';

/**
 * Returns the model-wise time-based (compute-hour / per-second) rate card for
 * authenticated users. Paid / GPU models remain disabled until Director approval.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedSessionAsync(req);
  if (!auth.ok) return auth.response;

  return NextResponse.json({
    billingMode: 'shadow',
    billingUnit: 'compute_second',
    rounding: 'ceil_second',
    noteHi:
      'वर्तमान में Shadow Metering सक्रिय है (₹0 / $0 शुल्क)। केवल सक्रिय निष्पादन सेकंड मापे जाएँगे; कतार या विफल जॉब का कोई शुल्क नहीं लगेगा।',
    noteEn:
      'Shadow metering is currently active (₹0 / $0 charged). Only active execution seconds are metered; queue wait and failed jobs are free.',
    models: AI_MODEL_RATE_CARD,
  });
}
