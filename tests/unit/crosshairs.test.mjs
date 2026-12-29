// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { shapeOffsets } from '../../src/composables/rendering/crosshairShape.js';

const { outputFiles } = await build({
  stdin: {
    contents: `
      export { crosshairEdges, splitCrosshairs, crosshairRuns } from '@/composables/rendering/crosshairEdges.js';
      export { createCrosshairSettings } from '@/stores/settings/crosshairSettings.js';
      export { crosshairPadding, useEnhancedRendering } from '@/composables/rendering/useEnhancedRendering.js';
    `,
    resolveDir: resolve('.'),
  },
  alias: { '@': resolve('src') },
  bundle: true,
  format: 'esm',
  write: false,
});
const {
  createCrosshairSettings,
  crosshairPadding,
  useEnhancedRendering,
  crosshairEdges,
  splitCrosshairs,
  crosshairRuns,
} = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
);

test('extended radius preserves existing values and constrains stored and edited sizes', () => {
  const settings = createCrosshairSettings();
  assert.equal(settings.crosshairRadius.value, 16);
  for (const [input, expected] of [
    [12, 12],
    [32, 32],
    [66.9, 67],
    [96, 96],
    [1111, 96],
    [0, 12],
    ['invalid', 16],
  ]) {
    settings.loadFromStorage({ mmCrosshairRadius: input });
    assert.equal(settings.crosshairRadius.value, expected);
    assert.equal(settings.getStorageData({ crosshairRadius: input }).mmCrosshairRadius, expected);
  }
  assert.equal(settings.getStorageData({ crosshairBorder: true }).mmCrosshairRadius, undefined);
  settings.resetToDefaults();
  assert.equal(settings.crosshairRadius.value, 16);
});

const black = '0,0,0';
const filters = { disabledColors: [], enhancedColors: [black] };
const style = {
  crosshairColor: { rgb: [42, 71, 200], alpha: 187 },
  crosshairRadius: 96,
  crosshairEnhancedSize: true,
};
function surface(count) {
  const width = count * 3;
  const image = { width, height: 3, data: new Uint8ClampedArray(width * 3 * 4) };
  const board = { width: 1000, stride: count, data: new Uint8ClampedArray(count * 4) };
  const pixel = (x, y = 1) =>
    Array.from(image.data.slice((y * width + x) * 4, (y * width + x + 1) * 4));
  return { image, board, pixel };
}

test('a 96px arm reaches exactly 32 map cells and clips at image boundaries', () => {
  assert.equal(crosshairPadding(style, filters), 32);
  assert.equal(crosshairPadding({ ...style, crosshairEnhancedSize: false }, filters), 0);
  const { image, board, pixel } = surface(67);
  const marks = useEnhancedRendering(style).createEnhancement(filters, image, board, {
    pixelX: 0,
    pixelY: 0,
  });
  marks.mark(100, 1, black, 'missing');
  marks.apply();
  const arm = [42, 71, 200, 187];
  for (const x of [4, 196]) assert.deepEqual(pixel(x), arm);
  for (const x of [3, 100, 197]) assert.deepEqual(pixel(x), [0, 0, 0, 0]);
  assert.deepEqual(pixel(100, 0), arm);
  assert.deepEqual(pixel(100, 2), arm);
});

test('paint visibility defaults off, survives a settings round trip and respects partial updates', () => {
  const settings = createCrosshairSettings();
  assert.equal(settings.crosshairOverArt.value, false);
  settings.loadFromStorage({ mmCrosshairOverArt: 'false' });
  assert.equal(settings.crosshairOverArt.value, false);
  settings.loadFromStorage({ mmCrosshairOverArt: true });
  settings.loadFromStorage({ mmCrosshairBorder: true });
  assert.equal(settings.getStorageData().mmCrosshairOverArt, true);
  assert.equal(settings.getStorageData({ crosshairBorder: true }).mmCrosshairOverArt, undefined);
  settings.resetToDefaults();
  assert.equal(settings.crosshairOverArt.value, false);
});

test('only crosshairs may cover paint, never other dots, and wrong-color arms keep their exception', () => {
  for (const crosshairOverArt of [true, false]) {
    for (const kind of ['wrong', 'missing']) {
      const { image, board, pixel } = surface(4);
      const center = [83, 100, 17, 255];
      image.data.set(center, (image.width + 7) * 4);
      board.data[7] = 255;
      const marks = useEnhancedRendering({
        ...style,
        crosshairOverArt,
        enhanceWrongColors: true,
      }).createEnhancement(filters, image, board, { pixelX: 0, pixelY: 0 });
      marks.mark(1, 1, black, kind);
      marks.apply();
      const arm = [42, 71, 200, 187];
      assert.deepEqual(pixel(4), crosshairOverArt || kind === 'wrong' ? arm : [0, 0, 0, 0]);
      assert.deepEqual(pixel(7), center);
      assert.deepEqual(pixel(10), arm);
      assert.equal(board.data[7], 255);
    }
  }
});

