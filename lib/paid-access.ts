import { NextResponse } from 'next/server';
import type { SessionEntry } from './oauth';
import { redactSecrets } from './redact';
import { getServerSecret } from './server-secrets';

/**
 * Paid-only gate (Roadmap Issue #31 — संस्थापक निर्णय: free plan नहीं रहेगा)।
 *
 * Pururupa केवल सशुल्क NASVEN add-on योजना के लिए है: भुगतान और wallet
 * का स्वामी `nasven-system` है, इसलिए यहाँ wallet नहीं बनाया जाता।
 * यह gate केवल यह तय करता है कि लॉग-इन उपयोगकर्ता को paid AI कार्य
 * (assist/TTS/transcribe/extraction) की अनुमति है या नहीं:
 *
 * 1. Beta allowlist — `PURURUPA_PAID_BETA_ALLOWLIST` में NASVEN `sub`
 *    (founder और आमंत्रित paid-beta ज्योतिषी)।
 * 2. Remote entitlement — `NASVEN_SYSTEM_API_URL` जुड़ा हो तो
 *    `GET /api/v1/subscriptions/my-entitlements` पर उपयोगकर्ता के
 *    access token से `pururupa_studio` feature की पुष्टि।
 *
 * Mode (`PURURUPA_PAID_ACCESS_MODE`):
 * - `enforce`: fail-closed — allowlist/entitlement पुष्टि न हो तो 403।
 * - `shadow`: कोई रोक नहीं; उपयोग shadow metering में दर्ज होता है।
 * - unset: allowlist या remote API जुड़ा हो तो `enforce`, अन्यथा
 *   `shadow` (अभी ops config बाकी है — deploy से पहले allowlist
 *   secret लगाकर enforce सुनिश्चित करें, docs/JYOTISH_CONTENT_ENGINE.md)।
 */

const PAID_ACCESS_MODE_KEY = 'PURURUPA_PAID_ACCESS_MODE';
const PAID_BETA_ALLOWLIST_KEY = 'PURURUPA_PAID_BETA_ALLOWLIST';
const NASVEN_SYSTEM_API_URL_KEY = 'NASVEN_SYSTEM_API_URL';

export const PURURUPA_STUDIO_FEATURE_CODE = 'pururupa_studio';

const REMOTE_ENTITLEMENT_TIMEOUT_MS = 5_000;

export type PaidAccessMode = 'enforce' | 'shadow';

export type PaidAccessReason =
  | 'ALLOWLISTED'
  | 'REMOTE_ENTITLED'
  | 'SHADOW_MODE'
  | 'NOT_ENTITLED'
  | 'ENTITLEMENT_UNAVAILABLE';

export interface PaidAccessDecision {
  allowed: boolean;
  mode: PaidAccessMode;
  reason: PaidAccessReason;
}

export interface PaidAccessConfig {
  mode: PaidAccessMode;
  allowlist: ReadonlySet<string>;
  nasvenSystemApiUrl: string | null;
}

export function parsePaidBetaAllowlist(raw: string | null | undefined): ReadonlySet<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean)
  );
}

export function resolvePaidAccessMode(
  explicitRaw: string | null | undefined,
  config: { allowlistSize: number; hasRemoteApi: boolean }
): PaidAccessMode {
  const explicit = explicitRaw?.trim().toLowerCase();
  if (explicit === 'enforce' || explicit === 'shadow') return explicit;
  return config.allowlistSize > 0 || config.hasRemoteApi ? 'enforce' : 'shadow';
}

export function normalizeNasvenSystemApiUrl(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    const isLocalhost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol !== 'https:' && !(isLocalhost && parsed.protocol === 'http:')) return null;
    if (parsed.username || parsed.password) return null;
    return (parsed.origin + parsed.pathname).replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function evaluatePaidAccess(args: {
  mode: PaidAccessMode;
  allowlisted: boolean;
  /** true = remote पुष्टि हुई, false = निश्चित रूप से नहीं, null = unavailable/not configured */
  remoteEntitled: boolean | null;
}): PaidAccessDecision {
  if (args.mode === 'shadow') {
    return { allowed: true, mode: args.mode, reason: 'SHADOW_MODE' };
  }
  if (args.allowlisted) {
    return { allowed: true, mode: args.mode, reason: 'ALLOWLISTED' };
  }
  if (args.remoteEntitled === true) {
    return { allowed: true, mode: args.mode, reason: 'REMOTE_ENTITLED' };
  }
  if (args.remoteEntitled === null) {
    return { allowed: false, mode: args.mode, reason: 'ENTITLEMENT_UNAVAILABLE' };
  }
  return { allowed: false, mode: args.mode, reason: 'NOT_ENTITLED' };
}

