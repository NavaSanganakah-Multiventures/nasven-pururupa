import { DEFAULT_MIN_BILLABLE_MS } from './compute-billing';

/** Exact millisecond wallet accounting constants. */
export const STARTER_BONUS_MINUTES = 15;
export const STARTER_BONUS_MS = STARTER_BONUS_MINUTES * 60 * 1_000; // 900,000 ms

/**
 * Safety lock: limited-time ₹1 starter offer and coupon codes are ALWAYS OFF by default.
 * They must be enabled manually by the Director after Razorpay live keys are configured.
 * See `docs/MANUAL_OFFER_ACTIVATION.md`.
 */
export const OFFERS_ENABLED_DEFAULT = false;
export const COUPONS_ENABLED_DEFAULT = false;

export interface BillingOffer {
  id: string;
  slug: string;
  titleHi: string;
  titleEn: string;
  /** Payable amount in INR paise (e.g., 100 = ₹1.00). */
  payableInrPaise: number;
  /** Compute wallet credit granted on verified payment (exact ms). */
  bonusComputeMs: number;
  /** Optional validity window (ISO-8601 UTC timestamps). */
  startsAt: string | null;
  endsAt: string | null;
  /** Hard cap on total redemptions across all users. */
  maxRedemptions: number;
  redeemedCount: number;
  oncePerVerifiedAccount: boolean;
  /** Strictly false by default until manually activated by the Director. */
  enabled: boolean;
}

export interface CouponCode {
  code: string;
  descriptionHi: string;
  descriptionEn: string;
  discountPercent?: number;
  fixedDiscountInrPaise?: number;
  bonusComputeMs?: number;
  startsAt: string | null;
  endsAt: string | null;
  maxRedemptions: number;
  redeemedCount: number;
  oncePerVerifiedAccount: boolean;
  /** Strictly false by default until manually activated by the Director. */
  enabled: boolean;
}

export interface EligibilityContext {
  nowMs: number;
  accountVerified: boolean;
  alreadyRedeemedByAccount: boolean;
  featureEnabled: boolean;
}

export interface EligibilityResult {
  eligible: boolean;
  reasonCode:
    | 'OK'
    | 'FEATURE_DISABLED'
    | 'OFFER_DISABLED'
    | 'NOT_STARTED'
    | 'EXPIRED'
    | 'CAP_REACHED'
    | 'ACCOUNT_UNVERIFIED'
    | 'ALREADY_REDEEMED';
}

/**
 * Default locked blueprint for the limited-time ₹1 starter pack (15 bonus compute minutes).
 * Not served as active until manually enabled in Firestore (`billing_offers`) + env flag.
 */
export const STARTER_OFFER_BLUEPRINT: Readonly<BillingOffer> = {
  id: 'starter-1inr-15min-v1',
  slug: 'starter-1-rupee-15-min',
  titleHi: 'सीमित समय स्टार्टर पैक — ₹1 में 15 बोनस कंप्यूट मिनट',
  titleEn: 'Limited-Time Starter Pack — ₹1 for 15 Bonus Compute Minutes',
  payableInrPaise: 100, // ₹1.00
  bonusComputeMs: STARTER_BONUS_MS, // 900,000 ms
  startsAt: null,
  endsAt: null,
  maxRedemptions: 500,
  redeemedCount: 0,
  oncePerVerifiedAccount: true,
  enabled: false,
};

function checkWindowAndCap(
  entity: {
    enabled: boolean;
    startsAt: string | null;
    endsAt: string | null;
    maxRedemptions: number;
    redeemedCount: number;
    oncePerVerifiedAccount: boolean;
  },
  ctx: EligibilityContext
): EligibilityResult {
  if (!ctx.featureEnabled) return { eligible: false, reasonCode: 'FEATURE_DISABLED' };
  if (!entity.enabled) return { eligible: false, reasonCode: 'OFFER_DISABLED' };
  if (entity.oncePerVerifiedAccount && !ctx.accountVerified) {
    return { eligible: false, reasonCode: 'ACCOUNT_UNVERIFIED' };
  }
  if (entity.oncePerVerifiedAccount && ctx.alreadyRedeemedByAccount) {
    return { eligible: false, reasonCode: 'ALREADY_REDEEMED' };
  }
  if (entity.startsAt) {
    const startMs = Date.parse(entity.startsAt);
    if (!Number.isFinite(startMs) || ctx.nowMs < startMs) {
      return { eligible: false, reasonCode: 'NOT_STARTED' };
    }
  }
  if (entity.endsAt) {
    const endMs = Date.parse(entity.endsAt);
    if (!Number.isFinite(endMs) || ctx.nowMs > endMs) {
      return { eligible: false, reasonCode: 'EXPIRED' };
    }
  }
  if (entity.redeemedCount >= entity.maxRedemptions) {
    return { eligible: false, reasonCode: 'CAP_REACHED' };
  }
  return { eligible: true, reasonCode: 'OK' };
}

export function evaluateOfferEligibility(
  offer: BillingOffer,
  ctx: EligibilityContext
): EligibilityResult {
  return checkWindowAndCap(offer, ctx);
}

export function evaluateCouponEligibility(
  coupon: CouponCode,
  ctx: EligibilityContext
): EligibilityResult {
  return checkWindowAndCap(coupon, ctx);
}

export function normalizeCouponCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
}

export function applyWalletCreditMs(currentBalanceMs: number, creditMs: number): number {
  if (!Number.isFinite(currentBalanceMs) || currentBalanceMs < 0) {
    throw new Error('INVALID_CURRENT_BALANCE');
  }
  if (!Number.isInteger(creditMs) || creditMs <= 0) {
    throw new Error('INVALID_CREDIT_MS');
  }
  return Math.floor(currentBalanceMs) + creditMs;
}

export function applyWalletDebitMs(
  currentBalanceMs: number,
  activeDurationMs: number,
  minBillableMs: number = DEFAULT_MIN_BILLABLE_MS
): { nextBalanceMs: number; debitedMs: number } {
  if (!Number.isFinite(currentBalanceMs) || currentBalanceMs < 0) {
    throw new Error('INVALID_CURRENT_BALANCE');
  }
  if (!Number.isFinite(activeDurationMs) || activeDurationMs <= 0) {
    return { nextBalanceMs: Math.floor(currentBalanceMs), debitedMs: 0 };
  }
  const billable = Math.max(Math.floor(minBillableMs), Math.floor(activeDurationMs));
  const safeBalance = Math.floor(currentBalanceMs);
  if (safeBalance < billable) {
    throw new Error('INSUFFICIENT_WALLET_BALANCE');
  }
  return {
    nextBalanceMs: safeBalance - billable,
    debitedMs: billable,
  };
}
