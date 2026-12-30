/**
 * Secret and credential redaction helper.
 * Ensures API keys, OAuth tokens, or authorization headers never leak into logs or client errors.
 */
const SECRET_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  /((?:PURURUPA_SECRETS_JSON|FIREBASE_SERVICE_ACCOUNT_JSON)["']?\s*[:=]\s*)\{[^\r\n]*\}/gi,
  /eyJ[0-9A-Za-z\-_]{10,}\.eyJ[0-9A-Za-z\-_]{10,}\.[0-9A-Za-z\-_]{10,}/g,
  /AIza[0-9A-Za-z\-_]{20,}/g,
  /ya29\.[0-9A-Za-z\-_.]{10,}/g,
  /sk-[0-9A-Za-z\-_]{16,}/g,
  /(?:ghp|gho|ghs)_[0-9A-Za-z]{20,}/g,
  /github_pat_[0-9A-Za-z_]{20,}/g,
  /(Bearer\s+)[0-9A-Za-z\-_.=+/]{12,}/gi,
  /(x-goog-api-key['":\s=]+)[0-9A-Za-z\-_]{12,}/gi,
  /(["']?(?:GEMINI_API_KEY|api_key|password|secret|client_secret|access_token|id_token|refresh_token|PURURUPA_SECRETS_JSON|FIREBASE_SERVICE_ACCOUNT_JSON)["']?\s*[:=]\s*["']?)[^\s'",}]+/gi,
];

export function redactSecrets(input: string): string {
  if (!input) return '';
  let out = input;
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, (_match, prefix?: unknown) =>
      typeof prefix === 'string' ? `${prefix}[REDACTED]` : '[REDACTED]'
    );
  }
  return out;
}
