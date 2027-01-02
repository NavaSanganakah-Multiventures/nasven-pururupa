import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeProjectPayload } from './firebase-validation';
import type { Project } from './types';
import { decideWorkspaceProjectWrite } from './workspace-project-revision';
import { reconcileUnchangedProjectRevisions } from './workspace-project-reconcile';

function fixture(revision: number, title = 'Same') {
  return sanitizeProjectPayload('owner', { revision, title } as Project);
}

test('bulk sync refuses stale and divergent equal-revision project writes', () => {
  const cloud = { ...fixture(4, 'New cloud edit') };
  assert.equal(decideWorkspaceProjectWrite(cloud, fixture(3, 'Old tab edit')), 'conflict');
  assert.equal(decideWorkspaceProjectWrite(cloud, fixture(4, 'Old tab edit')), 'conflict');
});

test('bulk sync recognizes identical equal or older content without rewriting timestamps', () => {
  const payload = fixture(4);
  const cloud = {
    ...payload,
    edit: Object.fromEntries(Object.entries(payload.edit).reverse()),
    updatedAt: 'server-time',
  };
  assert.equal(decideWorkspaceProjectWrite(cloud, payload), 'unchanged');
  assert.equal(decideWorkspaceProjectWrite(cloud, fixture(3)), 'unchanged');
});

test('bulk sync treats legacy docs missing jyotish fields as unchanged, still conflicts on divergence', () => {
  const payload = fixture(4);
  const legacy: Record<string, unknown> = { ...payload };
  delete legacy.jyotishTemplateId;
  delete legacy.jyotishSourceCitation;
  delete legacy.approvalStatus;
  delete legacy.approvalNote;
  delete legacy.approvedAt;
  assert.equal(decideWorkspaceProjectWrite(legacy, payload), 'unchanged');
  assert.equal(decideWorkspaceProjectWrite(legacy, fixture(4, 'Divergent edit')), 'conflict');
});

test('bulk sync allows new projects and strictly newer revisions', () => {
  assert.equal(decideWorkspaceProjectWrite(undefined, fixture(1)), 'create');
  assert.equal(decideWorkspaceProjectWrite({ ...fixture(4) }, fixture(5)), 'update');
  assert.equal(decideWorkspaceProjectWrite({ revision: null }, fixture(1)), 'update');
});

test('bulk sync rejects a revision-only payload at runtime and compile time', () => {
  const cloud = { ...fixture(4) };
  // @ts-expect-error The public helper requires a complete sanitized payload.
  assert.equal(decideWorkspaceProjectWrite(cloud, { revision: 4 }), 'conflict');
});

test('acknowledged cloud revision advances only the identical submitted snapshot', () => {
  const sent = { id: 'project-1', title: 'same', revision: 2 } as Project;
  const others = { id: 'project-2', title: 'other', revision: 5 } as Project;
  const current = [sent, others];
  const next = reconcileUnchangedProjectRevisions(current, [sent], [
    { id: sent.id, revision: 4 },
    { id: others.id, revision: 10 },
  ]);
  assert.equal(next[0].revision, 4);
  assert.equal(next[0].title, sent.title);
  assert.equal(next[1], others);
  assert.equal(sent.revision, 2);
});

test('revision acknowledgement never rebases a concurrent edit or replacement', () => {
  const sent = { id: 'project-1', title: 'same', revision: 2 } as Project;
  const edited = { ...sent, title: 'local edit', revision: 3 };
  const current = [edited];
  assert.equal(reconcileUnchangedProjectRevisions(current, [sent], [
    { id: sent.id, revision: 4 },
  ]), current);
  const original = [sent];
  assert.equal(reconcileUnchangedProjectRevisions(original, [sent], [
    { id: sent.id, revision: 1 }, { id: sent.id, revision: '4' },
  ]), original);
});