export function getPaidAccessConfig(): PaidAccessConfig {
  const allowlist = parsePaidBetaAllowlist(getServerSecret(PAID_BETA_ALLOWLIST_KEY));
  const nasvenSystemApiUrl = normalizeNasvenSystemApiUrl(getServerSecret(NASVEN_SYSTEM_API_URL_KEY));
  const mode = resolvePaidAccessMode(getServerSecret(PAID_ACCESS_MODE_KEY), {
    allowlistSize: allowlist.size,
    hasRemoteApi: nasvenSystemApiUrl !== null,
  });
  return { mode, allowlist, nasvenSystemApiUrl };
}

function extractEffectiveFeatures(payload: unknown): string[] | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  const data = record.data && typeof record.data === 'object' ? (record.data as Record<string, unknown>) : null;
  const features = data?.effectiveFeatures ?? record.effectiveFeatures;
  return Array.isArray(features) ? features.filter((f): f is string => typeof f === 'string') : null;
}

/**
 * nasven-system entitlement की remote पुष्टि। कोई भी त्रुटि/timeout/
 * अपरिचित आकार `null` (unavailable) लौटाता है — enforce mode में
 * caller fail-closed व्यवहार करेगा। Token कभी log नहीं होता।
 */
export async function fetchRemotePururupaEntitlement(args: {
  apiUrl: string | null;
  accessToken: string | null | undefined;
  fetcher?: typeof fetch;
  timeoutMs?: number;
}): Promise<boolean | null> {
  const { apiUrl, accessToken } = args;
  if (!apiUrl || !accessToken) return null;
  const fetcher = args.fetcher ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), args.timeoutMs ?? REMOTE_ENTITLEMENT_TIMEOUT_MS);
  try {
    const resp = await fetcher(`${apiUrl}/api/v1/subscriptions/my-entitlements`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    const payload: unknown = await resp.json().catch(() => null);
    const features = extractEffectiveFeatures(payload);
    if (!features) return null;
    return features.includes(PURURUPA_STUDIO_FEATURE_CODE);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function resolvePaidAccessForSession(
  session: Pick<SessionEntry, 'accessToken' | 'user'>,
  config: PaidAccessConfig = getPaidAccessConfig()
): Promise<PaidAccessDecision> {
  const sub = typeof session.user?.sub === 'string' ? session.user.sub : '';
  const allowlisted = sub.length > 0 && config.allowlist.has(sub);
  if (config.mode === 'shadow' || allowlisted) {
    return evaluatePaidAccess({ mode: config.mode, allowlisted, remoteEntitled: null });
  }
  const remoteEntitled = await fetchRemotePururupaEntitlement({
    apiUrl: config.nasvenSystemApiUrl,
    accessToken: session.accessToken,
  });
  return evaluatePaidAccess({ mode: config.mode, allowlisted, remoteEntitled });
}

export interface PaidAccessGateResult {
  ok: boolean;
  decision: PaidAccessDecision;
  response?: NextResponse;
}

/**
 * AI routes के लिए server-side paid gate। Denied होने पर 403
 * `PAID_PLAN_REQUIRED` लौटाता है; कारण कोड log में रहता है,
 * response में कोई आंतरिक विवरण (allowlist/remote स्थिति) नहीं जाता।
 */
export async function requirePaidAccessForSession(
  session: Pick<SessionEntry, 'accessToken' | 'user'>
): Promise<PaidAccessGateResult> {
  const decision = await resolvePaidAccessForSession(session);
  if (decision.allowed) return { ok: true, decision };
  console.warn(
    'Paid access denied:',
    redactSecrets(`reason=${decision.reason} mode=${decision.mode}`)
  );
  return {
    ok: false,
    decision,
    response: NextResponse.json(
      {
        code: 'PAID_PLAN_REQUIRED',
        error:
          'यह सुविधा केवल सशुल्क NASVEN Pururupa योजना के लिए है। योजना सक्रिय करने के लिए कृपया NASVEN Account से संपर्क करें।',
      },
      { status: 403 }
    ),
  };
}
