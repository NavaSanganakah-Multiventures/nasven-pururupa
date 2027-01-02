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
  assert.equal(toSafeFirestoreId('proj_himalayan_1'), 'proj_himalayan_1');
  assert.notEqual(toSafeFirestoreId('user/one'), toSafeFirestoreId('user?one'));
  const longPrefix = 'u'.repeat(BP_LIMITS.ID_MAX + 5);
  assert.notEqual(toSafeFirestoreId(`${longPrefix}a`), toSafeFirestoreId(`${longPrefix}b`));
  assert.equal(isValidFirestoreId(toSafeFirestoreId(`${longPrefix}a`)), true);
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
  assert.equal(sanitized.mediaItems[2].url, '');
  assert.equal(sanitized.isDemo, false);
  assert.ok(sanitized.mediaItems[0].storagePath.startsWith('users/user_abc/'));
});

test('firebase-validation: enforces https-only URLs, blocks traversal, and handles malformed arrays/nulls', () => {
  const starter = createStarterProjects()[0];
  const hostile = {
    ...starter,
    isDemo: true,
    media: [
      { ...starter.media[0], id: 'https_ok', url: 'https://pururupa.nasven.com/media/clip.mp4' },
      { ...starter.media[0], id: 'js_bad', url: 'JAVASCRIPT:alert(1)' },
      { ...starter.media[0], id: 'vb_bad', url: 'vbscript:msgbox(1)' },
      { ...starter.media[0], id: 'blob_upper', url: ' BLOB:https://pururupa.nasven.com/id' },
      { ...starter.media[0], id: 'data_upper', url: 'DATA:image/svg+xml;base64,AAAA' },
      { ...starter.media[0], id: 'http_bad', url: 'http://example.com/file.mp4' },
      { ...starter.media[0], id: 'trav_bad', storagePath: 'users/user_1/../user_2/secret.mp4' },
      { ...starter.media[0], id: 'enc_trav', storagePath: 'users/user_1/%2e%2e/user_2/secret.mp4' },
      null,
    ],
    subtitles: [null, { id: 'ok_cue', startSec: 0, endSec: 2, text: 'hello' }],
  } as unknown as typeof starter;

  const sanitized = sanitizeProjectPayload('user_1', hostile);
  assert.equal(sanitized.isDemo, false);
  assert.equal(sanitized.mediaItems.length, 8);
  assert.equal(sanitized.mediaItems[0].url, 'https://pururupa.nasven.com/media/clip.mp4');
  assert.equal(sanitized.mediaItems[1].url, '');
  assert.equal(sanitized.mediaItems[2].url, '');
  assert.equal(sanitized.mediaItems[3].url, '');
  assert.equal(sanitized.mediaItems[4].url, '');
  assert.equal(sanitized.mediaItems[5].url, '');
  assert.equal(sanitized.mediaItems[6].storagePath, 'users/user_1/local/trav_bad');
  assert.equal(sanitized.mediaItems[7].storagePath, 'users/user_1/local/enc_trav');
  assert.equal(sanitized.subtitles.length, 1);

  const nonArray = sanitizeProjectPayload('user_1', {
    ...starter,
    media: 'not-an-array',
    subtitles: 'not-an-array',
  } as unknown as typeof starter);
  assert.deepEqual(nonArray.mediaItems, []);
  assert.deepEqual(nonArray.subtitles, []);

  const mediaDoc = sanitizeMediaDocPayload('user_1', 'proj_1', {
    ...starter.media[0],
    id: 'trav_doc',
    storagePath: 'users/user_1/../other/file.mp4',
  });
  assert.equal(mediaDoc.storagePath, 'users/user_1/local/trav_doc');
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

test('firebase-validation: jyotish template/approval fields sanitize fail-closed', () => {
  const starter = createStarterProjects()[0];

  const valid = sanitizeProjectPayload('user_1', {
    ...starter,
    jyotishTemplateId: 'dainik-panchang',
    jyotishSourceCitation: '14 जनवरी 2027, वाराणसी पंचांग स्रोत',
    approvalStatus: 'approved',
    approvalNote: 'स्रोत सत्यापित किया गया।',
    approvedAt: '2027-01-01T10:00:00.000Z',
  });
  assert.equal(valid.jyotishTemplateId, 'dainik-panchang');
  assert.equal(valid.jyotishSourceCitation, '14 जनवरी 2027, वाराणसी पंचांग स्रोत');
  assert.equal(valid.approvalStatus, 'approved');
  assert.equal(valid.approvalNote, 'स्रोत सत्यापित किया गया।');
  assert.equal(valid.approvedAt, '2027-01-01T10:00:00.000Z');

  // अमान्य template id → खाली; approval fields भी खाली हो जाती हैं।
  const bogus = sanitizeProjectPayload('user_1', {
    ...starter,
    jyotishTemplateId: 'kundli-2027' as unknown as typeof starter.jyotishTemplateId,
    jyotishSourceCitation: 'क'.repeat(700),
    approvalStatus: 'approved',
    approvedAt: '2027-01-01T10:00:00.000Z',
  });
  assert.equal(bogus.jyotishTemplateId, '');
  assert.equal(bogus.approvalStatus, '');
  assert.equal(bogus.approvedAt, '');
  assert.equal(bogus.jyotishSourceCitation.length, 500);

  // वैध template + अमान्य approval → draft; pending पर approvedAt नहीं रहता।
  const pending = sanitizeProjectPayload('user_1', {
    ...starter,
    jyotishTemplateId: 'grah-bhava-shiksha',
    approvalStatus: 'bogus-status' as unknown as NonNullable<typeof starter.approvalStatus>,
    approvedAt: '2027-01-01T10:00:00.000Z',
  });
  assert.equal(pending.approvalStatus, 'draft');
  assert.equal(pending.approvedAt, '');

  // अपर्याप्त स्रोत पर pending/approved → draft (अनुमोदन अपरिवर्तनीयता)।
  const shortSource = sanitizeProjectPayload('user_1', {
    ...starter,
    jyotishTemplateId: 'dainik-panchang',
    jyotishSourceCitation: 'पंचांग',
    approvalStatus: 'approved',
    approvedAt: '2027-01-01T10:00:00.000Z',
  });
  assert.equal(shortSource.approvalStatus, 'draft');
  assert.equal(shortSource.approvedAt, '');

  // सामान्य (बिना template) project पर jyotish क्षेत्र खाली रहते हैं।
  const generic = sanitizeProjectPayload('user_1', starter);
  assert.equal(generic.jyotishTemplateId, '');
  assert.equal(generic.approvalStatus, '');
  assert.equal(generic.jyotishSourceCitation, '');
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
