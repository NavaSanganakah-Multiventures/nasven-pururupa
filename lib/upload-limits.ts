export const MAX_TRANSCRIBE_BYTES = 10 * 1024 * 1024; // 10 MiB
export const MULTIPART_OVERHEAD_BYTES = 64 * 1024; // 64 KiB multipart framing allowance
export const MAX_TRANSCRIBE_CONTENT_LENGTH = MAX_TRANSCRIBE_BYTES + MULTIPART_OVERHEAD_BYTES;

/**
 * Best-effort fast-path guard against oversized requests that supply a numeric
 * Content-Length header. The streaming guard below enforces the actual body size
 * even for chunked/missing-header requests.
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

/** Distinguishes size rejection from a malformed or interrupted multipart body. */
export class RequestBodyTooLargeError extends Error {
  constructor() {
    super('Request body exceeds the configured byte limit');
    this.name = 'RequestBodyTooLargeError';
  }
}

/**
 * Bound the entire body before handing it to multipart parsing. File-size
 * validation still applies independently after parsing; extra fields and
 * multipart framing count toward this request-level cap.
 */
export async function readBoundedFormData(
  request: Pick<Request, 'body' | 'headers'>,
  maxBytes: number
): Promise<FormData> {
  const contentType = request.headers.get('content-type');
  if (!contentType) throw new TypeError('Content-Type is required');
  if (!request.body) throw new TypeError('Request body is required');

  const reader = request.body.getReader();
  let bytes = new Uint8Array(0);
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > maxBytes - size) {
        // Cancel without waiting on a potentially stalled input source.
        void reader.cancel().catch(() => {});
        throw new RequestBodyTooLargeError();
      }
      const nextSize = size + value.byteLength;
      if (nextSize > bytes.byteLength) {
        const capacity = Math.min(maxBytes, Math.max(nextSize, bytes.byteLength * 2, 64 * 1024));
        const grown = new Uint8Array(capacity);
        grown.set(bytes.subarray(0, size));
        bytes = grown;
      }
      bytes.set(value, size);
      size = nextSize;
    }
  } finally {
    reader.releaseLock();
  }

  return new Response(bytes.subarray(0, size), {
    headers: { 'content-type': contentType },
  }).formData();
}
