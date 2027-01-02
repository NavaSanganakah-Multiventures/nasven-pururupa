import { redactSecrets } from './redact';

/**
 * Cloud Run Python worker तक सुरक्षित पहुँच (shared) —
 * URL सत्यापन (metadata/प्राइवेट host अवरोध) + IAM ID token cache।
 * Extract और Render दोनों routes इसी का उपयोग करते हैं।
 */

const IAM_TOKEN_CACHE_TTL_MS = 45 * 60 * 1000; // 45 minutes (Cloud Run ID tokens expire in 60 min)

let cachedIamToken: { audience: string; token: string; expiresAt: number } | null = null;

function isBlockedWorkerHost(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (
    !host ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '169.254.169.254' ||
    host.startsWith('169.254.') ||
    host === '::ffff:169.254.169.254' ||
    host === '::ffff:a9fe:a9fe' ||
    host.startsWith('::ffff:169.254.') ||
    host.startsWith('::ffff:a9fe:') ||
    host.startsWith('fe80:') ||
    host === 'metadata.google.internal' ||
    host.endsWith('.metadata.google.internal') ||
    host === 'metadata.goog'
  ) {
    return true;
  }
  return false;
}

export function getValidatedWorkerBaseUrl(): string | null {
  const raw = process.env.PURURUPA_WORKER_URL?.trim();
  if (!raw) return null;
  const requireHttps = process.env.PURURUPA_WORKER_USE_IAM_TOKEN === 'true';
  try {
    const parsed = new URL(raw);
    if (requireHttps) {
      if (parsed.protocol !== 'https:') return null;
    } else if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (parsed.username || parsed.password) return null;
    if (isBlockedWorkerHost(parsed.hostname)) return null;
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export async function fetchCloudRunIdToken(audience: string): Promise<string | null> {
  if (process.env.PURURUPA_WORKER_USE_IAM_TOKEN !== 'true') {
    return null;
  }
  if (
    cachedIamToken &&
    cachedIamToken.audience === audience &&
    cachedIamToken.expiresAt > Date.now()
  ) {
    return cachedIamToken.token;
  }
  try {
    const metadataUrl = `http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=${encodeURIComponent(audience)}`;
    const resp = await fetch(metadataUrl, {
      method: 'GET',
      headers: { 'Metadata-Flavor': 'Google' },
      redirect: 'manual',
      signal: AbortSignal.timeout(3_000),
    });
    if (!resp.ok) {
      console.error(`Worker IAM ID token fetch failed with HTTP ${resp.status}`);
      return null;
    }
    const token = (await resp.text()).trim();
    if (!token) return null;
    cachedIamToken = {
      audience,
      token,
      expiresAt: Date.now() + IAM_TOKEN_CACHE_TTL_MS,
    };
    return token;
  } catch (err) {
    console.error(
      'Worker IAM ID token fetch error:',
      redactSecrets(err instanceof Error ? err.message : String(err))
    );
    return null;
  }
}
