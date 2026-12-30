// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadSource } from '../aliased.mjs';
import { installCanvas, pixels } from '../archive/canvas.mjs';
const { containingCell, observedRect, isolateArt, imageBlob, tileToLatLng } = await loadSource(`
 export * from '@/utils/referenceArt.js';
 export {tileToLatLng} from '@/utils/coordinates.js';
`);
installCanvas();
test('map reference uses the containing pixel and joins four observed tiles without a fetch', async () => {
  assert.deepEqual(containingCell(tileToLatLng(3, 5, 999.9, 999.9)), { x: 3999, y: 5999 });
  const feed = new Map();
  for (let y = 5; y < 7; y++)
    for (let x = 3; x < 5; x++) {
      const canvas = new OffscreenCanvas(1000, 1000),
        ctx = canvas.getContext('2d');
      ctx.fillStyle = 'rgb(' + x * 10 + ',' + y * 10 + ',1)';
      ctx.fillRect(x === 3 ? 999 : 0, y === 5 ? 999 : 0, 1, 1);
      feed.set(x + ',' + y, { blob: await canvas.convertToBlob(), at: x * 10 + y });
    }
  const rect = { x: 3998, y: 5998, width: 4, height: 4 };
  const full = await observedRect(feed, rect);
  const seed = { x: 1, y: 1 };
  const cut = isolateArt(full, { seed });
  assert.deepEqual(cut.coords, [3, 5, 999, 999]);
  assert.equal(cut.count, 4);
  assert.equal(cut.boundary, false);
  assert.deepEqual([...cut.image.data.slice(-4)], [40, 60, 1, 255]);
  assert.deepEqual(
    pixels(await createImageBitmap(await imageBlob(cut.image))).data,
    cut.image.data
  );
  feed.delete('4,6');
  const partial = await observedRect(feed, rect);
  assert.equal(partial.unseen, 4);
  assert.equal(isolateArt(partial, { seed }).boundary, true);
  assert.equal(isolateArt(partial, { seed }).count, 3);
  await assert.rejects(observedRect(new Map(), rect), /not been observed/);
});
test('exclude a background by color, choose 4 or 8 neighbours and retain a transparent rectangle border', () => {
  const image = new ImageData(4, 4);
  const packed = new Uint32Array(image.data.buffer);
  packed.fill(0xffffffff);
  packed[5] = packed[10] = 0xff020103;
  const source = { image, x: 3999, y: 5999, missing: new Uint8Array(16) };
  const options = { seed: { x: 1, y: 1 }, background: 0xffffffff };
  const result = isolateArt(source, options);
  assert.equal(result.count, 1);
  assert.deepEqual(result.coords, [4, 6, 0, 0]);
  assert.equal(isolateArt(source, { ...options, diagonal: true }).count, 2);
  assert.equal(isolateArt(source, { background: 0xffffffff }).image.width, 4);
  assert.throws(() => isolateArt(source, { ...options, seed: { x: 0, y: 0 } }), /painted/);
});
