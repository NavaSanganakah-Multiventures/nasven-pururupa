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
          billableMs: 0,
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
    let totalMs = 0;
    let totalInr = 0;
    let totalUsd = 0;
    let hasLiveEntries = false;

    for (const s of sessions as Array<Record<string, unknown>>) {
      if (s.billingMode === 'live') {
        hasLiveEntries = true;
      }
      if (typeof s.billableMs === 'number' && Number.isFinite(s.billableMs)) {
        totalMs += s.billableMs;
      }
      if (s.billingMode === 'live') {
        if (typeof s.billedAmountInr === 'number' && Number.isFinite(s.billedAmountInr)) {
          totalInr += s.billedAmountInr;
        }
        if (typeof s.billedAmountUsd === 'number' && Number.isFinite(s.billedAmountUsd)) {
          totalUsd += s.billedAmountUsd;
        }
      }
    }

    return NextResponse.json({
      billingMode: hasLiveEntries ? 'mixed' : 'shadow',
      billingUnit: 'compute_ms',
      source: 'firestore',
      sessions,
      limit,
      hasMore,
      recentTotals: {
        billableMs: totalMs,
        billedAmountInr: Math.round(totalInr * 1_000_000) / 1_000_000,
        billedAmountUsd: Math.round(totalUsd * 1_000_000) / 1_000_000,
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
