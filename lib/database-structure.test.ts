import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function readJson<T>(relPath: string): T {
  const full = path.join(ROOT, relPath);
  return JSON.parse(fs.readFileSync(full, 'utf8')) as T;
}

test('database-structure: structure manifest matches firebase-blueprint.json entities and paths', () => {
  const structure = readJson<{
    globalConstraints: { defaultDeny: boolean; allowBinaryInFirestore: boolean };
    collections: Array<{ path: string; entity: string; requiredFields: string[] }>;
    compositeIndexes: Array<{ collectionGroup: string; fields: string[] }>;
  }>('database/firestore.structure.json');

  const blueprint = readJson<{
    entities: Record<string, { required: string[] }>;
    firestore: Record<string, { schema: { $ref: string } }>;
  }>('firebase-blueprint.json');

  assert.equal(structure.globalConstraints.defaultDeny, true);
  assert.equal(structure.globalConstraints.allowBinaryInFirestore, false);

  const blueprintPaths = Object.keys(blueprint.firestore).sort();
  const structurePaths = structure.collections.map((c) => c.path).sort();
  assert.deepEqual(structurePaths, blueprintPaths);

  for (const col of structure.collections) {
    const bpEntity = blueprint.entities[col.entity];
    assert.ok(bpEntity, `Missing blueprint entity: ${col.entity}`);
    assert.deepEqual(
      [...col.requiredFields].sort(),
      [...bpEntity.required].sort(),
      `Required fields mismatch for ${col.entity}`
    );
  }
});

test('database-structure: composite indexes match firestore.indexes.json', () => {
  const structure = readJson<{
    compositeIndexes: Array<{ collectionGroup: string; fields: string[] }>;
  }>('database/firestore.structure.json');

  const indexes = readJson<{
    indexes: Array<{
      collectionGroup: string;
      fields: Array<{ fieldPath: string; order: string }>;
    }>;
  }>('firestore.indexes.json');

  assert.equal(structure.compositeIndexes.length, indexes.indexes.length);

  for (let i = 0; i < indexes.indexes.length; i += 1) {
    const expected = indexes.indexes[i];
    const actual = structure.compositeIndexes[i];
    assert.equal(actual.collectionGroup, expected.collectionGroup);
    assert.deepEqual(
      actual.fields,
      expected.fields.map((f) => `${f.fieldPath} ${f.order}`)
    );
  }
});

test('database-structure: seed example has valid non-PII structure and rules stay deny-by-default', () => {
  const seed = readJson<{
    users: Record<string, Record<string, unknown>>;
  }>('database/firestore.seed.example.json');
  const sampleUser = seed.users['example_nasven_user'];
  assert.ok(sampleUser);
  assert.equal(sampleUser['marketingConsent'], false);

  const rules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
  assert.ok(rules.includes('allow read, write: if false;'));
  assert.ok(rules.includes('match /{document=**}'));
  assert.ok(!rules.includes('(DRAFT)'));
});
