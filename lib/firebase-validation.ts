import type {
  AspectRatio,
  ConsentEvent,
  Locale,
  MediaAsset,
  ProcessingJob,
  Project,
  SubtitleCue,
  ThemeMode,
  UserPreferences,
} from './types';
import {
  hasValidJyotishSource,
  isJyotishApprovalStatus,
  isJyotishTemplateId,
} from './jyotish-templates';

// Constants synchronized verbatim with firebase-blueprint.json and firestore.rules
export const BP_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MIN: 1,
  ID_MAX: 128,
  DISPLAY_NAME_MIN: 1,
  DISPLAY_NAME_MAX: 100,
  CONSENT_VERSION_MIN: 1,
  CONSENT_VERSION_MAX: 32,
  CONSENT_SOURCE_MIN: 1,
  CONSENT_SOURCE_MAX: 64,
  PROJECT_TITLE_MIN: 1,
  PROJECT_TITLE_MAX: 120,
  PROJECT_DESC_MAX: 500,
  MAX_DURATION_SEC: 7200,
  MAX_SUBTITLES: 200,
  SUBTITLE_TEXT_MAX: 400,
  MEDIA_NAME_MIN: 1,
  MEDIA_NAME_MAX: 180,
  MIME_TYPE_MIN: 3,
  MIME_TYPE_MAX: 100,
  MAX_MEDIA_BYTES: 52428800,
  STORAGE_PATH_MAX: 512,
  JOB_LABEL_MAX: 160,
  JOB_IDEM_MIN: 8,
  JOB_IDEM_MAX: 128,
  JOB_PROVIDER_MAX: 64,
  JOB_ERROR_MAX: 500,
  JOB_MAX_ATTEMPTS: 5,
} as const;

export const ALLOWED_ASPECT_RATIOS: readonly AspectRatio[] = ['16:9', '9:16', '1:1', '4:3'];
export const ALLOWED_LOCALES: readonly Locale[] = ['hi', 'en'];
export const ALLOWED_THEMES: readonly ThemeMode[] = ['light', 'dark'];
export const ALLOWED_PROJECT_STATUSES = ['draft', 'archived'] as const;
export const ALLOWED_MEDIA_KINDS = ['image', 'video', 'audio', 'subtitle'] as const;
export const ALLOWED_JOB_KINDS = [
  'export_image',
  'export_subtitles',
  'export_project',
  'ai_assist',
  'ai_tts',
  'ai_transcribe',
  'extract_content',
  'render_mp4',
] as const;
export const ALLOWED_JOB_STATUSES = ['queued', 'running', 'completed', 'failed', 'cancelled'] as const;

export function isValidFirestoreId(id: string): boolean {
  return (
    typeof id === 'string' &&
    id.length >= BP_LIMITS.ID_MIN &&
    id.length <= BP_LIMITS.ID_MAX &&
    BP_LIMITS.ID_PATTERN.test(id)
  );
}

function hashIdSuffix(input: string): string {
  // Dual-seed 32-bit FNV-1a (pure JS, browser/edge/Node safe) for collision-resistant ID suffixes.
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0'));
}

/**
 * Produces a deterministic, collision-resistant Firestore-safe document ID matching ^[a-zA-Z0-9_-]+$.
 */
export function toSafeFirestoreId(raw: string, fallbackPrefix = 'item'): string {
  if (isValidFirestoreId(raw)) {
    return raw;
  }
  const source = typeof raw === 'string' && raw.length > 0 ? raw : `${fallbackPrefix}_${Date.now()}`;
  const suffix = hashIdSuffix(source);
  const cleanedBase = source.replace(/[^a-zA-Z0-9_-]/g, '_');
  const maxBaseLen = BP_LIMITS.ID_MAX - suffix.length - 1;
  const trimmedBase = (cleanedBase || fallbackPrefix).slice(0, maxBaseLen);
  const candidate = `${trimmedBase}_${suffix}`;
  return BP_LIMITS.ID_PATTERN.test(candidate) ? candidate : `${fallbackPrefix}_${suffix}`;
}

