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

/** A malformed, missing, or stalled multipart request is a client error. */
export class InvalidMultipartRequestError extends Error {
  constructor() {
    super('Invalid multipart request body');
    this.name = 'InvalidMultipartRequestError';
  }
}

const MAX_EMPTY_CHUNKS = 32;

/**
 * Count the entire body before each chunk reaches the multipart parser.
 * This adds no separate full-body buffer; the parser itself may retain data.
 * Extra fields and multipart framing count toward the request-level cap.
 */
export async function readBoundedFormData(
  request: Pick<Request, 'body' | 'headers'>,
  maxBytes: number
): Promise<FormData> {
  const contentType = request.headers.get('content-type');
  if (!contentType || !/^multipart\/form-data(?:\s*;|$)/i.test(contentType) || !request.body) {
    throw new InvalidMultipartRequestError();
  }

  const reader = request.body.getReader();
  let released = false;
  let failure: unknown;
  let size = 0;

  function release() {
    if (released) return;
    released = true;
    reader.releaseLock();
  }

  function cancel() {
    if (released) return;
    // Do not wait on a potentially stalled input source.
    void reader.cancel().catch(() => {});
    release();
  }

  const limited = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        for (let empty = 0; empty < MAX_EMPTY_CHUNKS; empty += 1) {
          const { done, value } = await reader.read();
          if (done) {
            release();
            controller.close();
            return;
          }
          if (!value.byteLength) continue;
          if (value.byteLength > maxBytes - size) {
            throw new RequestBodyTooLargeError();
          }
          size += value.byteLength;
          controller.enqueue(value);
          return;
        }
        throw new InvalidMultipartRequestError();
      } catch (err) {
        failure = err;
        cancel();
        controller.error(err);
      }
    },
    cancel,
  });

  try {
    return await new Response(limited, {
      headers: { 'content-type': contentType },
    }).formData();
  } catch (err) {
    // Preserve an explicit limit error even if a multipart parser wraps it.
    if (failure instanceof RequestBodyTooLargeError) throw failure;
    if (err instanceof RequestBodyTooLargeError) throw err;
    throw new InvalidMultipartRequestError();
  } finally {
    cancel();
  }
}
