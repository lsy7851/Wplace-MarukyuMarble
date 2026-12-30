// SPDX-License-Identifier: MPL-2.0
import { tab, openCoordinates, openTools } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, mockTiles, png, tile } from '../extension.mjs';

test('drag mode controls the full overlay while inputs and the drag bar keep their behavior', async (t) => {
  const page = await extension(t);
  const left = async () => (await page.locator('#bm-overlay').boundingBox()).x;
  const drag = async (selector) => {
    const target = page.locator(selector);
    await target.hover();
    const bounds = await target.boundingBox();
    const before = await left();
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width / 2 + 90, bounds.y + bounds.height / 2, {
      steps: 6,
    });
    await page.mouse.up();
    return (await left()) - before;
  };
  assert.ok((await drag('#bm-title-container h1')) > 80);
  await openCoordinates(page);
  assert.equal(await drag('#bm-dest-input-tx'), 0);
  await tab(page, 'Work');
  await page.locator('#bm-button-settings-direct').click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByText('Drag Bar Only', { exact: true }).click();
  await settings.getByText('Apply Settings').click();
  await settings.waitFor({ state: 'hidden' });
  assert.equal(await drag('#bm-title-container h1'), 0);
  assert.ok((await drag('#bm-bar-drag')) > 80);
  await page.reload();
  assert.equal(await drag('#bm-title-container h1'), 0);
});

test('a declined discard keeps the dialog and preview open and confirming restores visibility', async (t) => {
  const page = await extension(t);
  await openTools(page);
  const name = page.locator('#bm-user-name');
  await name.waitFor();
  await page.locator('#bm-button-settings-direct').click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('checkbox', { name: 'Show account details under More' }).uncheck();
  assert.equal(await name.count(), 0);
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.keyboard.press('Escape');
  assert.ok(await settings.isVisible());
  assert.equal(await name.count(), 0);
  page.once('dialog', (dialog) => dialog.accept());
  await settings.getByRole('button', { name: 'Close' }).click();
  await settings.waitFor({ state: 'hidden' });
  await name.waitFor();
});

test('debug output is opt-in and visibility and diagnostics survive a reload', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  const logs = [];
  const actions = [];
  page.on('console', (message) => {
    if (message.type() === 'debug' && message.text().includes('[Marukyu Marble] Error Map'))
      actions.push(message.text());
    if (message.text().includes('[Marukyu Marble] Tile')) logs.push(message.text());
  });
  await tile(page, 2, 3);
  assert.equal(logs.length, 0);
  const toggle = page.locator('#bm-button-error-map');
  await toggle.click();
  await page.locator('#bm-button-error-map[aria-pressed="true"]').waitFor();
  assert.deepEqual(actions, []);
  assert.equal(await page.locator('#bm-overlay textarea, #bm-error-notice').count(), 0);
  await page.locator('#bm-button-settings-direct').click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('checkbox', { name: 'Show account details under More' }).uncheck();
  await settings.locator('#bm-debug-logging').check();
  await settings.getByText('Apply Settings').click();
  await settings.waitFor({ state: 'hidden' });
  await page.reload();
  await page.locator('#bm-overlay').waitFor();
  await tile(page, 2, 3);
  assert.equal(await page.locator('#bm-user-name').count(), 0);
  const message = page.waitForEvent('console', (entry) => entry.text().includes('Error Map disabled'));
  await toggle.click();
  await message;
  assert.deepEqual(actions, ['[Marukyu Marble] Error Map disabled']);
  assert.equal(await page.locator('#bm-overlay textarea, #bm-error-notice').count(), 0);
  assert.match(logs.at(-1) ?? '', /Tile processed in [\d.]+ ms \(\d+ bytes\)/);
});

test('the overlay has shadow styles even when the page cannot fetch extension CSS', async (t) => {
  const page = await extension(t);
  const result = await page.locator('#bm-overlay').evaluate((overlay) => {
    const style = getComputedStyle(overlay);
    return [
      style.position,
      style.display,
      overlay.offsetWidth,
      getComputedStyle(document.body).position,
    ];
  });
  assert.deepEqual(result, ['fixed', 'flex', 328, 'static']);
  assert.equal(
    await page.locator('#bm-input-tx').evaluate((field) => getComputedStyle(field).appearance),
    'textfield'
  );
  await page.evaluate(() => window.postMessage(null, '*'));
  await page.locator('#bm-button-settings-direct').click();
  await page.getByRole('dialog', { name: 'Settings' }).waitFor();
});

test('settings group account visibility and put progress controls above the color list', async (t) => {
  const page = await extension(t);
  await page.locator('#bm-button-settings-direct').click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  for (const name of ['Information Header','Template Header','Username','Droplets','Next Level','Full Charge']) {
    assert.equal(await dialog.getByRole('checkbox', { name, exact:true }).count(),0);
  }
  await dialog.getByRole('checkbox', {name:'Show account details under More'}).waitFor();
  await dialog.getByText('Cancel',{exact:true}).click();
  await dialog.waitFor({state:'hidden'});
  await page.locator('#bm-button-color-filter').click();
  const filter = page.locator('#bm-color-filter-overlay');
  const first = await filter.getByText('Progress and crosshairs').boundingBox();
  const colors = await filter.getByRole('textbox',{name:'Search colors'}).boundingBox();
  assert.ok(first.y < colors.y);
});