function clampString(val: string | undefined | null, maxLen: number, fallback = ''): string {
  const base = typeof val === 'string' ? val.trim() : fallback;
  return base.slice(0, maxLen);
}

function clampNumber(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export interface SanitizedUserProfileData {
  ownerId: string;
  displayName: string;
  locale: Locale;
  theme: ThemeMode;
  marketingConsent: boolean;
  consentVersion: string;
  aiRightsConfirmed: boolean;
}

export function sanitizeUserProfilePayload(
  uid: string,
  prefs: UserPreferences
): SanitizedUserProfileData {
  const displayName =
    clampString(prefs.displayName, BP_LIMITS.DISPLAY_NAME_MAX) || 'पुरुरूपा उपयोगकर्ता';
  const locale: Locale = ALLOWED_LOCALES.includes(prefs.locale) ? prefs.locale : 'hi';
  const theme: ThemeMode = ALLOWED_THEMES.includes(prefs.theme) ? prefs.theme : 'light';
  const consentVersion =
    clampString(prefs.consentVersion, BP_LIMITS.CONSENT_VERSION_MAX) || '2026-12-v1';

  return {
    ownerId: uid,
    displayName,
    locale,
    theme,
    marketingConsent: Boolean(prefs.marketingConsent),
    consentVersion,
    aiRightsConfirmed: Boolean(prefs.aiRightsConfirmed),
  };
}

export interface SanitizedConsentEventData {
  ownerId: string;
  granted: boolean;
  consentVersion: string;
  source: string;
}

export function sanitizeConsentEventPayload(
  uid: string,
  event: Pick<ConsentEvent, 'granted' | 'consentVersion' | 'source'>
): SanitizedConsentEventData {
  return {
    ownerId: uid,
    granted: Boolean(event.granted),
    consentVersion:
      clampString(event.consentVersion, BP_LIMITS.CONSENT_VERSION_MAX) || '2026-12-v1',
    source: clampString(event.source, BP_LIMITS.CONSENT_SOURCE_MAX) || 'account_preferences',
  };
}

export interface SanitizedMediaMeta {
  id: string;
  name: string;
  kind: 'image' | 'video' | 'audio' | 'subtitle';
  mimeType: string;
  sizeBytes: number;
  url: string;
  localBlobKey: string;
  storagePath: string;
  durationSec: number;
  source: 'bundled_sample' | 'user_upload' | 'ai_generated';
}

export interface SanitizedProjectData {
  ownerId: string;
  title: string;
  description: string;
  aspectRatio: AspectRatio;
  durationSec: number;
  status: 'draft' | 'archived';
  isDemo: boolean;
  revision: number;
  jyotishTemplateId: string;
  jyotishSourceCitation: string;
  approvalStatus: string;
  approvalNote: string;
  approvedAt: string;
  activeMediaId: string;
  activeAudioId: string;
  subtitles: SubtitleCue[];
  edit: Project['edit'];
  audio: Project['audio'];
  mediaItems: SanitizedMediaMeta[];
}

function sanitizeMediaUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > BP_LIMITS.STORAGE_PATH_MAX) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    return trimmed;
  } catch {
    return '';
  }
}

function sanitizeStoragePath(rawPath: unknown, uid: string, fallbackAssetId: string): string {
  if (typeof rawPath === 'string') {
    const trimmed = rawPath.trim();
    const hasTraversal =
      trimmed.includes('\\') ||
      trimmed.includes('\0') ||
      /%2e/i.test(trimmed) ||
      trimmed.split('/').some((seg) => seg === '..');
    if (
      !hasTraversal &&
      trimmed.startsWith(`users/${uid}/`) &&
      trimmed.length <= BP_LIMITS.STORAGE_PATH_MAX
    ) {
      return trimmed;
    }
  }
  return `users/${uid}/local/${fallbackAssetId}`;
}

