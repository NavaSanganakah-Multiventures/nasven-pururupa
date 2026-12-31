import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedSessionAsync } from '@/lib/auth-guard';
import { DEFAULT_MIN_BILLABLE_MS } from '@/lib/compute-billing';

/**
 * Versioned API v1: Compute wallet summary (exact millisecond unit).
 * Currently runs in shadow mode (₹0 / $0 charged) until Razorpay live keys & Director approval.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedSessionAsync(req);
  if (!auth.ok) return auth.response;

  return NextResponse.json({
    apiVersion: 'v1',
    walletUnit: 'ms',
    minBillableMs: DEFAULT_MIN_BILLABLE_MS,
    balanceMs: 0,
    bonusMinutesRemaining: 0,
    billingMode: 'shadow',
    livePaymentsEnabled: false,
    noteHi:
      'वॉलेट अभी Shadow मोड (₹0 / $0) में है। Razorpay लाइव कुंजियाँ व डायरेक्टर अनुमोदन के बाद वास्तविक क्रेडिट जुड़ेंगे।',
    noteEn:
      'Wallet is currently in shadow mode ($0 / ₹0). Real credits activate only after Razorpay live keys and Director approval.',
  });
}
