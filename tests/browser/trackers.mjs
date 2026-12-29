// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { extension, png, mockTiles, upload, tile } from '../extension.mjs';

test('top and mini trackers follow the same progress and independent visibility options', async (t) => {
  const page = await extension(t, { width: 320, height: 520 });
  const top = page.locator('#bm-top-progress-bar');
  const mini = page.locator('#bm-mini-tracker');
  const minimize = page.getByRole('button', { name: 'Minimize Marukyu Marble' });
  const expand = page.getByRole('button', { name: 'Expand Marukyu Marble' });
  async function settings(...ids) {
    await page.locator('#bm-button-settings-direct').click();
    const modal = page.getByRole('dialog', { name: 'Settings' });
    for (const id of ids) await modal.locator('#bm-' + id).click();
    await modal.getByText('Apply Settings').click();
    await modal.waitFor({ state: 'hidden' });
  }
  assert.equal(await top.count(), 0);
  await minimize.click();
  assert.equal(await mini.count(), 0);
  await expand.click();
  await settings('top-bar-enabled', 'collapse-min');
  assert.equal(await top.count(), 0);
  await mockTiles(page, await png(page, 1000, 1000, null, [[0, 0, 'black']]));
  await upload(page, await png(page, 3, 1, 'black'), [5, 6, 0, 0]);
  await tile(page, 5, 6);
  assert.equal(await top.getAttribute('aria-valuenow'), '33.33');
  assert.match(await top.innerText(), /1\s+\/\s+3\s+• 33.33%/);
  assert.match(await mini.innerText(), /1 \/ 3 pixels/);
  await page.waitForFunction(() => {
    const root = document.querySelector('marukyu-marble-ui').shadowRoot;
    const bar = root.querySelector('#bm-top-progress-bar').getBoundingClientRect();
    const panel = root.querySelector('#bm-overlay').getBoundingClientRect();
    return bar.bottom <= panel.top && panel.bottom <= innerHeight;
  });
  await minimize.click();
  assert.match(await mini.innerText(), /33.33%\s+2 left/);
  assert.ok((await page.locator('#bm-overlay').boundingBox()).width <= 72);
  await page.reload();
  await tile(page, 5, 6);
  assert.equal(await top.getAttribute('aria-valuenow'), '33.33');
  await settings('mini-tracker-enabled');
  assert.equal(await mini.count(), 0);
  assert.ok(await top.isVisible());
  await settings('top-bar-enabled');
  assert.equal(await top.count(), 0);
});
