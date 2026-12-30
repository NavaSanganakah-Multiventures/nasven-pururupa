import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedSessionAsync } from '@/lib/auth-guard';
import { getAdminFirestore } from '@/lib/firebase-admin-server';
import { toSafeFirestoreId } from '@/lib/firebase-validation';
import { redactSecrets } from '@/lib/redact';

/**
 * Returns only the authenticated user's own real time-based compute usage
 * sessions (`users/{ownerId}/usage_sessions`). Never returns fake/demo records.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedSessionAsync(req);
  if (!auth.ok) return auth.response;

  const ownerId = toSafeFirestoreId(auth.session.user.sub, 'nasven_user');

  try {
    const admin = getAdminFirestore();
    if (!admin.ok) {
      return NextResponse.json({
        billingMode: 'shadow',
        source: 'unconfigured',
        sessions: [],
        limit: 50,
        hasMore: false,
        recentTotals: {
          billableSeconds: 0,
          billedAmountInr: 0,
          billedAmountUsd: 0,
        },
      });
    }

    const limit = 50;
    const snap = await admin.db
      .collection('users')
      .doc(ownerId)
      .collection('usage_sessions')
      .orderBy('startedAt', 'desc')
      .limit(limit + 1)
      .get();

    const hasMore = snap.docs.length > limit;
    const pageDocs = hasMore ? snap.docs.slice(0, limit) : snap.docs;
    const sessions = pageDocs.map((doc) => ({ id: doc.id, ...doc.data() }));
    let totalSeconds = 0;
    let totalInr = 0;
    let totalUsd = 0;

    for (const s of sessions as Array<Record<string, unknown>>) {
      if (typeof s.billableSeconds === 'number' && Number.isFinite(s.billableSeconds)) {
        totalSeconds += s.billableSeconds;
      }
      if (typeof s.billedAmountInr === 'number' && Number.isFinite(s.billedAmountInr)) {
        totalInr += s.billedAmountInr;
      }
      if (typeof s.billedAmountUsd === 'number' && Number.isFinite(s.billedAmountUsd)) {
        totalUsd += s.billedAmountUsd;
      }
    }

    return NextResponse.json({
      billingMode: 'shadow',
      source: 'firestore',
      sessions,
      limit,
      hasMore,
      recentTotals: {
        billableSeconds: totalSeconds,
        billedAmountInr: Math.round(totalInr * 10_000) / 10_000,
        billedAmountUsd: Math.round(totalUsd * 10_000) / 10_000,
      },
    });
  } catch (err) {
    console.error(
      'Failed to load usage_sessions:',
      redactSecrets(err instanceof Error ? err.message : String(err))
    );
    return NextResponse.json(
      { code: 'USAGE_FETCH_FAILED', error: 'उपयोग विवरण लोड नहीं हो सका।' },
      { status: 503 }
    );
  }
}
