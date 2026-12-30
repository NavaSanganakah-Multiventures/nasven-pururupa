import { NextRequest, NextResponse } from 'next/server';
import { getAdminDbStatus } from '@/lib/firebase-admin-server';
import { toSafeFirestoreId } from '@/lib/firebase-validation';
import { SESSION_COOKIE_NAME, getSessionAsync } from '@/lib/oauth';

export async function GET(request: NextRequest) {
  const status = getAdminDbStatus();
  const sessionId = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await getSessionAsync(sessionId);

  if (!session) {
    return NextResponse.json({
      configured: status.configured,
      authenticated: false,
      syncReady: false,
      ownerKey: null,
    });
  }

  return NextResponse.json({
    configured: status.configured,
    mode: status.mode,
    databaseId: status.databaseId,
    reason: status.reason,
    authenticated: true,
    syncReady: Boolean(status.configured),
    ownerKey: toSafeFirestoreId(session.user.sub, 'nasven_user'),
  });
}
