// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSource } from '../aliased.mjs';
const { readChunk, releaseChunks } = await loadSource(
  "export { readChunk, releaseChunks } from '@/composables/rendering/templateSource.js';"
);

test('a visible chunk shares one read and drops it when its surface leaves', async () => {
  const chunk = { id: 'a', key: 'tile' };
  const tile = { visible: true, chunks: [chunk] };
  let reads = 0;
  const db = { loadTile: async () => ++reads };
  const read = () => readChunk(db, tile, chunk);
  assert.deepEqual(await Promise.all([read(), read()]), [1, 1]);
  assert.equal(await read(), 1);
  releaseChunks(tile);
  tile.visible = false;
  assert.equal(await read(), 2);
  assert.equal(await read(), 3);
  tile.visible = true;
  assert.equal(await read(), 4);
  assert.equal(await readChunk(db, tile, { ...chunk }), 5);
});

test('a failed or empty chunk read is retried without replacing a newer request', async () => {
  const chunk = { id: 'a', key: 'tile' };
  const tile = { visible: true, chunks: [chunk] };
  const db = { loadTile: async () => null };
  const read = () => readChunk(db, tile, chunk);
  assert.equal(await read(), null);
  db.loadTile = async () => {
    throw new Error('missing');
  };
  await assert.rejects(read(), /missing/);
  let reject;
  db.loadTile = () =>
    new Promise((_, fail) => {
      reject = fail;
    });
  const old = read();
  releaseChunks(tile);
  db.loadTile = async () => 'new';
  assert.equal(await read(), 'new');
  reject(new Error('stale'));
  await assert.rejects(old, /stale/);
  db.loadTile = async () => 'redundant';
  assert.equal(await read(), 'new');
});
