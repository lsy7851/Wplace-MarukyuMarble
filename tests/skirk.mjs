// SPDX-License-Identifier: MPL-2.0
import { openManager } from './workspace.mjs';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { build } from 'esbuild';
import { downloadFile, extension, importFile, mockTiles, png, tile, upload } from './extension.mjs';

// The optional comparison runs a local copy of Skirk's template code inside
// the fixture page only. Neither production target bundles the comparison.
const source = process.env.SKIRK_SOURCE;
if (!source) throw new Error('Set SKIRK_SOURCE to a local Skirk Marble 1.0.0 checkout.');
const { outputFiles } = await build({
  entryPoints: [resolve(source, 'src/templateManager.js')],
  write: false,
  bundle: true,
  format: 'iife',
  globalName: 'Skirk',
  platform: 'browser',
});

async function withSkirk(page) {
  await page.addScriptTag({ content: outputFiles[0].text });
  await page.evaluate(() => {
    window.skirkManager = new window.Skirk.default('Skirk Marble', '1.0.0', {
      handleDisplayStatus() {},
    });
  });
}

async function exportSingle(page) {
  await openManager(page);
  await page.getByLabel('JSON format').selectOption({ label: 'Skirk Marble (full image)' });
  const file = await downloadFile(page, page.getByTitle('Export this template as JSON'));
  return JSON.parse(file.buffer.toString());
}

test('an original Skirk template round trips through Marukyu without changing its six PNG chunks', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await withSkirk(page);
  const image = await png(page, 1011, 14, 'black', [
    [2, 1, 'white'],
    [5, 5, '#deface'],
    [8, 5, '#ed1c24'],
  ]);
  const original = await page.evaluate(async (encoded) => {
    const manager = window.skirkManager;
    manager.userID = 12345;
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    const file = new File([bytes], 'sky.png', { type: 'image/png' });
    await manager.createTemplate(file, '하늘', [1037, 704, 997, 995]);
    const entry = Object.values(manager.templatesJSON.templates)[0];
    entry.disabledColors = ['255,255,255'];
    entry.enhancedColors = ['237,28,36'];
    return manager.exportAllTemplatesJSON();
  }, image.toString('base64'));
  const [id] = Object.keys(original.templates);
  const raw = original.templates[id];
  assert.equal(Object.keys(raw.tiles).length, 6);

  await importFile(page, original);
  await page.reload();
  await page.locator('#bm-overlay').waitFor();
  for (const [x, y, px, py] of [
    [1037, 704, 997, 995],
    [1039, 704, 7, 995],
    [1037, 705, 997, 8],
    [1039, 705, 7, 8],
    [1038, 704, 2, 998],
    [1038, 705, 4, 3],
  ]) {
    const result = await tile(page, x, y, [[px * 3 + 1, py * 3 + 1]]);
    assert.deepEqual(result.samples, [[0, 0, 0, 255]]);
  }
  const hidden = await tile(page, 1037, 704, [[999 * 3 + 1, 996 * 3 + 1]]);
  assert.deepEqual(hidden.samples, [[0, 0, 0, 0]]);
  const archive = await exportSingle(page);
  const record = archive.templates[id];
  for (const field of [
    'coords',
    'name',
    'createdAt',
    'pixelCount',
    'disabledColors',
    'enhancedColors',
    'enabled',
    'tiles',
  ]) {
    assert.deepEqual(record[field], raw[field], field);
  }
  assert.deepEqual([record.imageWidth, record.imageHeight], [1011, 14]);

  await withSkirk(page);
  const result = await page.evaluate(async (json) => {
    const manager = window.skirkManager;
    await manager.importFromObject(json);
    return manager.templatesArray.map((t) => [
      t.displayName,
      t.coords,
      t.getDisabledColors(),
      t.getEnhancedColors(),
      Object.keys(t.chunked).length,
    ]);
  }, archive);
  assert.deepEqual(result, [['하늘', [1037, 704, 997, 995], ['255,255,255'], ['237,28,36'], 6]]);
});

test('Skirk renders a new Marukyu image across a tile boundary', async (t) => {
  const page = await extension(t);
  await upload(page, await png(page, 2, 1, 'black', [[1, 0, 'white']]), [3, 4, 999, 0]);
  const archive = await exportSingle(page);
  await withSkirk(page);
  const samples = await page.evaluate(async (json) => {
    const manager = window.skirkManager;
    await manager.importFromObject(json);
    const board = new OffscreenCanvas(1000, 1000);
    board.getContext('2d');
    const blank = await board.convertToBlob();
    const ctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    const results = [];
    for (const [x, px] of [
      [3, 999],
      [4, 0],
    ]) {
      const rendered = await manager.drawTemplateOnTile(blank, [x, 4]);
      const bitmap = await createImageBitmap(rendered);
      ctx.clearRect(0, 0, 1, 1);
      ctx.drawImage(bitmap, px * 3 + 1, 1, 1, 1, 0, 0, 1, 1);
      bitmap.close();
      results.push([...ctx.getImageData(0, 0, 1, 1).data]);
    }
    return results;
  }, archive);
  assert.deepEqual(samples, [
    [0, 0, 0, 255],
    [255, 255, 255, 255],
  ]);
});
