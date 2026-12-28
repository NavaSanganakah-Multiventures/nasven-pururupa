import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCuesFromTranscript,
  exportSrt,
  exportVtt,
  findActiveCue,
  formatTimecode,
  parseSubtitles,
} from './subtitles';
import {
  canRetryJob,
  canTransition,
  createJob,
  findExistingIdempotentJob,
  generateIdempotencyKey,
  MAX_JOB_ATTEMPTS,
  transitionJob,
} from './jobs';
import {
  clampTrimRange,
  computeCropRect,
  validateUploadFile,
  MAX_UPLOAD_BYTES,
} from './media-validation';
import {
  CONSENT_VERSION,
  createDefaultPreferences,
  exportAccountDataJson,
  updateMarketingConsent,
} from './consent';
import { redactSecrets } from './redact';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from './history';
import { validateOIDCConfig } from './adapters/oidc-adapter';
import { UI_STRINGS } from './i18n';

test('subtitles: SRT/VTT export, roundtrip parse, and active cue lookup', () => {
  const cues = [
    { id: '1', startSec: 0, endSec: 3.5, text: 'नमस्ते पुरुरूपा' },
    { id: '2', startSec: 4, endSec: 8.25, text: 'यह परीक्षण सबटाइटल है।' },
  ];
  const srt = exportSrt(cues);
  assert.match(srt, /00:00:00,000 --> 00:00:03,500/);
  const parsedSrt = parseSubtitles(srt);
  assert.equal(parsedSrt.length, 2);
  assert.equal(parsedSrt[1].text, 'यह परीक्षण सबटाइटल है।');

  const vtt = exportVtt(cues);
  assert.ok(vtt.startsWith('WEBVTT'));
  assert.equal(parseSubtitles(vtt).length, 2);

  assert.equal(findActiveCue(cues, 2.1)?.id, '1');
  assert.equal(findActiveCue(cues, 3.8), null);
  assert.equal(formatTimecode(65.5), '01:05.50');
});

test('subtitles: builds timed cues from raw transcript', () => {
  const cues = buildCuesFromTranscript('पहला वाक्य। दूसरा वाक्य! तीसरा वाक्य?', 12);
  assert.equal(cues.length, 3);
  assert.equal(cues[0].startSec, 0);
  assert.equal(cues[2].endSec, 12);
});

test('jobs: enforces valid transitions, idempotency, and retry cap', () => {
  assert.equal(canTransition('queued', 'running'), true);
  assert.equal(canTransition('completed', 'running'), false);

  const key = generateIdempotencyKey('ai_tts', 'proj_1', 'नमस्ते दुनिया');
  let job = createJob({
    projectId: 'proj_1',
    kind: 'ai_tts',
    label: 'TTS',
    provider: 'gemini',
    idempotencyKey: key,
  });
  assert.equal(findExistingIdempotentJob([job], key)?.id, job.id);

  job = transitionJob(job, 'running', { progress: 40 });
  assert.equal(job.attempts, 1);

  job = transitionJob(job, 'failed', { errorMessage: 'नेटवर्क त्रुटि' });
  assert.equal(canRetryJob(job), true);

  for (let i = 1; i < MAX_JOB_ATTEMPTS; i++) {
    job = transitionJob(job, 'queued');
    job = transitionJob(job, 'running');
    job = transitionJob(job, 'failed', { errorMessage: 'पुनः विफल' });
  }
  assert.equal(canRetryJob(job), false);
  assert.throws(() => transitionJob(job, 'queued'));
});

