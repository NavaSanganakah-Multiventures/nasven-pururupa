import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveFirebaseClientConfig } from './firebase-config';
import {
  MAX_TRANSCRIBE_BYTES,
  MAX_TRANSCRIBE_CONTENT_LENGTH,
  isContentLengthOverLimit,
} from './upload-limits';

const FALLBACK_CONFIG = {
  projectId: 'fallback-proj',
  apiKey: 'fallback-key',
  authDomain: 'fallback.firebaseapp.com',
  storageBucket: 'fallback.appspot.com',
  messagingSenderId: '123',
  appId: 'app-id',
  firestoreDatabaseId: 'fallback-db',
};

test('resolveFirebaseClientConfig uses fallback when no env overrides are set', () => {
  const resolved = resolveFirebaseClientConfig({}, FALLBACK_CONFIG);
  assert.deepEqual(resolved, FALLBACK_CONFIG);
});

test('resolveFirebaseClientConfig uses full NEXT_PUBLIC_FIREBASE_* env set when all are present', () => {
  const resolved = resolveFirebaseClientConfig(
    {
      NEXT_PUBLIC_FIREBASE_API_KEY: '  env-key ',
      NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: 'env.firebaseapp.com',
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'env-proj',
      NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: 'env.appspot.com',
      NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: '999',
      NEXT_PUBLIC_FIREBASE_APP_ID: 'env-app-id',
      NEXT_PUBLIC_FIREBASE_DATABASE_ID: 'env-db',
    },
    FALLBACK_CONFIG
  );

  assert.equal(resolved.apiKey, 'env-key');
  assert.equal(resolved.projectId, 'env-proj');
  assert.equal(resolved.firestoreDatabaseId, 'env-db');
});

test('resolveFirebaseClientConfig rejects partial env overrides to avoid cross-project mixing', () => {
  assert.throws(
    () =>
      resolveFirebaseClientConfig(
        {
          NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'self-hosted-proj',
          NEXT_PUBLIC_FIREBASE_API_KEY: 'env-key',
        },
        FALLBACK_CONFIG
      ),
    /Incomplete NEXT_PUBLIC_FIREBASE_\*/
  );
});

test('isContentLengthOverLimit blocks oversized numeric Content-Length headers', () => {
  assert.equal(MAX_TRANSCRIBE_CONTENT_LENGTH, MAX_TRANSCRIBE_BYTES + 64 * 1024);
  assert.equal(isContentLengthOverLimit(null, MAX_TRANSCRIBE_CONTENT_LENGTH), false);
  assert.equal(isContentLengthOverLimit('', MAX_TRANSCRIBE_CONTENT_LENGTH), false);
  assert.equal(isContentLengthOverLimit('Infinity', MAX_TRANSCRIBE_CONTENT_LENGTH), false);
  assert.equal(isContentLengthOverLimit('100, 200', MAX_TRANSCRIBE_CONTENT_LENGTH), false);
  assert.equal(
    isContentLengthOverLimit(String(MAX_TRANSCRIBE_CONTENT_LENGTH), MAX_TRANSCRIBE_CONTENT_LENGTH),
    false
  );
  assert.equal(
    isContentLengthOverLimit(
      String(MAX_TRANSCRIBE_CONTENT_LENGTH + 1),
      MAX_TRANSCRIBE_CONTENT_LENGTH
    ),
    true
  );
});