function edgeAt(x, y, change = {}) {
  const image = { width: 1, height: 1, data: Uint8Array.of(0, 0, 0, 255) };
  const coords = { pixelX: x, pixelY: y };
  const board = { width: 1000, offset: -y * 1000 - x, data: Uint8Array.of(0, 0, 0, 0) };
  return crosshairEdges(style, { ...filters, coords, ...change }, image, board, 1);
}

test('each arm crosses one seam, stops at the requested distance and never counts a diagonal tile', () => {
  const edges = edgeAt(0, 0);
  const parts = splitCrosshairs(12, 12, [edges], 96);
  assert.deepEqual([...parts.keys()].sort(), ['11,12', '12,11', '12,12']);
  const quads = (name) => [...crosshairRuns(parts.get(name), true)];
  assert.deepEqual(quads('11,12'), [2905, 1, 95, 1]);
  assert.deepEqual(quads('12,11'), [1, 2905, 1, 95]);
  assert.deepEqual(quads('12,12'), [3, 1, 95, 1, 1, 3, 1, 95]);
  assert.equal(edgeAt(0, 0, { disabledColors: [black] }), undefined);
  assert.equal(edgeAt(0, 0, { enhancedColors: [] }), undefined);
  const boundary = splitCrosshairs(0, 0, [edges], 12);
  assert.ok(boundary.has('2047,0'));
  assert.ok(!boundary.has('0,-1'));
});

test('a continuation can begin inside its own tile, cross into a painted neighbor and protect a dot', () => {
  const parts = splitCrosshairs(0, 0, [edgeAt(998, 999)], 12);
  const lines = parts.get('1,0');
  const board = { width: 1000, data: new Uint8Array(4e6) };
  board.data[(999000 + 1) * 4 + 3] = 255;
  const dots = [{ x: 2, y: 999, width: 1, height: 1, data: Uint8Array.of(0, 0, 0, 255) }];
  assert.deepEqual([...crosshairRuns(lines, false, board, dots)], [0, 2998, 3, 1, 6, 2998, 1, 1]);
  assert.deepEqual([...crosshairRuns([...lines, ...lines], true, board, dots)], [0, 2998, 7, 1]);
  assert.deepEqual([...crosshairRuns(parts.get('0,1'), true)], [2995, 0, 1, 11]);
});

test('shape selection persists and rejects unrecognized values', () => {
  const store = createCrosshairSettings();
  assert.equal(store.getStorageData().mmCrosshairShape, 'cross');
  for (const name of ['diagonal', 'circle']) {
    store.loadFromStorage({ mmCrosshairShape: name });
    assert.equal(store.crosshairShape.value, name);
    assert.equal(store.getStorageData().mmCrosshairShape, name);
  }
  assert.equal(store.getStorageData({ crosshairShape: 'unknown' }).mmCrosshairShape, undefined);
  store.resetToDefaults();
  assert.equal(store.crosshairShape.value, 'cross');
});

test('X and circle extensions reproduce the same pixel set over all four tile seams', () => {
  for (const crosshairShape of ['diagonal', 'circle']) {
    for (const radius of [12, 16, 31, 96]) {
      const image = { width: 1, height: 1, data: Uint8Array.of(0, 0, 0, 255) };
      const board = { width: 1000, data: new Uint8Array(4) };
      const chunk = { ...filters, coords: { pixelX: 0, pixelY: 0 } };
      const edge = crosshairEdges(
        { ...style, crosshairShape, crosshairRadius: radius },
        chunk,
        image,
        board,
        1
      );
      const pieces = splitCrosshairs(1, 1, [edge], radius);
      const actual = new Set();
      for (const [name, lines] of pieces) {
        const [tx, ty] = name.split(',').map(Number);
        const rect = crosshairRuns(lines, true);
        for (let i = 0; i < rect.length; i += 4) {
          for (let x = 0; x < rect[i + 2]; x++) {
            actual.add(
              [(tx - 1) * 3000 + rect[i] + x - 1, (ty - 1) * 3000 + rect[i + 1] - 1].join(',')
            );
          }
        }
      }
      const expected = new Set();
      const offsets = shapeOffsets(crosshairShape, radius);
      for (let i = 0; i < offsets.length; i += 2) {
        const dx = offsets[i],
          dy = offsets[i + 1];
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) expected.add([dx, dy].join(','));
      }
      assert.deepEqual(actual, expected);
    }
  }
});