export function sanitizeProjectPayload(uid: string, project: Project): SanitizedProjectData {
  const safeProject = project && typeof project === 'object' ? project : ({} as Project);
  const title = clampString(safeProject.title, BP_LIMITS.PROJECT_TITLE_MAX) || 'नया प्रोजेक्ट';
  const description = clampString(safeProject.description, BP_LIMITS.PROJECT_DESC_MAX);
  const aspectRatio: AspectRatio = ALLOWED_ASPECT_RATIOS.includes(safeProject.aspectRatio)
    ? safeProject.aspectRatio
    : '16:9';
  const rawEdit = safeProject.edit && typeof safeProject.edit === 'object' ? safeProject.edit : undefined;
  const rawAudio = safeProject.audio && typeof safeProject.audio === 'object' ? safeProject.audio : undefined;
  const rawDuration = (rawEdit?.trimEndSec ?? 10) - (rawEdit?.trimStartSec ?? 0);
  const durationSec = clampNumber(rawDuration, 0, BP_LIMITS.MAX_DURATION_SEC, 10);
  const status = safeProject.status === 'archived' ? 'archived' : 'draft';

  // Cap subtitles to keep Firestore docs strictly bounded & well below 1MB
  const rawSubtitles = Array.isArray(safeProject.subtitles) ? safeProject.subtitles : [];
  const subtitles: SubtitleCue[] = rawSubtitles
    .slice(0, BP_LIMITS.MAX_SUBTITLES)
    .filter((cue): cue is SubtitleCue => Boolean(cue && typeof cue === 'object'))
    .map((cue, idx) => {
      const startSec = clampNumber(cue.startSec, 0, BP_LIMITS.MAX_DURATION_SEC, idx * 3);
      const endSec = clampNumber(cue.endSec, startSec, BP_LIMITS.MAX_DURATION_SEC, startSec + 3);
      return {
        id: toSafeFirestoreId(typeof cue.id === 'string' && cue.id ? cue.id : `cue_${idx}`, 'cue'),
        startSec,
        endSec,
        text: clampString(cue.text, BP_LIMITS.SUBTITLE_TEXT_MAX),
      };
    });

  // Never store transient blob:/data:/javascript:/vbscript:/http: URLs inside Firestore; https: only.
  const rawMedia = Array.isArray(safeProject.media) ? safeProject.media : [];
  const mediaItems: SanitizedMediaMeta[] = rawMedia
    .slice(0, 50)
    .filter((m): m is MediaAsset => Boolean(m && typeof m === 'object'))
    .map((m, idx) => {
      const safeId = toSafeFirestoreId(typeof m.id === 'string' && m.id ? m.id : `asset_${idx}`, 'asset');
      const safeUrl = sanitizeMediaUrl(m.url);
      const safePath = sanitizeStoragePath(m.storagePath, uid, safeId);

      return {
        id: safeId,
        name: clampString(m.name, BP_LIMITS.MEDIA_NAME_MAX) || 'media-file',
        kind: ALLOWED_MEDIA_KINDS.includes(m.kind) ? m.kind : 'image',
        mimeType: clampString(m.mimeType, BP_LIMITS.MIME_TYPE_MAX) || 'application/octet-stream',
        sizeBytes: Math.round(clampNumber(m.sizeBytes, 1, BP_LIMITS.MAX_MEDIA_BYTES, 1024)),
        url: safeUrl,
        localBlobKey: clampString(m.localBlobKey, BP_LIMITS.ID_MAX),
        storagePath: safePath,
        durationSec: clampNumber(m.durationSec, 0, BP_LIMITS.MAX_DURATION_SEC, 0),
        source:
          m.source === 'user_upload' || m.source === 'ai_generated' ? m.source : 'bundled_sample',
      };
    });

  const trimStartSec = clampNumber(rawEdit?.trimStartSec ?? 0, 0, BP_LIMITS.MAX_DURATION_SEC, 0);
  const trimEndSec = clampNumber(
    rawEdit?.trimEndSec ?? 10,
    trimStartSec,
    BP_LIMITS.MAX_DURATION_SEC,
    Math.max(trimStartSec, 10)
  );
  const edit: Project['edit'] = {
    aspectRatio:
      rawEdit?.aspectRatio && ALLOWED_ASPECT_RATIOS.includes(rawEdit.aspectRatio)
        ? rawEdit.aspectRatio
        : aspectRatio,
    zoom: clampNumber(rawEdit?.zoom ?? 1, 1, 2.5, 1),
    panX: clampNumber(rawEdit?.panX ?? 0, -50, 50, 0),
    panY: clampNumber(rawEdit?.panY ?? 0, -50, 50, 0),
    brightness: clampNumber(rawEdit?.brightness ?? 100, 50, 150, 100),
    contrast: clampNumber(rawEdit?.contrast ?? 100, 50, 150, 100),
    saturation: clampNumber(rawEdit?.saturation ?? 100, 0, 200, 100),
    trimStartSec,
    trimEndSec,
    outputWidth: Math.round(clampNumber(rawEdit?.outputWidth ?? 1280, 320, 3840, 1280)),
  };

  const audio: Project['audio'] = {
    volume: clampNumber(rawAudio?.volume ?? 100, 0, 200, 100),
    muted: Boolean(rawAudio?.muted),
    highPassCleanup: Boolean(rawAudio?.highPassCleanup),
    voiceBoost: Boolean(rawAudio?.voiceBoost),
  };

  // ज्योतिष studio क्षेत्र: अमान्य template id खाली हो जाता है;
  // template हो तो अनुमोदन स्थिति डिफ़ॉल्ट `draft`, वरना खाली।
  const jyotishTemplateId =
    typeof safeProject.jyotishTemplateId === 'string' && isJyotishTemplateId(safeProject.jyotishTemplateId)
      ? safeProject.jyotishTemplateId
      : '';
  const jyotishSourceCitation = clampString(safeProject.jyotishSourceCitation, 500);
  const requestedApprovalStatus = jyotishTemplateId
    ? isJyotishApprovalStatus(safeProject.approvalStatus)
      ? safeProject.approvalStatus
      : 'draft'
    : '';
  // अपरिवर्तनीयता: pending/approved तभी जब वैध शास्त्रीय स्रोत दर्ज हो;
  // अन्यथा सुरक्षित रूप से draft पर गिरें (rules भी यही लागू करती हैं)।
  const approvalStatus =
    (requestedApprovalStatus === 'pending_approval' || requestedApprovalStatus === 'approved') &&
    !hasValidJyotishSource(jyotishSourceCitation)
      ? 'draft'
      : requestedApprovalStatus;
  const approvedAt =
    approvalStatus === 'approved' && typeof safeProject.approvedAt === 'string'
      ? clampString(safeProject.approvedAt, 64)
      : '';

  return {
    ownerId: uid,
    title,
    description,
    aspectRatio,
    durationSec,
    status,
    isDemo: false,
    revision: Math.max(1, Math.round(clampNumber(safeProject.revision ?? 1, 1, 1000000, 1))),
    jyotishTemplateId,
    jyotishSourceCitation,
    approvalStatus,
    approvalNote: clampString(safeProject.approvalNote, 500),
    approvedAt,
    activeMediaId: clampString(safeProject.activeMediaId, BP_LIMITS.ID_MAX),
    activeAudioId: clampString(safeProject.activeAudioId, BP_LIMITS.ID_MAX),
    subtitles,
    edit,
    audio,
    mediaItems,
  };
}

