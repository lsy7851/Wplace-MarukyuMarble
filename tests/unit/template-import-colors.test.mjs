// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { paintColors } from '../../src/utils/colorPalette.js';
import { loadSource } from '../aliased.mjs';
import { installCanvas, pixels } from '../archive/canvas.mjs';
import { exportLibrary, library, loadFormat } from '../archive/runtime.mjs';

const { applyImportColors, countImportColors, unpackTexture } = await loadSource(`
  export * from '@/utils/templateImportColors.js';
  export { unpackTexture } from '@/workers/textureCache.js';
`);
const api = await loadFormat();
const { inspectTemplateColors, createTemplateTiles } = api.useImageProcessing();
installCanvas();

const red = [255, 0, 0, 255];
const paintRed = [237, 28, 36, 255];
const black = [0, 0, 0, 255];
const clear = [0, 0, 0, 0];
const guide = [222, 250, 206, 255];
const rgba = (...colors) => Uint8ClampedArray.from(colors.flat());

async function png(width, height, data) {
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
  return canvas.convertToBlob();
}

async function preview(url) {
  const bitmap = await createImageBitmap(new Blob([Buffer.from(url.split(',')[1], 'base64')]));
  return pixels(bitmap).data;
}

test('all free and paid colors, guides and ignored alpha bypass every import choice', async () => {
  const colors = paintColors.map(({ rgb }) => [...rgb, 255]);
  const data = rgba(...colors, guide, clear, [255, 0, 0, 63], [0, 0, 0, 64]);
  const expected = {
    supportedPixels: colors.length + 1,
    unsupportedPixels: 0,
    hasPartialAlpha: false,
  };
  assert.deepEqual(countImportColors(data), expected);
  for (const mode of ['original', 'nearest', 'transparent']) {
    const copy = data.slice();
    applyImportColors(copy, mode);
    assert.deepEqual(copy, data);
  }
  const file = await png(data.length / 4, 1, data);
  assert.deepEqual(await inspectTemplateColors(file), expected);
});

test('nearest changes only unsupported paint targets and always produces exact palette entries', () => {
  const data = rgba(red, [255, 0, 0, 64], [1, 2, 3, 128], [255, 128, 115, 255], guide, black);
  assert.deepEqual(countImportColors(data), {
    supportedPixels: 1,
    unsupportedPixels: 4,
    hasPartialAlpha: true,
  });
  const masked = data.slice();
  applyImportColors(masked, 'transparent');
  assert.deepEqual(masked, rgba(clear, clear, clear, clear, guide, black));
  applyImportColors(data, 'nearest');
  assert.deepEqual(data, rgba(paintRed, paintRed, black, [250, 128, 114, 255], guide, black));
  assert.throws(() => applyImportColors(data, 'unknown'), /Invalid color mode/);

  const photo = new Uint8ClampedArray(9000 * 4);
  for (let i = 0; i < 9000; i++) photo.set([i & 255, i >> 8, 77, 255], i * 4);
  applyImportColors(photo, 'nearest');
  assert.equal(countImportColors(photo).supportedPixels, 9000);
});

test('inspection includes sparse edge pixels outside the thumbnail, releases the image and respects cancellation', async (t) => {
  const width = 1001,
    height = 257;
  const data = new Uint8ClampedArray(width * height * 4);
  data.set(black);
  data.set(red, 1000 * 4);
  data.set(red, data.length - 4);
  const file = await png(width, height, data);
  const decode = globalThis.createImageBitmap;
  let closed = 0;
  const controller = new AbortController();
  t.mock.method(globalThis, 'createImageBitmap', async (blob) => {
    const bitmap = await decode(blob);
    bitmap.close = () => closed++;
    if (closed === 1) controller.abort();
    return bitmap;
  });
  const result = await inspectTemplateColors(file);
  assert.equal(result.supportedPixels, 1);
  assert.equal(result.unsupportedPixels, 2);
  assert.equal(closed, 1);
  await assert.rejects(inspectTemplateColors(file, { signal: controller.signal }), {
    name: 'AbortError',
  });
  assert.equal(closed, 2);
});

