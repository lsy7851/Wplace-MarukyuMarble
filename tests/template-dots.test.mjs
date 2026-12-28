// SPDX-License-Identifier: MPL-2.0

import test from 'node:test';
import assert from 'node:assert/strict';
import { compactDots, expandDots } from '../src/workers/templateDots.js';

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
