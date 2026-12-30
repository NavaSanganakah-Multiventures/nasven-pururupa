import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveFirebaseClientConfig } from './firebase-config';
import {
  MAX_TRANSCRIBE_BYTES,
  MAX_TRANSCRIBE_CONTENT_LENGTH,
  isContentLengthOverLimit,
} from './upload-limits';

test('resolveFirebaseClientConfig prefers non-empty NEXT_PUBLIC_FIREBASE_* env overrides', () => {
  const resolved = resolveFirebaseClientConfig(
    {
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: '  self-hosted-proj  ',
      NEXT_PUBLIC_FIREBASE_API_KEY: 'env-key',
      NEXT_PUBLIC_FIREBASE_DATABASE_ID: '   ',
    },
    {
      projectId: 'fallback-proj',
      apiKey: 'fallback-key',
      authDomain: 'fallback.firebaseapp.com',
      storageBucket: 'fallback.appspot.com',
      messagingSenderId: '123',
      appId: 'app-id',
      firestoreDatabaseId: 'fallback-db',
    }
  );

  assert.equal(resolved.projectId, 'self-hosted-proj');
  assert.equal(resolved.apiKey, 'env-key');
  assert.equal(resolved.firestoreDatabaseId, 'fallback-db');
  assert.equal(resolved.authDomain, 'fallback.firebaseapp.com');
});

test('isContentLengthOverLimit blocks oversized requests before formData parsing', () => {
  assert.equal(MAX_TRANSCRIBE_CONTENT_LENGTH > MAX_TRANSCRIBE_BYTES, true);
  assert.equal(isContentLengthOverLimit(null, MAX_TRANSCRIBE_CONTENT_LENGTH), false);
  assert.equal(isContentLengthOverLimit('', MAX_TRANSCRIBE_CONTENT_LENGTH), false);
  assert.equal(isContentLengthOverLimit('not-a-number', MAX_TRANSCRIBE_CONTENT_LENGTH), false);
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
