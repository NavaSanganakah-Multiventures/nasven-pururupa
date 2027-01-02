import type { JyotishApprovalStatus, JyotishTemplateId } from './jyotish-templates';

export type AspectRatio = '16:9' | '9:16' | '1:1' | '4:3';
export type MediaKind = 'image' | 'video' | 'audio' | 'subtitle';
export type AuthMode = 'local' | 'self-hosted-firebase' | 'official-nasven-oidc';
export type ThemeMode = 'light' | 'dark';
export type Locale = 'hi' | 'en';

export interface MediaAsset {
  id: string;
  name: string;
  kind: MediaKind;
  mimeType: string;
  sizeBytes: number;
  url: string;
  localBlobKey?: string;
  storagePath?: string;
  durationSec: number;
  width?: number;
  height?: number;
  source: 'bundled_sample' | 'user_upload' | 'ai_generated';
  createdAt: string;
}

export interface SubtitleCue {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
}

export interface EditSettings {
  aspectRatio: AspectRatio;
  zoom: number; // 1.0 to 2.5
  panX: number; // -50 to 50 (%)
  panY: number; // -50 to 50 (%)
  brightness: number; // 50 to 150 (%)
  contrast: number; // 50 to 150 (%)
  saturation: number; // 0 to 200 (%)
  trimStartSec: number;
  trimEndSec: number;
  outputWidth: number;
}

export interface AudioSettings {
  volume: number; // 0 to 200 (%)
  muted: boolean;
  highPassCleanup: boolean; // reduces low rumble (< 90-110Hz)
  voiceBoost: boolean; // subtle presence boost around 2.5kHz
}

export interface Project {
  id: string;
  title: string;
  description: string;
  aspectRatio: AspectRatio;
  status: 'draft' | 'archived';
  isDemo?: boolean;
  revision?: number;
  /** ज्योतिष studio: संलग्न template (Firestore में sanitized होकर जाता है)। */
  jyotishTemplateId?: JyotishTemplateId;
  /** ज्योतिष studio: उपयोगकर्ता-प्रदत्त शास्त्रीय स्रोत उद्धरण। */
  jyotishSourceCitation?: string;
  /** ज्योतिष अनुमोदन स्थिति; template वाले project पर डिफ़ॉल्ट `draft`। */
  approvalStatus?: JyotishApprovalStatus;
  /** अनुमोदन टिप्पणी (निर्णय का कारण/सुधार निर्देश)। */
  approvalNote?: string;
  /** स्वीकृति का समय (ISO) — स्वीकृत स्थिति में ही सेट। */
  approvedAt?: string | null;
  media: MediaAsset[];
  activeMediaId: string | null;
  activeAudioId: string | null;
  subtitles: SubtitleCue[];
  edit: EditSettings;
  audio: AudioSettings;
  createdAt: string;
  updatedAt: string;
}

export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
export type JobKind =
  | 'export_image'
  | 'export_subtitles'
  | 'export_project'
  | 'ai_assist'
  | 'ai_tts'
  | 'ai_transcribe'
  | 'extract_content'
  | 'render_mp4';

export interface ProcessingJob {
  id: string;
  projectId: string;
  kind: JobKind;
  label: string;
  status: JobStatus;
  progress: number;
  idempotencyKey: string;
  provider: string;
  attempts: number;
  errorMessage?: string;
  /** Render job: owner-scoped cloud output path (खाली = अभी cloud output नहीं)। */
  outputPath?: string;
  /** Render job: अंतिम heartbeat (ISO); जीवित worker की प्रगति का संकेत। */
  heartbeatAt?: string | null;
  /** Render job: shadow लागत आरक्षण (ms) — reserve का प्रारंभिक अनुमान। */
  costReservationMs?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ConsentEvent {
  id: string;
  granted: boolean;
  consentVersion: string;
  source: string;
  createdAt: string;
}

export interface UserPreferences {
  displayName: string;
  locale: Locale;
  theme: ThemeMode;
  authMode: AuthMode;
  marketingConsent: boolean;
  consentVersion: string;
  consentUpdatedAt: string | null;
  consentHistory: ConsentEvent[];
  aiRightsConfirmed: boolean;
}

export interface AICapability {
  id: string;
  title: string;
  description: string;
  provider: string;
  modelId: string;
  endpoint: string;
  status: 'live' | 'approval_required';
  costNote: string;
  safeguardNote: string;
}
