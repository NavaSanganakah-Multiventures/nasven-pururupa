import type { AspectRatio, MediaKind } from './types';

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB hard ceiling

export const ALLOWED_MIME_TYPES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/m4a',
  'text/vtt',
  'text/plain',
]);

export function detectMediaKind(mimeType: string, fileName: string): MediaKind | null {
  const lowerMime = mimeType.toLowerCase();
  const lowerName = fileName.toLowerCase();

  if (lowerMime.startsWith('image/')) return 'image';
  if (lowerMime.startsWith('video/')) return 'video';
  if (lowerMime.startsWith('audio/')) return 'audio';
  if (
    lowerMime === 'text/vtt' ||
    lowerName.endsWith('.srt') ||
    lowerName.endsWith('.vtt')
  ) {
    return 'subtitle';
  }
  return null;
}

export function validateUploadFile(file: {
  name: string;
  size: number;
  type: string;
}): { ok: true; kind: MediaKind; normalizedMime: string } | { ok: false; error: string } {
  if (file.size <= 0) {
    return { ok: false, error: 'फ़ाइल खाली है। कृपया मान्य मीडिया फ़ाइल चुनें।' };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: `फ़ाइल का आकार 50 MB की अधिकतम सीमा से अधिक है (${(file.size / (1024 * 1024)).toFixed(1)} MB)।`,
    };
  }

  const lowerName = file.name.toLowerCase();
  const inferredMime =
    file.type ||
    (lowerName.endsWith('.srt')
      ? 'text/plain'
      : lowerName.endsWith('.vtt')
        ? 'text/vtt'
        : '');

  if (!ALLOWED_MIME_TYPES.has(inferredMime.toLowerCase())) {
    return {
      ok: false,
      error: `फ़ाइल प्रकार समर्थित नहीं है (${inferredMime || 'अज्ञात'})। केवल JPG/PNG/WebP/GIF, MP4/WebM/MOV, MP3/WAV/OGG/M4A और SRT/VTT अनुमत हैं।`,
    };
  }

  const kind = detectMediaKind(inferredMime, file.name);
  if (!kind) {
    return { ok: false, error: 'फ़ाइल प्रकार की पहचान नहीं हो सकी।' };
  }

  return { ok: true, kind, normalizedMime: inferredMime.toLowerCase() };
}

export function getAspectDimensions(ratio: AspectRatio, baseWidth = 1280): {
  width: number;
  height: number;
} {
  switch (ratio) {
    case '16:9':
      return { width: baseWidth, height: Math.round((baseWidth * 9) / 16) };
    case '9:16':
      return { width: baseWidth, height: Math.round((baseWidth * 16) / 9) };
    case '1:1':
      return { width: baseWidth, height: baseWidth };
    case '4:3':
      return { width: baseWidth, height: Math.round((baseWidth * 3) / 4) };
  }
}

export function computeCropRect(params: {
  sourceWidth: number;
  sourceHeight: number;
  targetRatio: AspectRatio;
  zoom: number;
  panX: number;
  panY: number;
}): { sx: number; sy: number; sw: number; sh: number } {
  const { width: tw, height: th } = getAspectDimensions(params.targetRatio, 1000);
  const targetAspect = tw / th;
  const sourceAspect = params.sourceWidth / Math.max(1, params.sourceHeight);
  const safeZoom = Math.max(1, Math.min(2.5, params.zoom));

  let baseW = params.sourceWidth;
  let baseH = params.sourceHeight;

  if (sourceAspect > targetAspect) {
    baseW = params.sourceHeight * targetAspect;
  } else {
    baseH = params.sourceWidth / targetAspect;
  }

  const sw = baseW / safeZoom;
  const sh = baseH / safeZoom;
  const maxOffsetX = Math.max(0, params.sourceWidth - sw);
  const maxOffsetY = Math.max(0, params.sourceHeight - sh);

  const normX = (Math.max(-50, Math.min(50, params.panX)) + 50) / 100;
  const normY = (Math.max(-50, Math.min(50, params.panY)) + 50) / 100;

  return {
    sx: Math.round(maxOffsetX * normX),
    sy: Math.round(maxOffsetY * normY),
    sw: Math.round(sw),
    sh: Math.round(sh),
  };
}

export function clampTrimRange(
  startSec: number,
  endSec: number,
  durationSec: number
): { trimStartSec: number; trimEndSec: number } {
  const safeDur = Math.max(0.5, durationSec);
  const start = Math.max(0, Math.min(startSec, safeDur - 0.5));
  const end = Math.max(start + 0.5, Math.min(endSec, safeDur));
  return {
    trimStartSec: Number(start.toFixed(2)),
    trimEndSec: Number(end.toFixed(2)),
  };
}
