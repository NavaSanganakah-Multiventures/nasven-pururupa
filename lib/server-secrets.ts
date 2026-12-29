/**
 * Server-only secret accessor that supports reading individual keys from either:
 * 1) Direct environment variables (`process.env[key]`, e.g. local `.env.local`), or
 * 2) A single JSON secret (`process.env.PURURUPA_SECRETS_JSON`, e.g. Google Cloud Secret Manager).
 *
 * Security notes:
 * - Never export, return, or log the full parsed JSON object.
 * - Only return the single requested string value.
 * - Guard against prototype-chain lookups using `Object.prototype.hasOwnProperty`.
 */

const SECRETS_JSON_ENV = 'PURURUPA_SECRETS_JSON';

const PLACEHOLDER_VALUES = new Set([
  'MY_GEMINI_API_KEY',
  'MY_APP_URL',
  'YOUR_SECRET_HERE',
  'REPLACE_ME',
]);

let cachedRawJson: string | undefined;
let cachedParsedMap: Record<string, unknown> | null = null;

function parseSecretsJson(): Record<string, unknown> | null {
  const raw = process.env[SECRETS_JSON_ENV];
  if (!raw || !raw.trim()) {
    cachedRawJson = undefined;
    cachedParsedMap = null;
    return null;
  }

  if (raw === cachedRawJson && cachedParsedMap !== null) {
    return cachedParsedMap;
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      cachedRawJson = raw;
      cachedParsedMap = null;
      return null;
    }
    cachedRawJson = raw;
    cachedParsedMap = parsed as Record<string, unknown>;
    return cachedParsedMap;
  } catch {
    // Do not log `raw` or parser details that might echo secret content.
    cachedRawJson = raw;
    cachedParsedMap = null;
    return null;
  }
}

function normalizeSecretValue(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed || PLACEHOLDER_VALUES.has(trimmed)) {
    return undefined;
  }
  return trimmed;
}

/**
 * Returns only the single requested server secret by key name.
 */
export function getServerSecret(key: string): string | undefined {
  if (!key || typeof key !== 'string' || key === SECRETS_JSON_ENV) {
    return undefined;
  }

  const direct = normalizeSecretValue(process.env[key]);
  if (direct !== undefined) {
    return direct;
  }

  const map = parseSecretsJson();
  if (!map || !Object.prototype.hasOwnProperty.call(map, key)) {
    return undefined;
  }

  return normalizeSecretValue(map[key]);
}

/**
 * Returns true if the requested server secret is configured with a non-placeholder value.
 */
export function hasServerSecret(key: string): boolean {
  return getServerSecret(key) !== undefined;
}

/**
 * Test-only helper to clear the parsed JSON cache between unit tests.
 */
export function resetServerSecretsCacheForTests(): void {
  cachedRawJson = undefined;
  cachedParsedMap = null;
}
