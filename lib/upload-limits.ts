export const MAX_TRANSCRIBE_BYTES = 10 * 1024 * 1024; // 10 MiB
export const MULTIPART_OVERHEAD_BYTES = 64 * 1024; // 64 KiB multipart framing allowance
export const MAX_TRANSCRIBE_CONTENT_LENGTH = MAX_TRANSCRIBE_BYTES + MULTIPART_OVERHEAD_BYTES;

/**
 * Best-effort fast-path guard against oversized requests that supply a numeric
 * Content-Length header. Post-parse file size validation remains authoritative
 * for chunked/missing-header requests.
 */
export function isContentLengthOverLimit(
  rawHeader: string | null | undefined,
  maxBytes: number
): boolean {
  if (!rawHeader) return false;
  const trimmed = rawHeader.trim();
  if (!/^\d+$/.test(trimmed)) return false;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > maxBytes;
}
