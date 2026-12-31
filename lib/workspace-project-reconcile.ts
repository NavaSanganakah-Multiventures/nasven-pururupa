import type { Project } from './types';

/**
 * Adopt a newer cloud revision only for the exact project snapshot submitted.
 * An edit, replacement, or account switch during the request must not be
 * rebased onto a version whose content the client has not verified.
 */
export function reconcileUnchangedProjectRevisions(
  current: Project[],
  submitted: Project[],
  revisions: unknown
): Project[] {
  if (!Array.isArray(revisions)) return current;
  const byId = new Map(submitted.map((project) => [project.id, project]));
  const acknowledged = new Map<string, number>();
  for (const entry of revisions) {
    if (!entry || typeof entry.id !== 'string' ||
        !Number.isSafeInteger(entry.revision) || entry.revision < 1) continue;
    acknowledged.set(entry.id, entry.revision);
  }
  let changed = false;
  const next = current.map((project) => {
    const revision = acknowledged.get(project.id);
    if (byId.get(project.id) !== project || revision === undefined ||
        revision <= (project.revision ?? 0)) return project;
    changed = true;
    return { ...project, revision };
  });
  return changed ? next : current;
}
