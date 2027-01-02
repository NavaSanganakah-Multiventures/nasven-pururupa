import assert from 'node:assert/strict';
import test from 'node:test';
import {
  InvalidRenderSubtitlesError,
  buildRenderOutputPath,
  canRenderJyotishProject,
  deriveRenderJobId,
  isStaleRenderJob,
  parseRenderSubtitles,
  renderMediaKindFromMimeOrName,
} from './render-jobs';

test('render job id: deterministic from idempotency key', () => {
  const a = deriveRenderJobId('idem_render_mp4_demo_ab12cd34');
  const b = deriveRenderJobId('idem_render_mp4_demo_ab12cd34');
  const c = deriveRenderJobId('idem_render_mp4_demo_zz99yy88');
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^job_[a-f0-9]{20}$/);
});

test('render output path is owner-scoped', () => {
  assert.equal(
    buildRenderOutputPath('user_a', 'proj_1', 'job_x'),
    'users/user_a/outputs/proj_1/job_x.mp4'
  );
});

test('render subtitles: parse, clamps times/text, drops empty and malformed entries', () => {
  const raw = JSON.stringify([
    { id: 'c1', startSec: 0, endSec: 2.5, text: ' नमस्ते पंचांग ' },
    { startSec: -5, endSec: 99999, text: 'दूसरी पंक्ति' },
    { startSec: 10, endSec: 9, text: 'समय ठीक होगा' },
    { startSec: 3, endSec: 4, text: '   ' },
    'garbage',
    { startSec: 'x', text: 'y'.repeat(900) },
  ]);
  const cues = parseRenderSubtitles(raw);
  assert.equal(cues.length, 4);
  assert.equal(cues[0].text, 'नमस्ते पंचांग');
  assert.equal(cues[0].endSec, 2.5);
  assert.equal(cues[1].startSec, 0);
  assert.equal(cues[1].endSec, 7200);
  assert.equal(cues[2].endSec, 11);
  assert.equal(cues[3].text.length, 400);

  assert.deepEqual(parseRenderSubtitles(''), []);
  assert.deepEqual(parseRenderSubtitles(undefined), []);
  assert.throws(() => parseRenderSubtitles('{not json'), InvalidRenderSubtitlesError);
  assert.throws(() => parseRenderSubtitles('{"text":"x"}'), InvalidRenderSubtitlesError);
});

test('render subtitles: caps at 200 cues', () => {
  const raw = JSON.stringify(
    Array.from({ length: 250 }, (_, i) => ({ startSec: i, endSec: i + 1, text: `cue ${i}` }))
  );
  assert.equal(parseRenderSubtitles(raw).length, 200);
});

test('render approval gate: jyotish projects require approved, generic projects pass', () => {
  assert.deepEqual(canRenderJyotishProject({}), { ok: true });
  assert.deepEqual(canRenderJyotishProject({ jyotishTemplateId: '' }), { ok: true });
  assert.deepEqual(canRenderJyotishProject({ jyotishTemplateId: 'dainik-panchang', approvalStatus: 'approved' }), { ok: true });
  assert.equal(canRenderJyotishProject({ jyotishTemplateId: 'dainik-panchang', approvalStatus: 'draft' }).ok, false);
  assert.equal(canRenderJyotishProject({ jyotishTemplateId: 'dainik-panchang', approvalStatus: 'pending_approval' }).ok, false);
  assert.equal(canRenderJyotishProject({ jyotishTemplateId: 'dainik-panchang' }).ok, false);
});

test('render stale recovery: old queued/running jobs are stale, fresh and terminal jobs are not', () => {
  const now = Date.parse('2027-01-02T12:00:00.000Z');
  const old = new Date(now - 11 * 60 * 1000).toISOString();
  const fresh = new Date(now - 60 * 1000).toISOString();
  assert.equal(isStaleRenderJob({ status: 'running', heartbeatAt: old, nowMs: now }), true);
  assert.equal(isStaleRenderJob({ status: 'queued', updatedAtMs: now - 11 * 60 * 1000, nowMs: now }), true);
  assert.equal(isStaleRenderJob({ status: 'running', heartbeatAt: fresh, nowMs: now }), false);
  assert.equal(isStaleRenderJob({ status: 'running', heartbeatAt: old, updatedAtMs: now - 1000, nowMs: now }), false);
  assert.equal(isStaleRenderJob({ status: 'completed', heartbeatAt: old, nowMs: now }), false);
  assert.equal(isStaleRenderJob({ status: 'failed', heartbeatAt: old, nowMs: now }), false);
});

test('render media kind: from mime first, extension fallback', () => {
  assert.equal(renderMediaKindFromMimeOrName('image/png', 'x.bin'), 'image');
  assert.equal(renderMediaKindFromMimeOrName('video/mp4', 'x.bin'), 'video');
  assert.equal(renderMediaKindFromMimeOrName('', 'clip.MP4'), 'video');
  assert.equal(renderMediaKindFromMimeOrName('application/octet-stream', 'photo.webp'), 'image');
  assert.equal(renderMediaKindFromMimeOrName('audio/mpeg', 'song.mp3'), null);
  assert.equal(renderMediaKindFromMimeOrName('', 'noext'), null);
});
