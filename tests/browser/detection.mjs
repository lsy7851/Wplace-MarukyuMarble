// SPDX-License-Identifier: MPL-2.0
import { openManager, tab } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, upload, mockTiles, tile, downloadFile } from '../extension.mjs';

test('changing viewport bounds selects observations from one layer of a shared tile', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null, [[0, 0, 'black']]));
  await upload(page, await png(page, 1, 1, 'black'), [1024, 1024, 0, 0], 'Left.png');
  await upload(page, await png(page, 2, 1, 'black'), [1024, 1024, 900, 0], 'Right.png');
  await page.evaluate(() => {
    let west = -0.01,
      east = 0.01;
    const events = new EventTarget();
    window.mmmap = {
      getBounds: () => ({
        getWest: () => west,
        getEast: () => east,
        getNorth: () => 1,
        getSouth: () => -1,
      }),
      on: (name, listener) => events.addEventListener(name, listener),
      off: (name, listener) => events.removeEventListener(name, listener),
    };
    window.changeView = (w, e) => {
      west = w;
      east = e;
      events.dispatchEvent(new Event('moveend'));
    };
  });
  await tile(page, 1024, 1024);
  const progress = page.locator('#bm-mini-tracker');
  assert.match(await progress.innerText(), /Left[\s\S]*1 \/ 1 pixels/);
  await page.evaluate(() => window.changeView(0.15, 0.17));
  assert.match(await progress.innerText(), /Right[\s\S]*0 \/ 2 pixels/);
  const correction = await tab(page, 'Correction');
  await correction.getByText('2 active templates').waitFor();
  await correction.locator('#mm-review-missing').click();
  await correction.getByText('1 region · 2 pixels').waitFor();
  await correction.getByRole('button', { name: 'Region list' }).click();
  const missing = page.getByRole('dialog', { name: 'Unpainted regions' });
  await missing.getByText('1 region · 2 pixels').waitFor();
  await missing.getByRole('button', { name: 'Close', exact: true }).click();
  await tab(page, 'Work');
  assert.match(await progress.innerText(), /Right[\s\S]*0 \/ 2 pixels/);
  assert.deepEqual(await progress.locator('#mm-work-counts dd').allTextContents(), ['0', '2']);
  await page.locator('#bm-button-color-filter').click();
  const filters = page.locator('#bm-color-filter-overlay');
  await filters.getByRole('button', { name: 'Show Black', exact: true }).click();
  await filters.getByText('Close', { exact: true }).click();
  await page.evaluate(() => window.changeView(-1, 1));
  assert.match(await progress.innerText(), /1 \/ 3 pixels/);
  await openManager(page);
  const file = await downloadFile(page, page.getByText('Export All', { exact: true }));
  const [left, right] = Object.values(JSON.parse(file.buffer.toString()).templates);
  assert.deepEqual(left.disabledColors, []);
  assert.deepEqual(right.disabledColors, ['0,0,0']);
});

test('when map bounds are unavailable cached tile visits update focus and the preference persists', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, 'black'));
  await upload(page, await png(page, 1, 1, 'black'), [3, 4, 0, 0], 'first.png');
  await upload(page, await png(page, 2, 1, 'white'), [6, 7, 0, 0], 'second.png');
  const progress = page.locator('#bm-mini-tracker');
  await tile(page, 3, 4);
  assert.match(await progress.innerText(), /first[\s\S]*1 \/ 1 pixels/);
  await tile(page, 6, 7);
  assert.match(await progress.innerText(), /second[\s\S]*0 \/ 2 pixels/);
  await tile(page, 3, 4);
  assert.match(await progress.innerText(), /first[\s\S]*1 \/ 1 pixels/);
  await page.locator('#bm-button-settings-direct').click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.locator('#bm-smart-detection').uncheck();
  await settings.getByText('Save and close').click();
  await settings.waitFor({ state: 'hidden' });
  assert.match(await progress.innerText(), /1 \/ 3 pixels/);
  await page.reload();
  await tile(page, 3, 4);
  assert.match(await progress.innerText(), /1 \/ 3 pixels/);
});
