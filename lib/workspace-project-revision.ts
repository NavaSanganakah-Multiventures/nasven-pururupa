import { isDeepStrictEqual } from 'node:util';

export type WorkspaceProjectWriteDecision = 'create' | 'update' | 'unchanged' | 'conflict';

/**
 * A bulk push must not bypass the individual project's revision guard.
 * Equal revisions are a no-op only if the fields we would write already
 * match; otherwise they may represent two edits from the same base revision.
 * Compare only the sanitized project fields, not server-owned timestamps.
 */
export function decideWorkspaceProjectWrite(
  existing: Record<string, unknown> | undefined,
  incoming: { revision: number }
): WorkspaceProjectWriteDecision {
  if (!existing) return 'create';
  const storedRevision = existing.revision;
  const currentRevision =
    typeof storedRevision === 'number' && Number.isFinite(storedRevision) ? storedRevision : 0;
  if (incoming.revision > currentRevision) return 'update';
  if (
    incoming.revision === currentRevision &&
    Object.entries(incoming).every(([key, value]) => isDeepStrictEqual(existing[key], value))
  ) {
    return 'unchanged';
  }
  return 'conflict';
}
