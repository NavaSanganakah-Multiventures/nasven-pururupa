import test from 'node:test';
import assert from 'node:assert/strict';
import { decideWorkspaceProjectWrite } from './workspace-project-revision';

test('bulk sync refuses stale and divergent equal-revision project writes', () => {
  const cloud = { revision: 4, title: 'New cloud edit', edit: { zoom: 2 } };
  assert.equal(decideWorkspaceProjectWrite(cloud, { revision: 3 }), 'conflict');
  const divergent = { revision: 4, title: 'Old tab edit', edit: { zoom: 1 } };
  assert.equal(decideWorkspaceProjectWrite(cloud, divergent), 'conflict');
});

test('bulk sync recognizes an unchanged project without rewriting timestamps', () => {
  const payload = { revision: 4, title: 'Same', edit: { zoom: 2, panX: 0 } };
  const cloud = { ...payload, edit: { panX: 0, zoom: 2 }, updatedAt: 'server-time' };
  assert.equal(decideWorkspaceProjectWrite(cloud, payload), 'unchanged');
});

test('bulk sync allows new projects and strictly newer revisions', () => {
  assert.equal(decideWorkspaceProjectWrite(undefined, { revision: 1 }), 'create');
  assert.equal(decideWorkspaceProjectWrite({ revision: 4 }, { revision: 5 }), 'update');
  assert.equal(decideWorkspaceProjectWrite({ revision: null }, { revision: 1 }), 'update');
});