test('media-validation: blocks oversized and invalid MIME uploads', () => {
  const okImg = validateUploadFile({ name: 'test.png', size: 1024, type: 'image/png' });
  assert.equal(okImg.ok, true);
  if (okImg.ok) assert.equal(okImg.kind, 'image');

  const okSrt = validateUploadFile({ name: 'captions.srt', size: 256, type: '' });
  assert.equal(okSrt.ok, true);
  if (okSrt.ok) assert.equal(okSrt.kind, 'subtitle');

  const tooBig = validateUploadFile({
    name: 'huge.mp4',
    size: MAX_UPLOAD_BYTES + 1,
    type: 'video/mp4',
  });
  assert.equal(tooBig.ok, false);

  const badType = validateUploadFile({ name: 'script.exe', size: 512, type: 'application/octet-stream' });
  assert.equal(badType.ok, false);
});

test('media-validation: crop rect and trim range clamping', () => {
  const crop = computeCropRect({
    sourceWidth: 1600,
    sourceHeight: 900,
    targetRatio: '1:1',
    zoom: 1,
    panX: 0,
    panY: 0,
  });
  assert.equal(crop.sw, 900);
  assert.equal(crop.sh, 900);
  assert.equal(crop.sx, 350);

  const trim = clampTrimRange(-2, 20, 12);
  assert.deepEqual(trim, { trimStartSec: 0, trimEndSec: 12 });
});

test('consent: marketing opt-in starts unchecked, tracks version, withdrawal, and exports', () => {
  let prefs = createDefaultPreferences();
  assert.equal(prefs.marketingConsent, false);
  assert.equal(prefs.theme, 'light');
  assert.equal(prefs.consentVersion, CONSENT_VERSION);

  prefs = updateMarketingConsent(prefs, true, 'settings');
  assert.equal(prefs.marketingConsent, true);
  assert.equal(prefs.consentHistory.length, 1);
  assert.equal(prefs.consentHistory[0].granted, true);
  assert.ok(prefs.consentUpdatedAt);

  prefs = updateMarketingConsent(prefs, false, 'unsubscribe');
  assert.equal(prefs.marketingConsent, false);
  assert.equal(prefs.consentHistory.length, 2);
  assert.equal(prefs.consentHistory[0].granted, false);

  const exported = JSON.parse(
    exportAccountDataJson({ preferences: prefs, projects: [], jobs: [] })
  );
  assert.equal(exported.product, 'NASVEN Pururupa');
  assert.equal(exported.preferences.marketingConsent, false);
});

test('redact: masks API keys and bearer tokens from error strings', () => {
  const sample = 'Error with AIzaSyDUMMYKEY1234567890ABCDEFGHIJ and Bearer secret_token_123456789';
  const clean = redactSecrets(sample);
  assert.ok(!clean.includes('AIzaSyDUMMYKEY'));
  assert.ok(!clean.includes('secret_token_123456789'));
  assert.ok(clean.includes('[REDACTED]'));
});

test('history: undo/redo stack transitions accurately', () => {
  let h = createHistory(1);
  assert.equal(canUndo(h), false);
  h = pushHistory(h, 2);
  h = pushHistory(h, 3);
  assert.equal(canUndo(h), true);
  h = undoHistory(h);
  assert.equal(h.present, 2);
  assert.equal(canRedo(h), true);
  h = redoHistory(h);
  assert.equal(h.present, 3);
  assert.equal(canRedo(h), false);
});

test('oidc-adapter: enforces HTTPS issuer and complete configuration', () => {
  const badHttp = validateOIDCConfig({
    issuerUrl: 'http://accounts.example.com',
    clientId: 'cli_1',
    redirectUri: 'https://pururupa.nasven.com/cb',
  });
  assert.equal(badHttp.ok, false);

  const okCfg = validateOIDCConfig({
    issuerUrl: 'https://accounts.nasven.com',
    clientId: 'pururupa_web',
    redirectUri: 'https://pururupa.nasven.com/api/auth/callback',
  });
  assert.equal(okCfg.ok, true);
});

test('i18n: Hindi and English dictionaries contain identical keys', () => {
  const hiKeys = Object.keys(UI_STRINGS.hi).sort();
  const enKeys = Object.keys(UI_STRINGS.en).sort();
  assert.deepEqual(hiKeys, enKeys);
});