export interface SanitizedMediaDocData {
  ownerId: string;
  projectId: string;
  name: string;
  kind: 'image' | 'video' | 'audio' | 'subtitle';
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  durationSec: number;
}

export function sanitizeMediaDocPayload(
  uid: string,
  projectId: string,
  asset: MediaAsset
): SanitizedMediaDocData {
  const safeAsset = asset && typeof asset === 'object' ? asset : ({} as MediaAsset);
  const safeAssetId = toSafeFirestoreId(
    typeof safeAsset.id === 'string' && safeAsset.id ? safeAsset.id : 'asset',
    'asset'
  );
  const storagePath = sanitizeStoragePath(safeAsset.storagePath, uid, safeAssetId);

  return {
    ownerId: uid,
    projectId: toSafeFirestoreId(typeof projectId === 'string' ? projectId : '', 'proj'),
    name: clampString(safeAsset.name, BP_LIMITS.MEDIA_NAME_MAX) || 'media-file',
    kind: ALLOWED_MEDIA_KINDS.includes(safeAsset.kind) ? safeAsset.kind : 'image',
    mimeType: clampString(safeAsset.mimeType, BP_LIMITS.MIME_TYPE_MAX) || 'application/octet-stream',
    sizeBytes: Math.round(clampNumber(safeAsset.sizeBytes, 1, BP_LIMITS.MAX_MEDIA_BYTES, 1024)),
    storagePath,
    durationSec: clampNumber(safeAsset.durationSec, 0, BP_LIMITS.MAX_DURATION_SEC, 0),
  };
}

