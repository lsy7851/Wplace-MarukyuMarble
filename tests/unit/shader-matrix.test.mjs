// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rasterOrigin,
  tileMatrix,
  tileOffset,
} from '../../src/composables/rendering/templateShader.js';

const view = {
  getZoom: () => 11,
  getCenter: () => ({ lat: 0, lng: 0 }),
  getBearing: () => 0,
  isMoving: () => false,
  getCanvas: () => ({ clientWidth: 801, clientHeight: 501 }),
};

test('resting raster snapping handles odd CSS sizes and is suppressed during motion', () => {
  const half = 0.5 / (512 * 2048);
  assert.deepEqual(rasterOrigin(view), { center: 0.5, dx: half, dy: half });
  assert.deepEqual(rasterOrigin({ ...view, isMoving: () => true }), { center: 0.5, dx: 0, dy: 0 });
});

test('tile matrices align across the wrapped seam without modifying the host projection', () => {
  const m = [2048, 0, 0, 0, 0, 2048, 0, 0, 0, 0, 1, 0, -2048, -1024, 0, 1];
  for (const [x, expected] of [
    [2047, -1],
    [0, 0],
    [1, 1],
  ]) {
    const clip = tileMatrix(m, { x, y: 1024 }, { center: 1, dx: 0, dy: 0 });
    assert.deepEqual([clip[0], clip[5], clip[12], clip[13]], [1, 1, expected, 0]);
  }
  assert.equal(m[12], -2048);
});

test('a parent raster origin and local vertex coordinates describe the same tile', () => {
  const tile = {
    x: 1023,
    y: 1023,
    nw: { lat: 0.17578097424711078, lng: -0.17578125000002864 },
    se: { lat: 0, lng: 0 },
  };
  const offset = tileOffset(tile);
  assert.deepEqual(offset, [1, 1]);
  const m = [2048, 0, 0, 0, 0, 2048, 0, 0, 0, 0, 1, 0, -1024, -1024, 0, 1];
  const origin = { center: 0.5, dx: 0, dy: 0 };
  const direct = tileMatrix(m, tile, origin);
  const parent = tileMatrix(m, tile, origin, offset);
  assert.equal(parent[12] + parent[0], direct[12]);
  assert.equal(parent[13] + parent[5], direct[13]);
});
