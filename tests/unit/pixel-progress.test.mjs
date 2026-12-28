// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { indexColors } from '../../src/workers/templateDots.js';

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
