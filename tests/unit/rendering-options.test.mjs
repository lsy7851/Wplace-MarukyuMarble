// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { isCanvasTileLimit } from '../../src/utils/renderingOptions.js';
import { isBoardSource } from '../../src/utils/boardTiles.js';

test('only whole canvas limits from 1 to 20 are valid', () => {
  for (let limit = 1; limit <= 20; limit++) assert.ok(isCanvasTileLimit(limit));
  for (const limit of ['', '1', null, 0, -1, 2.5, 20.5, 21, NaN, Infinity]) {
    assert.equal(isCanvasTileLimit(limit), false);
  }
});

test('board detection matches raster layer IDs and tile patterns only', () => {
  const tiles = ['https://backend.wplace.live/files/s0/tiles/{x}/{y}.png'];
  assert.ok(isBoardSource('pixel-art-layer', { type: 'raster' }));
  assert.ok(isBoardSource('board', { type: 'raster', tiles }));
  assert.ok(!isBoardSource('pixel-art-layer', { type: 'canvas', tiles }));
  assert.ok(!isBoardSource('labels', { type: 'raster', tiles: ['/labels/{x}/{y}.png'] }));
});
