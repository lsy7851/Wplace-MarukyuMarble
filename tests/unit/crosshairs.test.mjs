// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const { outputFiles } = await build({
  stdin: {
    contents: `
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
const { createCrosshairSettings, crosshairPadding, useEnhancedRendering } = await import(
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
