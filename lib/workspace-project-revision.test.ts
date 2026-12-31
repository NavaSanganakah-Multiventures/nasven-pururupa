import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeProjectPayload } from './firebase-validation';
import type { Project } from './types';
import { decideWorkspaceProjectWrite } from './workspace-project-revision';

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
