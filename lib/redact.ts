/**
 * Secret and credential redaction helper.
 * Ensures API keys, OAuth tokens, or authorization headers never leak into logs or client errors.
 */
const SECRET_PATTERNS: RegExp[] = [
  /AIza[0-9A-Za-z\-_]{20,}/g,
  /sk-[0-9A-Za-z\-_]{16,}/g,
  /ghp_[0-9A-Za-z]{20,}/g,
  /(Bearer\s+)[0-9A-Za-z\-_.=+/]{12,}/gi,
  /(x-goog-api-key['":\s=]+)[0-9A-Za-z\-_]{12,}/gi,
  /(GEMINI_API_KEY\s*[:=]\s*['"]?)[^\s'",}]+/gi,
];

export function redactSecrets(input: string): string {
  if (!input) return '';
  let out = input;
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, (_match, prefix?: string) =>
      prefix && /^(Bearer|x-goog-api-key|GEMINI_API_KEY)/i.test(prefix)
        ? `${prefix}[REDACTED]`
        : '[REDACTED]'
    );
  }
  return out;
}
