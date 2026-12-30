// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadSource } from '../aliased.mjs';
import { installCanvas } from '../archive/canvas.mjs';
const {
  probePixel,
  pickTemplateColor,
  checkDraft,
  readDraft,
  keys,
  tileToLatLng,
  encodeTemplateTile,
} = await loadSource(`
 export * from '@/utils/pixelInspection.js';
 export {keys} from '@/workers/reviewPixels.js';
 export {tileToLatLng} from '@/utils/coordinates.js';
 export {encodeTemplateTile} from '@/workers/encodeTemplateTile.js';
`);
installCanvas();
function preview(flipped) {
  const corners = [
    [3, 7],
    [4, 7],
    [4, 8],
    [3, 8],
  ].map(([x, y]) => {
    const { lat, lng } = tileToLatLng(x, y, 0, 0);
    return [lng, lat];
  });
  const canvas = new OffscreenCanvas(1000, 1000);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, flipped ? 999 : 0, 7, 1);
  const source = { type: 'canvas', coordinates: flipped ? corners.reverse() : corners, canvas };
  return {
    source,
    getStyle: () => ({
      layers: [
        { id: 'paint-preview-0.235-3,7', source: 'a' },
        { id: 'pixel-art-layer', source: 'b' },
      ],
    }),
    getSource: (key) => {
      assert.equal(key, 'a');
      return source;
    },
  };
}
test('only inspect verified draft orientations and never mutate the observed board', () => {
  for (const upsideDown of [true, false]) {
    const map = preview(upsideDown);
    const { tiles, skipped } = readDraft(map);
    assert.equal(tiles[0].pixels.length, 7);
    assert.equal(skipped, 0);
    const flags = Uint8Array.from([1, 65, 66, 129, 192, 255]);
    const rows = new Map([['3,7', { x: 3000, y: 7000, width: 6, height: 1, flags }]]);
    const report = checkDraft(rows, tiles, ['3,7']);
    assert.deepEqual(
      { ...report, examples: [] },
      { correct: 1, wrong: 1, outside: 1, unknown: 1, conflict: 1, checked: 7, examples: [] }
    );
    assert.deepEqual([...flags], [1, 65, 66, 129, 192, 255]);
    assert.equal(checkDraft(new Map(), tiles, ['3,7']).unknown, 7);
    assert.equal(checkDraft(new Map(), tiles, []).outside, 7);
    map.source.coordinates[0] = [0, 0];
    assert.equal(readDraft(map).tiles.length, 0);
  }
});
test('the eyedropper shows every overlapping target separately and distinguishes an empty board from no observation', async () => {
  const views = [1, 2].map((id) => ({
    id,
    displayName: 'Art ' + id,
    coords: [3, 7, 0, 0],
    imageWidth: 1,
    imageHeight: 1,
  }));
  const db = {
    async loadTile(id) {
      const image = new ImageData(1, 1);
      image.data.set([...keys[id].split(',').map(Number), 255]);
      return (await encodeTemplateTile({ image, step: 3 })).blob;
    },
  };
  const feed = new Map(),
    point = [3, 7, 0, 0];
  const result = await probePixel(views, db, feed, point);
  assert.deepEqual(
    result.targets.map((t) => t.key),
    keys.slice(1, 3)
  );
  assert.equal(result.actual, undefined);
  const canvas = new OffscreenCanvas(10, 10);
  feed.set('3,7', { blob: await canvas.convertToBlob(), at: 99 });
  assert.equal((await probePixel(views, db, feed, point)).actual, '');
  canvas.getContext('2d').fillRect(0, 0, 1, 1);
  feed.set('3,7', { blob: await canvas.convertToBlob(), at: 100 });
  assert.equal((await probePixel(views, db, feed, point)).actual, '0,0,0');
});

test('picking reads the top visible target, skips masked and hidden cells and crosses a tile seam', async () => {
  const make = (id) => ({
    id,
    coords: [3, 7, 999, 999],
    imageWidth: 2,
    imageHeight: 2,
    disabledColors: new Set(),
    options: {},
  });
  const lower = make(1),
    upper = make(2);
  const image = new ImageData(1, 1);
  image.data.set([0, 0, 0, 255]);
  const black = (await encodeTemplateTile({ image, step: 3 })).blob;
  const tile = new OffscreenCanvas(3, 3);
  const ctx = tile.getContext('2d');
  ctx.fillStyle = 'red';
  ctx.fillRect(0, 0, 3, 3);
  ctx.fillStyle = 'white';
  ctx.fillRect(1, 1, 1, 1);
  const white = await tile.convertToBlob();
  let reads = 0;
  const db = {
    async loadTile(id, key) {
      reads++;
      assert.equal(key, '0004,0008,000,000');
      return id === 1 ? black : white;
    },
  };
  const sample = (views = [lower, upper]) => pickTemplateColor(views, db, { x: 4000, y: 8000 });
  assert.equal(await sample(), '255,255,255');
  assert.equal(reads, 1);
  assert.equal(await sample([upper, lower]), '0,0,0');
  upper.disabledColors.add('255,255,255');
  assert.equal(await sample(), '0,0,0');
  upper.disabledColors.clear();
  upper.options.opacity = 0;
  assert.equal(await sample(), '0,0,0');
  upper.options.opacity = 100;
  upper.workArea = { x: 0, y: 0, width: 1, height: 1 };
  assert.equal(await sample([{ ...upper, original: upper }]), undefined);
  assert.equal(await pickTemplateColor([lower], db, { x: 4001, y: 8000 }), undefined);
  ctx.clearRect(1, 1, 1, 1);
  const transparent = await tile.convertToBlob();
  assert.equal(
    await pickTemplateColor([lower], { loadTile: () => transparent }, { x: 4000, y: 8000 }),
    undefined
  );
});
