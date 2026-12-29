import { NextRequest, NextResponse } from 'next/server';
import { getAdminDbStatus } from '@/lib/firebase-admin-server';
import { toSafeFirestoreId } from '@/lib/firebase-validation';
import { SESSION_COOKIE_NAME, getSessionAsync } from '@/lib/oauth';

export async function GET(request: NextRequest) {
  const status = getAdminDbStatus();
  const sessionId = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await getSessionAsync(sessionId);

  return NextResponse.json({
    configured: status.configured,
    mode: status.mode,
    databaseId: status.databaseId,
    reason: status.reason,
    authenticated: Boolean(session),
    syncReady: Boolean(status.configured && session),
    ownerKey: session ? toSafeFirestoreId(session.user.sub, 'nasven_user') : null,
  });
}
