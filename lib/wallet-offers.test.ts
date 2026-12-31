import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COUPONS_ENABLED_DEFAULT,
  OFFERS_ENABLED_DEFAULT,
  STARTER_BONUS_MS,
  STARTER_OFFER_BLUEPRINT,
  applyWalletCreditMs,
  applyWalletDebitMs,
  evaluateCouponEligibility,
  evaluateOfferEligibility,
  normalizeCouponCode,
} from './wallet-offers';

test('wallet-offers: starter ₹1 offer and coupons are disabled by default', () => {
  assert.equal(OFFERS_ENABLED_DEFAULT, false);
  assert.equal(COUPONS_ENABLED_DEFAULT, false);
  assert.equal(STARTER_OFFER_BLUEPRINT.enabled, false);
  assert.equal(STARTER_OFFER_BLUEPRINT.payableInrPaise, 100);
  assert.equal(STARTER_OFFER_BLUEPRINT.bonusComputeMs, 900_000);
  assert.equal(STARTER_BONUS_MS, 900_000);
});

test('wallet-offers: fails closed when disabled, expired, unverified, or already redeemed', () => {
  const nowMs = Date.parse('2026-12-31T00:00:00Z');
  const activeOffer = {
    ...STARTER_OFFER_BLUEPRINT,
    enabled: true,
    startsAt: '2026-12-30T00:00:00Z',
    endsAt: '2027-01-05T00:00:00Z',
  };

  assert.equal(
    evaluateOfferEligibility(activeOffer, {
      nowMs,
      accountVerified: true,
      alreadyRedeemedByAccount: false,
      featureEnabled: false,
    }).reasonCode,
    'FEATURE_DISABLED'
  );

  assert.equal(
    evaluateOfferEligibility(STARTER_OFFER_BLUEPRINT, {
      nowMs,
      accountVerified: true,
      alreadyRedeemedByAccount: false,
      featureEnabled: true,
    }).reasonCode,
    'OFFER_DISABLED'
  );

  assert.equal(
    evaluateOfferEligibility(activeOffer, {
      nowMs,
      accountVerified: false,
      alreadyRedeemedByAccount: false,
      featureEnabled: true,
    }).reasonCode,
    'ACCOUNT_UNVERIFIED'
  );

  assert.equal(
    evaluateOfferEligibility(activeOffer, {
      nowMs,
      accountVerified: true,
      alreadyRedeemedByAccount: true,
      featureEnabled: true,
    }).reasonCode,
    'ALREADY_REDEEMED'
  );

  assert.equal(
    evaluateOfferEligibility(activeOffer, {
      nowMs: Date.parse('2027-02-01T00:00:00Z'),
      accountVerified: true,
      alreadyRedeemedByAccount: false,
      featureEnabled: true,
    }).reasonCode,
    'EXPIRED'
  );

  assert.equal(
    evaluateOfferEligibility(activeOffer, {
      nowMs,
      accountVerified: true,
      alreadyRedeemedByAccount: false,
      featureEnabled: true,
    }).eligible,
    true
  );
});

test('wallet-offers: coupon normalization and cap enforcement', () => {
  assert.equal(normalizeCouponCode('  save-15!@# '), 'SAVE-15');
  const res = evaluateCouponEligibility(
    {
      code: 'LAUNCH15',
      descriptionHi: 'टेस्ट',
      descriptionEn: 'Test',
      bonusComputeMs: 900_000,
      startsAt: null,
      endsAt: null,
      maxRedemptions: 10,
      redeemedCount: 10,
      oncePerVerifiedAccount: true,
      enabled: true,
    },
    {
      nowMs: Date.now(),
      accountVerified: true,
      alreadyRedeemedByAccount: false,
      featureEnabled: true,
    }
  );
  assert.equal(res.reasonCode, 'CAP_REACHED');
});

test('wallet-offers: exact ms credit/debit enforces 3,000 ms minimum and non-negative balance', () => {
  const afterCredit = applyWalletCreditMs(0, STARTER_BONUS_MS);
  assert.equal(afterCredit, 900_000);

  // Under 3s -> minimum 3,000 ms charged
  const debit1 = applyWalletDebitMs(afterCredit, 850);
  assert.equal(debit1.debitedMs, 3_000);
  assert.equal(debit1.nextBalanceMs, 897_000);

  // Over 3s -> exact millisecond charged
  const debit2 = applyWalletDebitMs(debit1.nextBalanceMs, 4_237);
  assert.equal(debit2.debitedMs, 4_237);
  assert.equal(debit2.nextBalanceMs, 892_763);

  assert.throws(() => applyWalletDebitMs(1_000, 3_000), /INSUFFICIENT_WALLET_BALANCE/);
});
