import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedSessionAsync } from '@/lib/auth-guard';
import {
  COUPONS_ENABLED_DEFAULT,
  OFFERS_ENABLED_DEFAULT,
  STARTER_BONUS_MINUTES,
  STARTER_BONUS_MS,
} from '@/lib/wallet-offers';

/**
 * Versioned API v1: Active limited-time offers and coupon status.
 * Disabled by default until manually turned on by the Director (see docs/MANUAL_OFFER_ACTIVATION.md).
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedSessionAsync(req);
  if (!auth.ok) return auth.response;

  const offersEnabled = process.env.PURURUPA_ENABLE_OFFERS === 'true' ? true : OFFERS_ENABLED_DEFAULT;
  const couponsEnabled =
    process.env.PURURUPA_ENABLE_COUPONS === 'true' ? true : COUPONS_ENABLED_DEFAULT;

  return NextResponse.json({
    apiVersion: 'v1',
    offersEnabled,
    couponsEnabled,
    starterOfferEnabled: false,
    starterBlueprint: {
      payableInrPaise: 100,
      bonusMinutes: STARTER_BONUS_MINUTES,
      bonusComputeMs: STARTER_BONUS_MS,
      oncePerVerifiedAccount: true,
    },
    offers: [],
    noteHi:
      '₹1 स्टार्टर ऑफर और कूपन कोड अभी बंद हैं। इन्हें केवल डायरेक्टर द्वारा मैन्युअल रूप से चालू किया जाएगा।',
    noteEn:
      'The ₹1 starter offer and coupon codes are currently disabled and will be activated manually by the Director.',
  });
}
