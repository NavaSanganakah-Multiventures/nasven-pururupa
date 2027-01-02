import { createHash } from 'node:crypto';
import { toSafeFirestoreId } from './firebase-validation';
import type { SubtitleCue } from './types';

/**
 * MP4 render pipeline (slice-4 v1) — शुद्ध (pure) सहायक logic।
 *
 * प्रवाह: Studio (approved ज्योतिष project) → `/api/render/mp4`
 * (auth + paid gate + approval gate + bounded multipart) → Cloud Run
 * Python worker पर FFmpeg 1080×1920 रेंडर → MP4 bytes + server job
 * record (queued→running→completed/failed, heartbeat, cost reservation)।
 * Durable queue (Cloud Tasks) + GCS output अगले चरण में आएँगे;
 * job record का ढांचा अभी से वैसा ही है ताकि संक्रमण सहज हो।
 */

export const RENDER_CANVAS_WIDTH = 1080;
export const RENDER_CANVAS_HEIGHT = 1920;
// Sync v1 transport: Next.js → Cloud Run worker HTTP/1 request कुल ~31 MiB
// के भीतर रहना चाहिए (Cloud Run ingress सीमा 32 MiB); बड़े media के लिए
// Cloud Storage direct-path अगले चरण में आएगा।
export const RENDER_MAX_MEDIA_BYTES = 30 * 1024 * 1024;
export const RENDER_MAX_AUDIO_BYTES = 25 * 1024 * 1024;
export const RENDER_MAX_CONTENT_LENGTH = 31 * 1024 * 1024;
export const RENDER_MAX_DURATION_SEC = 180;
/** Shadow लागत आरक्षण का प्रारंभिक अनुमान (ms) — असली मीटरिंग worker समय से। */
export const RENDER_COST_RESERVATION_MS = 60_000;
export const RENDER_METERING_MODEL_ID = 'render-mp4-cpu-v1';

export class InvalidRenderSubtitlesError extends Error {
  constructor() {
    super('Invalid subtitles payload');
    this.name = 'InvalidRenderSubtitlesError';
  }
}

/** Idempotency key से deterministic job document id (created-once semantics)। */
export function deriveRenderJobId(idempotencyKey: string): string {
  const hash = createHash('sha256').update(idempotencyKey.trim()).digest('hex').slice(0, 20);
  return `job_${hash}`;
}

/** Owner-scoped cloud output path — भविष्य के GCS upload के लिए आरक्षित नामकरण। */
export function buildRenderOutputPath(ownerId: string, projectId: string, jobId: string): string {
  return `users/${ownerId}/outputs/${projectId}/${jobId}.mp4`;
}

const VIDEO_EXTENSIONS = new Set(['.mp4', '.mov', '.webm', '.mkv', '.m4v']);
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);

export function renderMediaKindFromMimeOrName(
  mimeType: string,
  fileName: string
): 'image' | 'video' | null {
  const mime = mimeType.trim().toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return null;
  const ext = fileName.slice(dot).toLowerCase();
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (VIDEO_EXTENSIONS.has(ext)) return 'video';
  return null;
}

/**
 * Render के लिए subtitles JSON को सख्ती से parse + clamp करता है।
 * अमान्य JSON / array-न-होने पर throw; malformed entries छूट जाती हैं,
 * समय 0..7200 clamp, पाठ 400 अक्षर तक, अधिकतम 200 cues।
 */
export function parseRenderSubtitles(raw: string | null | undefined): SubtitleCue[] {
  if (!raw || !raw.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new InvalidRenderSubtitlesError();
  }
  if (!Array.isArray(parsed)) throw new InvalidRenderSubtitlesError();

  const clampNum = (value: unknown, fallback: number): number => {
    const num = typeof value === 'number' ? value : Number.NaN;
    if (!Number.isFinite(num)) return fallback;
    return Math.max(0, Math.min(7200, num));
  };

  const cues: SubtitleCue[] = [];
  for (const [idx, entry] of parsed.slice(0, 200).entries()) {
    if (!entry || typeof entry !== 'object') continue;
    const record = entry as Record<string, unknown>;
    const text = typeof record.text === 'string' ? record.text.trim().slice(0, 400) : '';
    if (!text) continue;
    const startSec = clampNum(record.startSec, idx * 3);
    let endSec = clampNum(record.endSec, startSec + 3);
    if (endSec <= startSec) endSec = Math.min(7200, startSec + 1);
    cues.push({
      id: toSafeFirestoreId(typeof record.id === 'string' && record.id ? record.id : `cue_${idx}`, 'cue'),
      startSec,
      endSec,
      text,
    });
  }
  return cues;
}

/** queued/running job को कितने समय तक heartbeat-रहित रहने पर stale मानें। */
export const RENDER_STALE_HEARTBEAT_MS = 10 * 60 * 1000;
export const RENDER_MAX_ATTEMPTS = 5;

/**
 * Stale recovery निर्णय: queued/running job जिसकी अंतिम गतिविधि
 * (heartbeat या updatedAt) threshold से पुरानी है, उसे retry किया जा सकता है —
 * वरना deterministic idempotency key हमेशा के लिए block हो जाएगी
 * (process बीच में मरने की स्थिति)।
 */
export function isStaleRenderJob(args: {
  status: unknown;
  heartbeatAt?: unknown;
  updatedAtMs?: number;
  nowMs: number;
}): boolean {
  if (args.status !== 'queued' && args.status !== 'running') return false;
  const heartbeatMs =
    typeof args.heartbeatAt === 'string' ? Date.parse(args.heartbeatAt) : Number.NaN;
  const updatedMs = typeof args.updatedAtMs === 'number' ? args.updatedAtMs : Number.NaN;
  const lastMs = Math.max(
    Number.isFinite(heartbeatMs) ? heartbeatMs : 0,
    Number.isFinite(updatedMs) ? updatedMs : 0
  );
  return args.nowMs - lastMs > RENDER_STALE_HEARTBEAT_MS;
}

export type RenderGateDecision =
  | { ok: true }
  | { ok: false; code: 'JYOTISH_APPROVAL_REQUIRED' };

/**
 * ज्योतिष project केवल `approved` स्थिति में render होगा;
 * सामान्य (बिना template) project पर यह gate लागू नहीं।
 */
export function canRenderJyotishProject(project: {
  jyotishTemplateId?: unknown;
  approvalStatus?: unknown;
}): RenderGateDecision {
  const templateId = typeof project.jyotishTemplateId === 'string' ? project.jyotishTemplateId : '';
  if (!templateId) return { ok: true };
  return project.approvalStatus === 'approved'
    ? { ok: true }
    : { ok: false, code: 'JYOTISH_APPROVAL_REQUIRED' };
}
