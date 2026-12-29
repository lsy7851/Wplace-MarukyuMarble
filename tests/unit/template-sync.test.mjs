// SPDX-License-Identifier: MPL-2.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeTemplates, templateFingerprint } from '../../src/utils/templateSync.js';

const item = (hash) => ({ hash, record: { name: hash } });
const local = (hash) => ({ ...item(hash), localId: 'L', sortID: 3 });
const remote = (hash) => ({ ...item(hash), syncId: 'R', entry: { template: { id: 'new' } } });
const base = [{ localId: 'L', syncId: 'R', hash: 'base' }];

test('pair matching imports once while preserving intentional duplicate copies', () => {
  const plan = mergeTemplates([local('a'), { ...local('a'), localId: 'L2' }], [remote('a')]);
  assert.deepEqual(plan.changes, [{ action: 'send', name: 'a' }]);
  assert.equal(plan.output.length, 2);
  assert.equal(plan.output[0].syncId, 'R');
  assert.notEqual(plan.output[1].syncId, 'R');
});

test('use a three-way comparison, no timestamp ordering, and never drop divergent edits', () => {
  const same = mergeTemplates([local('new')], [remote('new')], base);
  assert.deepEqual(same.changes, []);
  assert.equal(same.publish, false);
  const upload = mergeTemplates([local('new')], [remote('base')], base);
  assert.deepEqual(upload.changes, [{ action: 'updateShared', name: 'new' }]);
  assert.equal(upload.output[0].syncId, 'R');
  const download = mergeTemplates([local('base')], [remote('new')], base);
  assert.equal(download.publish, false);
  assert.deepEqual(download.remove, ['L']);
  assert.equal(download.add[0].sortID, 3);
  assert.equal(download.output[0].localId, 'new');
  const conflict = mergeTemplates([local('left')], [remote('right')], base);
  assert.deepEqual(
    conflict.output.map((r) => r.hash),
    ['left', 'right']
  );
  assert.notEqual(conflict.output[0].syncId, 'R');
  assert.deepEqual(conflict.remove, []);
  assert.equal(conflict.add.length, 1);
});

test('restore deletes on demand and always retain a concurrent edit over a deletion', () => {
  const left = [local('base')],
    right = [remote('base')];
  assert.deepEqual(mergeTemplates(left, [], base).remove, ['L']);
  assert.equal(mergeTemplates([], right, base).changes[0].action, 'deleteShared');
  assert.deepEqual(mergeTemplates(left, [], base, true).remove, []);
  assert.equal(mergeTemplates([], right, base, true).add.length, 1);
  assert.equal(mergeTemplates([], [remote('edited')], base).add.length, 1);
  assert.equal(mergeTemplates([local('edited')], [], base).output[0].hash, 'edited');
});

test('stable identity ignores thumbnail generation and color order but includes image, flags and area', async () => {
  const record = {
    name: 'A',
    coords: '0, 0, 1, 2',
    enabled: true,
    disabledColors: ['B', 'A'],
    enhancedColors: [],
    tiles: { a: 'image1', b: 'image2' },
  };
  const hash = await templateFingerprint(record);
  assert.equal(
    hash,
    await templateFingerprint({
      ...record,
      thumbnail: 'x',
      disabledColors: ['A', 'B'],
      tiles: { b: 'image2', a: 'image1' },
    })
  );
  for (const change of [
    { enabled: false },
    { tiles: { a: 'other' } },
    { workArea: { x: 1, y: 0, width: 5, height: 2, enabled: true } },
  ]) {
    assert.notEqual(hash, await templateFingerprint({ ...record, ...change }));
  }
});
