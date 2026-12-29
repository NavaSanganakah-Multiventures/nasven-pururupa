import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BP_LIMITS,
  isValidFirestoreId,
  sanitizeConsentEventPayload,
  sanitizeJobPayload,
  sanitizeMediaDocPayload,
  sanitizeProjectPayload,
  sanitizeUserProfilePayload,
  toSafeFirestoreId,
} from './firebase-validation';
import { createDefaultPreferences } from './consent';
import { LocalBrowserAdapter, createStarterProjects } from './adapters/storage-adapter';
import { createJob } from './jobs';

test('firebase-validation: validates and sanitizes Firestore document IDs', () => {
  assert.equal(isValidFirestoreId('proj_himalayan_1'), true);
  assert.equal(isValidFirestoreId('proj-abc-123'), true);
  assert.equal(isValidFirestoreId(''), false);
  assert.equal(isValidFirestoreId('bad/path/../id'), false);
  assert.equal(isValidFirestoreId('a'.repeat(BP_LIMITS.ID_MAX + 1)), false);

  const cleaned = toSafeFirestoreId('bad$path/with spaces!!');
  assert.equal(isValidFirestoreId(cleaned), true);
});

test('firebase-validation: enforces blueprint limits on user profile and consent event', () => {
  const prefs = createDefaultPreferences();
  prefs.displayName = 'क'.repeat(250);
  const profile = sanitizeUserProfilePayload('uid_123', prefs);
  assert.equal(profile.ownerId, 'uid_123');
  assert.equal(profile.displayName.length, BP_LIMITS.DISPLAY_NAME_MAX);
  assert.equal(profile.marketingConsent, false);

  const event = sanitizeConsentEventPayload('uid_123', {
    granted: true,
    consentVersion: 'v'.repeat(90),
    source: 's'.repeat(120),
  });
  assert.equal(event.consentVersion.length, BP_LIMITS.CONSENT_VERSION_MAX);
  assert.equal(event.source.length, BP_LIMITS.CONSENT_SOURCE_MAX);
});

test('firebase-validation: strips blob/data URLs and caps subtitles/media in projects', () => {
  const starter = createStarterProjects()[0];
  const oversized = {
    ...starter,
    title: 'ट'.repeat(200),
    media: [
      {
        ...starter.media[0],
        id: 'blob_asset',
        url: 'blob:http://localhost:3000/secret-uuid',
      },
      {
        ...starter.media[0],
        id: 'data_asset',
        url: 'data:image/png;base64,AAAA',
      },
      starter.media[0],
    ],
    subtitles: Array.from({ length: 250 }, (_, i) => ({
      id: `cue_${i}`,
      startSec: i,
      endSec: i + 1,
      text: 'x'.repeat(600),
    })),
  };

  const sanitized = sanitizeProjectPayload('user_abc', oversized);
  assert.equal(sanitized.ownerId, 'user_abc');
  assert.equal(sanitized.title.length, BP_LIMITS.PROJECT_TITLE_MAX);
  assert.equal(sanitized.subtitles.length, BP_LIMITS.MAX_SUBTITLES);
  assert.equal(sanitized.subtitles[0].text.length, BP_LIMITS.SUBTITLE_TEXT_MAX);
  assert.equal(sanitized.mediaItems[0].url, '');
  assert.equal(sanitized.mediaItems[1].url, '');
  assert.equal(sanitized.mediaItems[2].url, '/assets/himalayan-dawn.jpg');
  assert.ok(sanitized.mediaItems[0].storagePath.startsWith('users/user_abc/'));
});

test('firebase-validation: sanitizes media docs and jobs cleanly', () => {
  const starter = createStarterProjects()[0];
  const mediaDoc = sanitizeMediaDocPayload('user_1', 'proj_1', starter.media[0]);
  assert.ok(mediaDoc.storagePath.startsWith('users/user_1/'));
  assert.ok(mediaDoc.sizeBytes <= BP_LIMITS.MAX_MEDIA_BYTES);

  const job = createJob({
    projectId: 'proj_1',
    kind: 'ai_tts',
    label: 'ऑडियो'.repeat(60),
    provider: 'gemini',
    idempotencyKey: 'short',
  });
  const sanitizedJob = sanitizeJobPayload('user_1', job);
  assert.equal(sanitizedJob.ownerId, 'user_1');
  assert.ok(sanitizedJob.label.length <= BP_LIMITS.JOB_LABEL_MAX);
  assert.ok(sanitizedJob.idempotencyKey.length >= BP_LIMITS.JOB_IDEM_MIN);
});

test('storage-adapter & validation: never auto-seeds demo projects and clamps trim range', () => {
  const adapter = new LocalBrowserAdapter();
  assert.deepEqual(adapter.loadProjects(), []);

  const starter = createStarterProjects()[0];
  const inverted = {
    ...starter,
    edit: {
      ...starter.edit,
      trimStartSec: 25,
      trimEndSec: 5,
    },
  };
  const sanitized = sanitizeProjectPayload('user_1', inverted);
  assert.ok(sanitized.edit.trimEndSec >= sanitized.edit.trimStartSec);
});
