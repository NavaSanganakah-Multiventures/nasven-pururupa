import type { LiveFxSnapshot } from './compute-billing';
import { redactSecrets } from './redact';

export const DEFAULT_FX_ENDPOINT =
  'https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR';
export const FX_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
export const FX_FETCH_TIMEOUT_MS = 3_000;
const MIN_REASONABLE_USD_INR = 40;
const MAX_REASONABLE_USD_INR = 200;

let cachedFxSnapshot: { snapshot: LiveFxSnapshot; expiresAtMs: number } | null = null;

export function clearFxCacheForTests(): void {
  cachedFxSnapshot = null;
}

/**
 * Validates that an exchange-rate response payload contains a finite, sane
 * USD -> INR rate and builds a typed [LiveFxSnapshot].
 */
export function parseFrankfurterUsdToInr(
  payload: unknown,
  source: string,
  fetchedAtIso: string
): LiveFxSnapshot | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  const rates = record.rates;
  if (!rates || typeof rates !== 'object') return null;
  const rawRate = (rates as Record<string, unknown>).INR;
  if (typeof rawRate !== 'number' || !Number.isFinite(rawRate)) return null;
  if (rawRate <= MIN_REASONABLE_USD_INR || rawRate >= MAX_REASONABLE_USD_INR) {
    return null;
  }

  return {
    base: 'USD',
    quote: 'INR',
    usdToInr: Math.round(rawRate * 10_000) / 10_000,
    source,
    fetchedAt: fetchedAtIso,
  };
}

/**
 * Fetches and caches the live USD -> INR exchange rate for dual-currency
 * compute-hour billing snapshots. Fails open to `null` (never breaks requests)
 * when upstream FX is unreachable or returns invalid data.
 */
export async function fetchLiveUsdToInrSnapshot(options?: {
  fetchImpl?: typeof fetch;
  nowMs?: number;
  endpoint?: string;
}): Promise<LiveFxSnapshot | null> {
  const nowMs = options?.nowMs ?? Date.now();
  const endpoint = (options?.endpoint ?? DEFAULT_FX_ENDPOINT).trim();

  if (!options?.fetchImpl && cachedFxSnapshot && cachedFxSnapshot.expiresAtMs > nowMs) {
    return cachedFxSnapshot.snapshot;
  }

  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return null;
    }

    const fetchFn = options?.fetchImpl ?? fetch;
    const resp = await fetchFn(parsed.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(FX_FETCH_TIMEOUT_MS),
    });

    if (!resp.ok || (resp.status >= 300 && resp.status < 400)) {
      return null;
    }

    const data: unknown = await resp.json().catch(() => null);
    const snapshot = parseFrankfurterUsdToInr(
      data,
      parsed.hostname,
      new Date(nowMs).toISOString()
    );
    if (!snapshot) return null;

    if (!options?.fetchImpl) {
      cachedFxSnapshot = {
        snapshot,
        expiresAtMs: nowMs + FX_CACHE_TTL_MS,
      };
    }

    return snapshot;
  } catch (err) {
    console.warn(
      'Live FX rate fetch unavailable:',
      redactSecrets(err instanceof Error ? err.message : String(err))
    );
    return null;
  }
}
