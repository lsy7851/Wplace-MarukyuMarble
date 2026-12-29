// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { drawTemplatePixels, mergeTileStats } from '../../src/workers/templatePixels.js';

function draw(width, pixels) {
  const height = pixels.length / width;
  const data = new Uint8ClampedArray(pixels.length * 4 + 8).subarray(4, -4);
  data.set(pixels.flat());
  const dots = { width: width * 3, height: height * 3, data: new Uint8ClampedArray(data.length * 9) };
  const stats = drawTemplatePixels({ width, height, data }, dots, 3);
  const at = (x, y) => {
    const offset = 4 * (y * dots.width + x);
    return [...dots.data.subarray(offset, offset + 4)];
  };
  return { stats, at };
}

test('thresholds and partial alpha preserve the dot but disallow direct texture caching', () => {
  const { stats, at } = draw(2, [0, 63, 64, 255].map((a) => [1, 2, 3, a]));
  assert.deepEqual(stats, {
    colors: new Map([[0x010203, 2]]),
    transparentPixelCount: 2,
    validPixelCount: 2,
    exact: false,
  });
  for (let y = 0; y < 6; y++) {
    for (let x = 0; x < 6; x++) {
      const alpha = y === 4 && (x === 1 || x === 4) ? (x === 1 ? 64 : 255) : 0;
      assert.deepEqual(at(x, y), alpha ? [1, 2, 3, alpha] : [0, 0, 0, 0]);
    }
  }
  assert.equal(draw(1, [[0, 0, 0, 63]]).stats.exact, false);
});

test('#deface preserves checkerboard parity across rows and columns without adding paint', () => {
  const { stats, at } = draw(2, Array(4).fill([222, 250, 206, 255]));
  assert.equal(stats.colors.size, 0);
  assert.equal(stats.validPixelCount, 4);
  assert.equal(stats.exact, false);
  for (let y = 0; y < 6; y++) {
    for (let x = 0; x < 6; x++) assert.deepEqual(at(x, y), [0, 0, 0, (x + y) % 2 ? 0 : 32]);
  }
});

test('merging independent tiles preserves palette order, shared RGB counts and more than 256 colors', () => {
  const entries = Array.from({ length: 300 }, (_, n) => [n >> 8, n & 255, 0, 255]);
  const first = draw(3, [[255, 255, 255, 255], [0, 0, 0, 255], [0, 0, 0, 0]]);
  const second = draw(30, entries);
  assert.equal(first.stats.exact, true);
  assert.equal(second.stats.exact, true);
  const stats = { colorPalette: {}, transparentPixelCount: 0, validPixelCount: 0 };
  mergeTileStats(stats, first.stats);
  mergeTileStats(stats, second.stats);
  assert.deepEqual(Object.keys(stats.colorPalette), ['255,255,255', ...entries.map((c) => c.slice(0, 3).join(','))]);
  assert.equal(stats.colorPalette['0,0,0'], 2);
  assert.equal(stats.colorPalette['1,43,0'], 1);
  assert.equal(stats.transparentPixelCount, 1);
  assert.equal(stats.validPixelCount, 302);
  assert.deepEqual(second.at(88, 28), entries[299]);
});

test('short scratch strips clear previous paint and retain checkerboard parity across flushes', () => {
  const pixels = [[33, 22, 11, 255], [222, 250, 206, 255], [0, 0, 0, 0], [222, 250, 206, 255], [7, 8, 9, 128]];
  const source = { width: 1, height: 5, data: Uint8ClampedArray.from(pixels.flat()) };
  const whole = { width: 3, height: 15, data: new Uint8ClampedArray(3 * 15 * 4) };
  const expected = drawTemplatePixels(source, whole, 3);
  const strip = { width: 3, height: 9, data: new Uint8ClampedArray(3 * 9 * 4) };
  const result = new Uint8ClampedArray(whole.data.length);
  const offsets = [];
  const actual = drawTemplatePixels(source, strip, 3, ({ data }, y) => {
    offsets.push(y);
    const offset = y * 3 * 4;
    result.set(data.subarray(0, result.length - offset), offset);
  });
  assert.deepEqual(offsets, [0, 9]);
  assert.deepEqual(actual, expected);
  assert.deepEqual(result, whole.data);
});
