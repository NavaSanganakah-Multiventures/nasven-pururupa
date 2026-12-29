import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, getSession } from './oauth';

export type AuthGuardResult =
  | { ok: true; session: NonNullable<ReturnType<typeof getSession>> }
  | { ok: false; response: NextResponse };

/**
 * Enforces an active server-side NASVEN OIDC session for protected API routes.
 * Returns HTTP 401 when unauthenticated so backend AI/DB resources cannot be used without login.
 */
export function requireAuthenticatedSession(request: NextRequest): AuthGuardResult {
  const sessionId = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = getSession(sessionId);
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          code: 'UNAUTHORIZED',
          error: 'कृपया पहले NASVEN Account से साइन इन करें।',
        },
        { status: 401 }
      ),
    };
  }
  return { ok: true, session };
}
