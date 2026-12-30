export const MAX_TRANSCRIBE_BYTES = 10 * 1024 * 1024; // 10 MiB
export const MAX_TRANSCRIBE_CONTENT_LENGTH = 11 * 1024 * 1024; // 10 MiB + multipart framing overhead

/**
 * Checks a raw HTTP Content-Length header before parsing multipart bodies so
 * obviously oversized requests fail fast with HTTP 413.
 */
export function isContentLengthOverLimit(
  rawHeader: string | null | undefined,
  maxBytes: number
): boolean {
  if (!rawHeader) return false;
  const parsed = Number(rawHeader.trim());
  return Number.isFinite(parsed) && parsed > maxBytes;
}
