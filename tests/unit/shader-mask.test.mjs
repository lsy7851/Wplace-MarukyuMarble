// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { createShaderMask } from '../../src/workers/shaderMask.js';

const settings = {
  errorMapEnabled: true,
  showCorrectPixels: true,
  showWrongPixels: true,
  showUnpaintedAsWrong: true,
};
const chunk = {
  coords: { pixelX: 3, pixelY: 2 },
  disabledColors: ['hidden'],
  enhancedColors: ['red'],
};
const image = {
  width: 5,
  height: 1,
  data: Uint8Array.of(0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 0),
};
const board = { width: 10, data: new Uint8Array(400) };
board.data[(2 * 10 + 4) * 4 + 3] = 255;
board.data[(2 * 10 + 5) * 4 + 3] = 255;

test('the shader mask separates dot occupancy, board vacancy, arm origins and diagnostics', () => {
  const mask = createShaderMask({ ...settings, enhanceWrongColors: true }, 1);
  const { enhancement } = mask.prepare(chunk, image, board);
  enhancement.mark(0, 0, 'red', 'missing');
  enhancement.mark(1, 0, 'blue', 'wrong');
  enhancement.mark(2, 0, 'blue', 'painted');
  enhancement.mark(3, 0, 'hidden', 'missing');
  const [patch] = mask.finish();
  assert.deepEqual([...patch.image.data], [32 | 16 | 4 | 1, 32 | 8 | 2, 32 | 3, 32 | 16, 16]);
});

test('a changed strip uses local coordinates and leaves other mask texels alone', () => {
  const mask = createShaderMask(settings, 1);
  const { rows } = mask.prepare(chunk, image, board, [{ x: 1, y: 0, width: 1, height: 1 }]);
  rows[0].enhancement.mark(0, 0, 'red', 'missing');
  rows[0].enhancement.mark(1, 0, 'blue', 'wrong');
  const [patch] = mask.finish();
  assert.equal(patch.x, 1);
  assert.deepEqual([...patch.image.data], [32 | 2]);
  const skip = createShaderMask(settings, 1);
  assert.equal(skip.prepare(chunk, image, board, []), undefined);
  assert.deepEqual(skip.finish(), []);
});

test('overlapping diagnostics give a correct dot precedence in board coordinates', () => {
  const mask = createShaderMask(settings, 2);
  for (const kind of ['painted', 'wrong', 'missing']) {
    mask
      .prepare({ ...chunk, enhancedColors: [] }, image, board)
      .enhancement.mark(2, 0, 'red', kind);
  }
  assert.equal(mask.finish()[0].image.data[2005], 3);
});

test('ImageData dimensions can be inherited getters on uncached or small samples', () => {
  const native = Object.create({
    get width() {
      return 5;
    },
    get height() {
      return 1;
    },
  });
  native.data = image.data;
  const mask = createShaderMask(settings, 1);
  mask.prepare(chunk, native, board);
  const [patch] = mask.finish();
  assert.deepEqual([patch.image.width, patch.image.height, patch.image.data.length], [5, 1, 5]);
});
