// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { changedDots, indexColors } from '../../src/workers/templateDots.js';
import { bandBytes, countBands } from '../../src/workers/progressBands.js';

// Resolve the same source aliases as WXT without building or loading the extension.
const { outputFiles } = await build({
  entryPoints: ['src/composables/rendering/usePixelProgress.js'],
  alias: { '@': resolve('src') },
  bundle: true,
  format: 'esm',
  write: false,
});
const { usePixelProgress } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
);

function image(width, height) {
  return { width, height, data: new Uint8ClampedArray(4 * width * height) };
}

function set(image, x, y, rgba) {
  image.data.set(rgba, 4 * (image.width * y + x));
}

test('incremental counts match full scans across sparse changes, dropped revisions and alpha variants', () => {
  const { createTileProgress, countPixelProgress } = usePixelProgress();
  const source = image(67, 113);
  const board = image(1000, 1000);
  const coords = { pixelX: 933, pixelY: 887 };
  const palette = [
    [0, 0, 0, 255],
    [22, 34, 99, 63],
    [0, 0, 0, 100],
    [255, 25, 0, 64],
    [222, 250, 206, 255],
    [8, 9, 10, 255],
    [0, 0, 0, 0],
  ];
  let seed = 513;
  function pick(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  }
  for (let i = 0; i < source.width * source.height; i++) {
    source.data.set(palette[pick(palette.length)], i * 4);
  }
  const indexed = indexColors(source);
  const sample = {
    image: indexed,
    states: new Uint8Array(Math.ceil(indexed.indices.length / 4)),
    bands: new Uint16Array(bandBytes(indexed) / 2),
  };
  for (let id = 1; id <= 120; id++) {
    for (let k = 0; k < id % 9; k++) {
      const x = pick(source.width),
        y = pick(source.height);
      set(board, x + coords.pixelX, y + coords.pixelY, palette[pick(palette.length)]);
    }
    const previous = id % 13 === 0 ? id - 2 : id - 1;
    const regions = changedDots(sample, board, coords, id % 4, previous, id);
    const expected = createTileProgress(),
      actual = createTileProgress();
    countPixelProgress(expected, board, source, coords, { step: 1 });
    countBands(sample, regions, coords, actual, {});
    assert.deepEqual(actual, expected, 'revision ' + id);
  }
});

test('a full-width band retains the last cell and the next first error when a row is fixed', () => {
  const source = image(1000, 33);
  source.data.fill(255);
  const board = image(1000, 1000);
  const coords = { pixelX: 0, pixelY: 0 };
  const indexed = indexColors(source);
  const sample = {
    image: indexed,
    states: new Uint8Array(8250),
    bands: new Uint16Array(bandBytes(indexed) / 2),
  };
  const { createTileProgress } = usePixelProgress();
  const read = (id) => {
    const regions = changedDots(sample, board, coords, 0, id - 1, id);
    const stats = createTileProgress();
    countBands(sample, regions, coords, stats, {});
    return stats.colorBreakdown['255,255,255'];
  };
  assert.equal(read(1).missing, 33000);
  board.data.fill(255, 0, 31999 * 4);
  assert.deepEqual(read(2).firstMissingPixel, [999, 31]);
  set(board, 999, 31, [255, 255, 255, 255]);
  assert.deepEqual(read(3).firstMissingPixel, [0, 32]);
});

test('raw and indexed counts and first destinations are exact beyond the fast palette limit', () => {
  const { createTileProgress, countPixelProgress } = usePixelProgress();
  const source = image(145, 35);
  const board = image(1000, 1000);
  for (let i = 0; i < 144; i++) {
    const color = [i, 9, 18, 255];
    for (const y of [0, 1, 34]) set(source, i, y, color);
    set(board, i + 13, 23, color);
    set(board, i + 13, 24, [255, 255, 255, 255]);
  }
  set(source, 144, 0, [222, 250, 206, 255]); // #deface
  set(source, 144, 1, [0, 0, 0, 51]);
  const indexed = indexColors(source);
  assert.ok(indexed.indices);
  for (const sample of [source, indexed]) {
    const stats = createTileProgress();
    countPixelProgress(stats, board, sample, { pixelX: 13, pixelY: 23 }, { step: 1 });
    assert.equal(Object.keys(stats.colorBreakdown).length, 144);
    assert.deepEqual(
      [stats.required, stats.painted, stats.wrong, stats.missing],
      [432, 144, 144, 144]
    );
    for (let i = 0; i < 144; i++) {
      assert.deepEqual(stats.colorBreakdown[i + ',9,18'], {
        required: 3,
        painted: 1,
        wrong: 1,
        missing: 1,
        firstWrongPixel: [i + 13, 24],
        firstMissingPixel: [i + 13, 57],
      });
    }
  }
});