test('each choice matches its preview, stored tiles, statistics and both backup formats across four tiles', async () => {
  const coords = [7, 8, 999, 999];
  const file = await png(2, 2, rgba(red, paintRed, red, black));
  const report = await inspectTemplateColors(file);
  assert.equal(report.unsupportedPixels, 2);
  const cases = [
    ['nearest', paintRed, { '237,28,36': 3, '0,0,0': 1 }],
    ['transparent', clear, { '237,28,36': 1, '0,0,0': 1 }],
    ['original', red, { '255,0,0': 2, '237,28,36': 1, '0,0,0': 1 }],
  ];
  for (const [colorMode, replacement, palette] of cases) {
    const progress = [];
    const { tiles, ...metadata } = await createTemplateTiles(file, coords, {
      colorMode,
      onProgress: (value) => progress.push(value),
    });
    const expected = rgba(replacement, paintRed, replacement, black);
    assert.deepEqual(progress, [25, 50, 75, 100]);
    assert.equal(metadata.thumbnail, report.previews[colorMode]);
    assert.deepEqual(await preview(metadata.thumbnail), expected);
    assert.deepEqual(metadata.colorPalette, palette);
    assert.equal(metadata.transparentPixelCount, colorMode === 'transparent' ? 2 : 0);
    assert.equal(metadata.validPixelCount, 4 - metadata.transparentPixelCount);
    const template = new api.Template({
      ...metadata,
      coords,
      displayName: 'Mixed',
      id: 'test',
      sortID: 0,
      authorID: 'AB',
    });
    const lib = library([{ template, tiles }]);
    for (const legacy of [false, true]) {
      const backup = await exportLibrary(api, lib, { legacy });
      const [entry] = await api.decodeArchive(JSON.parse(JSON.stringify(backup)));
      assert.deepEqual(entry.template.colorPalette, palette);
      assert.deepEqual(await preview(entry.template.thumbnail), expected);
      assert.equal(entry.tiles.size, 4);
      for (const { key, x, y } of api.Template.regions(coords, 2, 2)) {
        const sample = await api.sampleTemplate({ blob: entry.tiles.get(key) });
        const i = (y * 2 + x) * 4;
        assert.deepEqual(sample.data, expected.slice(i, i + 4));
      }
    }
  }
  const unmodified = await createTemplateTiles(file, coords);
  assert.deepEqual(unmodified.colorPalette, cases[2][2]);
});

test('conversion preserves the PNG guide and leaves no stray targets when all paint is removed', async () => {
  const file = await png(2, 1, rgba(guide, [255, 0, 0, 128]));
  const report = await inspectTemplateColors(file);
  assert.equal(report.hasPartialAlpha, true);
  assert.equal(report.supportedPixels, 0);
  assert.equal(report.unsupportedPixels, 1);
  for (const colorMode of ['transparent', 'nearest', 'original']) {
    const result = await createTemplateTiles(file, [0, 0, 0, 0], { colorMode });
    const blob = result.tiles.values().next().value;
    assert.equal(blob.type, 'image/png');
    const { data } = pixels(await createImageBitmap(blob));
    assert.deepEqual([...data.slice(0, 4)], [0, 0, 0, 32]);
    assert.deepEqual([...data.slice(4, 8)], clear);
    const expected =
      colorMode === 'nearest' ? paintRed : colorMode === 'original' ? [255, 0, 0, 128] : clear;
    assert.deepEqual([...data.slice(40, 44)], expected);
    assert.equal(result.validPixelCount, colorMode === 'transparent' ? 1 : 2);
    assert.deepEqual(
      result.colorPalette,
      colorMode === 'transparent' ? {} : { [expected.slice(0, 3).join(',')]: 1 }
    );
  }
});

test('the generation worker applies the selected mode before indexing and caching WebGL textures', async (t) => {
  const data = new Uint8ClampedArray(500 * 500 * 4);
  data.set(red);
  data.set(paintRed, 4);
  let result;
  globalThis.self = {
    postMessage: (value) => {
      result = value;
    },
  };
  t.after(() => {
    delete globalThis.self;
  });
  await loadSource("import '@/workers/templateGeneration.js';");
  await self.onmessage({
    data: {
      image: { width: 500, height: 500, data },
      step: 3,
      prepareTexture: true,
      colorMode: 'nearest',
    },
  });
  const cache = await unpackTexture(result.texture, { pixelX: 0, pixelY: 0 });
  assert.deepEqual(cache.data, rgba(paintRed, clear));
  assert.deepEqual([...cache.indices.slice(0, 3)], [0, 0, 1]);
  assert.equal(result.stats.colors.get(0xed1c24), 2);
  const saved = await api.sampleTemplate({ blob: result.blob });
  assert.deepEqual(saved.data.slice(0, 12), rgba(paintRed, paintRed, clear));
});
