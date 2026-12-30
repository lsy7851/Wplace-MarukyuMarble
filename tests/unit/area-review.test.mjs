// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { installCanvas } from '../archive/canvas.mjs';
import { loadSource } from '../aliased.mjs';
const { reportAreas, encodeTemplateTile } = await loadSource(`
 export {reportAreas} from '@/workers/areaReview.js';
 export {encodeTemplateTile} from '@/workers/encodeTemplateTile.js';
`);
installCanvas();
test('area reports keep each overlap, subtract excluded cells, include unknowns only in remaining and split colors', async () => {
  const image = new ImageData(4, 1);
  image.data.set([0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255]);
  const { blob } = await encodeTemplateTile({ image, step: 3 });
  const rect = { x: 10, y: 7, width: 4, height: 1, pixelX: 200, pixelY: 300 };
  const rows = [
    { ...rect, id: 0, selected: true },
    { ...rect, id: 1, x: 11, width: 3, selected: false },
    { ...rect, id: 2, x: 12, width: 1, selected: true, exclude: true },
  ];
  const ctx = new OffscreenCanvas(1000, 1000).getContext('2d');
  ctx.fillRect(200, 300, 1, 1);
  ctx.fillStyle = 'red';
  ctx.fillRect(201, 300, 1, 1);
  const board = await ctx.canvas.convertToBlob();
  const result = await reportAreas({ rect, rows, board, blob });
  assert.deepEqual(
    result.map((r) => [r.required, r.wrong, r.correct, r.unknown, r.colors[1]]),
    [
      [3, 1, 1, 0, 2],
      [2, 1, 0, 0, 2],
    ]
  );
  const unseen = await reportAreas({ rect, rows, blob });
  assert.equal(unseen[0].unknown, 3);
  assert.equal(unseen[0].colors[1], 3);
  assert.equal(unseen[0].wrong, 0);
});
