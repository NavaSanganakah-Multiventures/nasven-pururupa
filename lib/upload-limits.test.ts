import assert from 'node:assert/strict';
import test from 'node:test';
import {
  readBoundedFormData,
  RequestBodyTooLargeError,
  InvalidMultipartRequestError,
} from './upload-limits';

async function multipartFixture(extra = '') {
  const form = new FormData();
  form.set('audio', new Blob(['audio'], { type: 'audio/wav' }), 'sample.wav');
  form.set('rightsConfirmed', 'true');
  if (extra) form.set('extra', extra);
  const wire = new Response(form);
  return {
    bytes: new Uint8Array(await wire.arrayBuffer()),
    headers: { 'content-type': wire.headers.get('content-type')! },
  };
}

test('valid multipart with no Content-Length parses at the exact cap', async () => {
  const { bytes, headers } = await multipartFixture();
  const request = new Response(bytes, { headers });
  const form = await readBoundedFormData(request, bytes.byteLength);
  assert.equal(form.get('rightsConfirmed'), 'true');
  const audio = form.get('audio');
  assert.ok(audio instanceof File);
  assert.equal(audio.name, 'sample.wav');
  assert.equal(await audio.text(), 'audio');
});

test('rejects extra multipart bytes even when the audio itself is small', async () => {
  const { bytes, headers } = await multipartFixture('x'.repeat(4096));
  const request = new Response(bytes, { headers: { ...headers, 'content-length': '5' } });
  await assert.rejects(readBoundedFormData(request, 1024), RequestBodyTooLargeError);
  assert.equal(request.body?.locked, false);
});

test('cancels an oversized chunked body before it finishes', async () => {
  let cancelled = false;
  let pulls = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulls += 1;
      controller.enqueue(new Uint8Array(8));
    },
    cancel() {
      cancelled = true;
    },
  });
  const request = new Response(stream, {
    headers: { 'content-type': 'multipart/form-data; boundary=sample' },
  });
  await assert.rejects(readBoundedFormData(request, 16), RequestBodyTooLargeError);
  assert.equal(cancelled, true);
  assert.ok(pulls <= 4);
  assert.equal(request.body?.locked, false);
});

test('malformed multipart does not get misclassified as oversized', async () => {
  const request = new Response('invalid multipart', {
    headers: { 'content-type': 'multipart/form-data; boundary=sample' },
  });
  await assert.rejects(readBoundedFormData(request, 1024), InvalidMultipartRequestError);
});

test('missing or unsupported Content-Type rejects as a client error', async () => {
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) { controller.close(); },
  });
  await assert.rejects(
    readBoundedFormData({ body: stream, headers: new Headers() }, 1024),
    InvalidMultipartRequestError
  );
  await assert.rejects(
    readBoundedFormData(new Response('text/plain'), 1024),
    InvalidMultipartRequestError
  );
});

test('no-progress stream is cancelled without an endless read loop', async () => {
  let cancelled = false;
  let pulls = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulls += 1;
      controller.enqueue(new Uint8Array(0));
    },
    cancel() { cancelled = true; },
  });
  const request = new Response(stream, {
    headers: { 'content-type': 'multipart/form-data; boundary=sample' },
  });
  await assert.rejects(readBoundedFormData(request, 1024), InvalidMultipartRequestError);
  assert.ok(cancelled);
  assert.ok(pulls <= 33);
  assert.equal(request.body?.locked, false);
});
