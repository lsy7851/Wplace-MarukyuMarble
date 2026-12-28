// SPDX-License-Identifier: MPL-2.0

import test from 'node:test';
import assert from 'node:assert/strict';
import { changedDots, compactDots, expandDots, indexColors } from '../src/workers/templateDots.js';

// The worker helpers only need the packed RGBA storage of ImageData.
globalThis.ImageData = class {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
  }
};

test('compact samples restore every dot, including alpha, after editing and transferring a patch', () => {
  const dots = new ImageData(7, 3);
  for (let i = 0; i < dots.data.length; i++) dots.data[i] = (i * 79) % 256;
  const source = expandDots(dots);
  assert.deepEqual([source.width, source.height], [21, 9]);
  const cached = compactDots(source);
  assert.deepEqual(cached, dots);
  const patch = expandDots(cached);
  patch.data.fill(255);
  structuredClone(patch.data, { transfer: [patch.data.buffer] });
  assert.equal(patch.data.byteLength, 0);
  assert.deepEqual(expandDots(cached), source);
});

test('a single noncentral subpixel or incomplete dot requires the original image', () => {
  for (let y = 0; y < 3; y++) {
    for (let x = 0; x < 3; x++) {
      if (x === 1 && y === 1) continue;
      const source = new ImageData(6, 9);
      source.data[((6 + y) * 6 + 3 + x) * 4 + 3] = 32;
      assert.equal(compactDots(source), undefined);
    }
  }
  assert.equal(compactDots(new ImageData(3, 4)), undefined);
});

test('dirty bounds use the last applied revision and include the reach of long arms', () => {
  const image = new ImageData(17, 11);
  const states = new Uint8Array(Math.ceil((image.width * image.height) / 4));
  const sample = { image, states };
  const board = new ImageData(32, 18);
  const coords = { pixelX: 3, pixelY: 4 };
  const change = (x, y, rgba) => board.data.set(rgba, ((4 + y) * 32 + 3 + x) * 4);
  const scan = (prev, id, radius = 1) => changedDots(sample, board, coords, radius, prev, id);
  const full = { x: 0, y: 0, width: 17, height: 11 };
  assert.deepEqual(scan(undefined, 1), full);
  assert.equal(scan(1, 2), null);
  change(7, 6, [0, 0, 0, 255]);
  assert.deepEqual(scan(2, 3), { x: 7, y: 6, width: 1, height: 1 });
  change(7, 6, [1, 0, 0, 255]);
  assert.deepEqual(scan(3, 4, 12), { x: 3, y: 2, width: 9, height: 9 });
  change(7, 6, [2, 0, 0, 255]);
  assert.equal(scan(4, 5), null);
  change(16, 10, [0, 0, 0, 64]);
  assert.deepEqual(scan(5, 6, 2), { x: 15, y: 9, width: 2, height: 2 });
  assert.deepEqual(scan(5, 7), full, 'revision 6 was never painted');
  change(16, 10, [0, 0, 0, 63]);
  change(0, 0, [1, 0, 0, 255]);
  assert.deepEqual(scan(7, 8), full);
  assert.equal(scan(8, 9), null);
});

test('a compact sample can restore a rectangular subset without shifting rows', () => {
  const dots = new ImageData(11, 8);
  for (let i = 0; i < dots.data.length; i++) dots.data[i] = (i * 31) % 256;
  const patch = expandDots(dots, { x: 3, y: 2, width: 4, height: 3 });
  assert.deepEqual([patch.width, patch.height], [12, 9]);
  const expected = new ImageData(4, 3);
  for (let row = 0; row < 3; row++) {
    const start = ((row + 2) * 11 + 3) * 4;
    expected.data.set(dots.data.slice(start, start + 16), row * 16);
  }
  assert.deepEqual(compactDots(patch), expected);
});

test('256 distinct alpha values survive indexing and a 257th color retains the original RGBA', () => {
  const dots = new ImageData(64, 32);
  for (let i = 0; i < dots.width * dots.height; i++) dots.data[4 * i + 3] = i % 256;
  const indexed = indexColors(dots);
  assert.equal(indexed.indices.byteLength, 2048);
  assert.equal(indexed.data.byteLength, 1024);
  assert.deepEqual(expandDots(indexed), expandDots(dots));
  const region = { x: 19, y: 7, width: 3, height: 11 };
  assert.deepEqual(expandDots(indexed, region), expandDots(dots, region));
  dots.data[4] = 1;
  assert.equal(indexColors(dots), dots);
});