export interface SanitizedJobData {
  ownerId: string;
  projectId: string;
  kind: ProcessingJob['kind'];
  label: string;
  status: ProcessingJob['status'];
  progress: number;
  idempotencyKey: string;
  provider: string;
  attempts: number;
  errorMessage: string;
  outputPath: string;
  heartbeatAt: string;
  costReservationMs: number;
}

export function sanitizeJobPayload(uid: string, job: ProcessingJob): SanitizedJobData {
  const rawIdem = clampString(job.idempotencyKey, BP_LIMITS.JOB_IDEM_MAX);
  const idempotencyKey =
    rawIdem.length >= BP_LIMITS.JOB_IDEM_MIN ? rawIdem : `idem_job_${Date.now()}`;

  const rawOutputPath = typeof job.outputPath === 'string' ? job.outputPath.trim() : '';
  const outputPath =
    rawOutputPath.length <= BP_LIMITS.STORAGE_PATH_MAX &&
    rawOutputPath.startsWith(`users/${uid}/`) &&
    !rawOutputPath.includes('..') &&
    !rawOutputPath.includes('\\')
      ? rawOutputPath
      : '';

  return {
    ownerId: uid,
    projectId: clampString(job.projectId, BP_LIMITS.ID_MAX) || 'local',
    kind: ALLOWED_JOB_KINDS.includes(job.kind) ? job.kind : 'export_project',
    label: clampString(job.label, BP_LIMITS.JOB_LABEL_MAX) || 'प्रोसेसिंग कार्य',
    status: ALLOWED_JOB_STATUSES.includes(job.status) ? job.status : 'queued',
    progress: Math.round(clampNumber(job.progress, 0, 100, 0)),
    idempotencyKey,
    provider: clampString(job.provider, BP_LIMITS.JOB_PROVIDER_MAX) || 'browser',
    attempts: Math.round(clampNumber(job.attempts, 0, BP_LIMITS.JOB_MAX_ATTEMPTS, 0)),
    errorMessage: clampString(job.errorMessage, BP_LIMITS.JOB_ERROR_MAX),
    outputPath,
    heartbeatAt: clampString(
      typeof job.heartbeatAt === 'string' ? job.heartbeatAt : undefined,
      64
    ),
    costReservationMs: Math.round(clampNumber(job.costReservationMs ?? 0, 0, 3_600_000, 0)),
  };
}
