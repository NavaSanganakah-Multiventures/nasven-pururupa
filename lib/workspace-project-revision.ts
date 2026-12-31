import { isDeepStrictEqual } from 'node:util';
import type { SanitizedProjectData } from './firebase-validation';

export type WorkspaceProjectWriteDecision = 'create' | 'update' | 'unchanged' | 'conflict';

// Exhaustive keys prevent a partial payload from looking unchanged.
const CONTENT_FIELDS: Record<Exclude<keyof SanitizedProjectData, 'revision'>, true> = {
  ownerId: true,
  title: true,
  description: true,
  aspectRatio: true,
  durationSec: true,
  status: true,
  isDemo: true,
  activeMediaId: true,
  activeAudioId: true,
  subtitles: true,
  edit: true,
  audio: true,
  mediaItems: true,
};

/**
 * Older or equal revisions are no-ops only when all sanitized content matches.
 * Strictly newer revisions advance the revision even when content is unchanged.
 */
export function decideWorkspaceProjectWrite(
  existing: Record<string, unknown> | undefined,
  incoming: SanitizedProjectData
): WorkspaceProjectWriteDecision {
  const fields = Object.keys(CONTENT_FIELDS) as Array<keyof typeof CONTENT_FIELDS>;
  if (!fields.every((key) => Object.prototype.hasOwnProperty.call(incoming, key))) {
    return 'conflict';
  }
  if (!existing) return 'create';
  const storedRevision = existing.revision;
  const currentRevision =
    typeof storedRevision === 'number' && Number.isFinite(storedRevision) ? storedRevision : 0;
  if (incoming.revision > currentRevision) return 'update';
  if (fields.every((key) => isDeepStrictEqual(existing[key], incoming[key]))) {
    return 'unchanged';
  }
  return 'conflict';
}
