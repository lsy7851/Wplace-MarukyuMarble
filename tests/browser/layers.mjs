// SPDX-License-Identifier: MPL-2.0
import { openManager } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, importFile, mockTiles, tile, downloadFile } from '../extension.mjs';

async function library(page) {
  const data = (await png(page, 3, 3, null, [[1, 1, 'black']])).toString('base64');
  const layers = [
    { name: 'A', disabledColors: ['0,0,0'] },
    { name: 'B', enhancedColors: ['0,0,0'], disabledColors: ['255,255,255'] },
    { name: 'C', enabled: false, disabledColors: ['255,255,255'] },
  ];
  await importFile(page, {
    whoami: 'SkirkMarble',
    templates: Object.fromEntries(
      layers.map((layer, index) => [
        index + ' !',
        { ...layer, coords: [1, 2, index, 0], tiles: { [`1,2,${index},0`]: data } },
      ])
    ),
  });
}

test('a layer keeps its own hidden dots, enhancements and error markers in a shared map tile', async (t) => {
  const page = await extension(t);
  let image = await png(page, 1000, 1000, null);
  await mockTiles(page, () => image);
  await library(page);
  const { samples } = await tile(page, 1, 2, [
    [1, 1],
    [4, 1],
    [4, 0],
    [7, 1],
  ]);
  assert.deepEqual(samples[0], [0, 0, 0, 0]);
  assert.deepEqual(samples[1], [0, 0, 0, 255]);
  assert.ok(samples[2][3] > 0);
  assert.deepEqual(samples[3], [0, 0, 0, 0]);
  image = await png(page, 1000, 1000, 'white');
  await page.locator('#bm-button-error-map').click();
  const {
    samples: [hidden, wrong, inactive],
  } = await tile(page, 1, 2, [
    [0, 0],
    [3, 0],
    [6, 0],
  ]);
  assert.deepEqual(hidden, [255, 255, 255, 255]);
  assert.ok(wrong[0] === 255 && wrong[1] < 55);
  assert.deepEqual(inactive, [255, 255, 255, 255]);
  assert.match(await page.locator('#bm-mini-tracker').innerText(), /0 \/ 2 pixels/);
});

test('global filtering changes one color on active layers without copying unrelated preferences', async (t) => {
  const page = await extension(t);
  await library(page);
  await page.locator('#bm-button-color-filter').click();
  const panel = page.locator('#bm-color-filter-overlay');
  const black = panel.getByRole('button', { name: 'Show Black', exact: true });
  assert.equal(await black.getAttribute('aria-pressed'), 'mixed');
  assert.ok(await panel.getByRole('checkbox', {name:'Enhance Black'}).evaluate(el => el.indeterminate));
  await black.click();
  assert.equal(await black.getAttribute('aria-pressed'), 'false');
  await panel.getByRole('button', { name: 'Close' }).click();
  await page.reload();
  await openManager(page);
  const file = await downloadFile(page, page.getByText('Export All', { exact: true }));
  const [a, b, c] = Object.values(JSON.parse(file.buffer.toString()).templates);
  assert.deepEqual(a.disabledColors, ['0,0,0']);
  assert.deepEqual(a.enhancedColors, []);
  assert.deepEqual(b.disabledColors, ['255,255,255', '0,0,0']);
  assert.deepEqual(b.enhancedColors, ['0,0,0']);
  assert.deepEqual(c.disabledColors, ['255,255,255']);
});
