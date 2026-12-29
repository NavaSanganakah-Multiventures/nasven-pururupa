import { NextRequest, NextResponse } from 'next/server';
import {
  SESSION_COOKIE_NAME,
  getSession,
  getSessionAsync,
  type OAuthStore,
  type SessionEntry,
} from './oauth';

export type AuthGuardResult =
  | { ok: true; session: SessionEntry }
  | { ok: false; response: NextResponse };

function unauthorizedResponse(): NextResponse {
  return NextResponse.json(
    {
      code: 'UNAUTHORIZED',
      error: 'कृपया पहले NASVEN Account से साइन इन करें।',
    },
    { status: 401 }
  );
}

/**
 * Enforces an active server-side NASVEN OIDC session for protected API routes (in-memory fallback).
 * Prefer `requireAuthenticatedSessionAsync` in API routes so Firestore-backed sessions work across instances.
 */
export function requireAuthenticatedSession(request: NextRequest): AuthGuardResult {
  const sessionId = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = getSession(sessionId);
  if (!session) {
    return { ok: false, response: unauthorizedResponse() };
  }
  return { ok: true, session };
}

/**
 * Enforces an active server-side NASVEN OIDC session across single- or multi-instance deployments.
 * Uses Firestore Admin SDK when configured and falls back transparently to in-memory Maps otherwise.
 */
export async function requireAuthenticatedSessionAsync(
  request: NextRequest,
  store?: OAuthStore
): Promise<AuthGuardResult> {
  const sessionId = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await getSessionAsync(sessionId, store);
  if (!session) {
    return { ok: false, response: unauthorizedResponse() };
  }
  return { ok: true, session };
}
