// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import 'fake-indexeddb/auto';
import { loadSource } from '../aliased.mjs';
import { installCanvas, pixels } from '../archive/canvas.mjs';
globalThis.window = { addEventListener() {} };
const {
  shiftedCoords,
  moveEntry,
  validPlacement,
  Template,
  encodeTemplateTile,
  useIndexedDB,
  openDB,
  decodeChunk,
} = await loadSource(`
 export * from '@/utils/templatePlacement.js';
 export {Template} from '@/models/Template.js';
 export {encodeTemplateTile} from '@/workers/encodeTemplateTile.js';
 export {decodeChunk} from '@/utils/workArea.js';
 export {useIndexedDB} from '@/composables/storage/useIndexedDB.js';
 export {openDB} from 'idb';
`);
installCanvas();
const source = new Template({
  id: 'a',
  displayName: 'Test',
  sortID: 0,
  coords: [5, 6, 0, 0],
  imageWidth: 3,
  imageHeight: 3,
  pixelCount: 9,
  workArea: {
    x: 1,
    y: 0,
    width: 2,
    height: 2,
    enabled: true,
    regions: [{ x: 1, y: 0, width: 2, height: 2, name: 'A', selected: true }],
  },
});
const coords = shiftedCoords(source.coords, -1, -1);
test('one pixel over two boundaries preserves every guide subpixel on undo', async () => {
  assert.deepEqual(coords, [4, 5, 999, 999]);
  assert.equal(validPlacement(source, [2047, 2047, 999, 999]), false);
  for (const guide of [false, true]) {
    const image = new ImageData(3, 3);
    image.data.set([
      0, 255, 0, 255, 3, 7, 9, 255, 0, 0, 0, 255, 0, 0, 0, 0, 2, 3, 4, 255, 25, 0, 177, 255,
    ]);
    if (guide) image.data.set([222, 250, 206, 255], 20);
    const { blob } = await encodeTemplateTile({ image, step: 3 });
    const moved = await moveEntry(source, coords, () => blob);
    assert.equal(moved.tiles.size, 4);
    assert.deepEqual(moved.template.workArea, source.workArea);
    const undo = await moveEntry(moved.template, moved.template.previousCoords, (k) =>
      moved.tiles.get(k)
    );
    const restored = [...undo.tiles.values()][0];
    assert.deepEqual(
      pixels(await decodeChunk(restored)).data,
      pixels(await decodeChunk(blob)).data
    );
    assert.deepEqual(undo.template.coords, source.coords);
  }
  await assert.rejects(() => moveEntry(source, coords, () => undefined), /tile is missing/);
});
test('atomic replacement retains local sync links and stale moves cannot overwrite edits', async () => {
  const db = useIndexedDB();
  await db.clearLibrary();
  const { blob } = await encodeTemplateTile({ image: new ImageData(3, 3), step: 3 });
  await db.addTemplates([{ metadata: source.toJSON(), chunks: new Map([['origin', blob]]) }]);
  const raw = await openDB('marukyu-marble', 2);
  await raw.put('library-state', { id: 'base', rows: [{ localId: 'a', syncId: 'shared' }] }, [
    'mmTemplateSync',
    'library',
  ]);
  const { template, tiles, replaceId, movedAt } = await moveEntry(source, coords, () => blob);
  const record = { metadata: template.toJSON(), chunks: tiles, replaceId, movedAt };
  await assert.rejects(() => db.addTemplates([{ ...record, movedAt: 'yesterday' }]), /another tab/);
  assert.equal((await db.loadTile('a', 'origin')).size, blob.size);
  await db.addTemplates([record]);
  assert.equal((await db.syncBaseline('library')).rows[0].localId, template.id);
  assert.deepEqual((await db.loadTemplates())[0].previousCoords, source.coords);
  raw.close();
});
test('snapshot retention and clear remove the actual local pixel arrays', async () => {
  const db = useIndexedDB();
  for (let n = 0; n < 4; n++)
    await db.saveReviewSample(String(n), 'selection', [['0,0', { flags: new Uint8Array([65]) }]]);
  assert.equal((await db.reviewHistory()).length, 3);
  assert.equal(await db.reviewSample('0'), undefined);
  assert.equal((await db.reviewSample('2'))[0][1].flags[0], 65);
  await db.clearLibrary();
  assert.equal(await db.reviewSample('2'), undefined);
  assert.deepEqual(await db.reviewHistory(), []);
});
