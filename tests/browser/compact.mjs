// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, mockTiles, upload, tile } from '../extension.mjs';

test('the compact list stays independent, synchronizes with the grid and restores preferences', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await upload(page, await png(page, 2, 1, 'black'), [0, 0, 1, 1]);
  const panel = page.locator('#bm-color-filter-overlay');
  const compact = page.locator('#bmcf-compact-list');
  const pin = panel.getByTitle('Toggle Compact Color List');
  const open = async () => {
    await page.locator('#bm-button-color-filter').click();
    await pin.click();
    await compact.waitFor();
  };
  await open();
  await panel.getByTitle('Switch to Grid view').click();
  await panel.getByTitle('Switch to List view').waitFor();
  assert.equal(await pin.getAttribute('aria-pressed'), 'true');
  const search = compact.getByPlaceholder('Search colors...');
  await search.fill('black');
  assert.equal(await compact.locator('[data-color-rgb]').count(), 1);
  assert.equal(await panel.getByPlaceholder('Search colors...').inputValue(), '');
  const visible = compact.getByRole('button', { name: 'Show Black', exact: true });
  const enhanced = compact.getByRole('checkbox', { name: 'Enhance Black', exact: true });
  await visible.click();
  assert.equal(
    await panel
      .getByRole('button', { name: 'Show Black', exact: true })
      .getAttribute('aria-pressed'),
    'false'
  );
  assert.ok(await enhanced.isDisabled());
  await compact.getByText('Enable All').click();
  await enhanced.check();
  assert.ok(await panel.locator('[id="enhanced-0,0,0"]').isChecked());
  await panel.getByRole('button', { name: 'Open settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByText('Close', { exact: true }).click();
  await panel.getByText('Close', { exact: true }).click();
  await panel.waitFor({ state: 'hidden' });
  await visible.press('Control+f');
  assert.ok(await search.evaluate((input) => input.matches(':focus') && input.selectionEnd === 5));
  await search.press('Escape');
  assert.equal(await search.inputValue(), '');
  await compact.locator('select').selectOption('enhanced');
  assert.equal(await compact.locator('[data-color-rgb]').count(), 1);
  await tile(page, 0, 0);
  assert.match(await compact.innerText(), /0\/2.*2 left/);
  await compact.getByRole('button', { name: 'Collapse color list' }).click();
  await compact.getByRole('button', { name: 'Expand color list' }).waitFor();
  assert.equal(await search.count(), 0);
  await page.reload();
  await open();
  await compact.getByRole('button', { name: 'Expand color list' }).click();
  assert.equal(await compact.locator('select').inputValue(), 'enhanced');
  assert.ok(await enhanced.isChecked());
  await compact.getByRole('button', { name: 'Close' }).click();
  await compact.waitFor({ state: 'hidden' });
  assert.equal(await pin.getAttribute('aria-pressed'), 'false');
});

test('the compact list only changes state after storage succeeds and allows retry', async (t) => {
  const page = await extension(t);
  await page.locator('#bm-button-color-filter').click();
  await page.getByTitle('Toggle Compact Color List').click();
  const compact = page.locator('#bmcf-compact-list');
  const toggle = compact.locator('[aria-expanded]');
  await page.evaluate(() => {
    const post = window.postMessage.bind(window);
    window.postMessage = (msg, ...args) => {
      if (msg?.source !== 'marukyu-marble-main-storage' || !msg.payload?.items?.mmCompactCollapsed)
        return post(msg, ...args);
      window.postMessage = post;
      window.rejectCollapse = () =>
        post(
          {
            source: 'marukyu-marble-isolated-storage',
            id: msg.id,
            success: false,
            error: 'Quota reached',
          },
          '*'
        );
    };
  });
  await toggle.click();
  await page.waitForFunction(() => Boolean(window.rejectCollapse));
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  assert.ok(await toggle.isDisabled());
  await page.evaluate(() => window.rejectCollapse());
  await compact.locator('[aria-expanded]:enabled').waitFor();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  assert.match(await page.locator('#bm-error-notice [role="alert"]').innerText(), /Could not save color filter/);
  await toggle.click();
  await compact.locator('[aria-expanded="false"]').waitFor();
  assert.deepEqual(await page.evaluate(() => chrome.storage.sync.get('mmCompactCollapsed')), {
    mmCompactCollapsed: true,
  });
});

test('dragging and resizing keep the compact panel reachable in a short viewport', async (t) => {
  const page = await extension(t, { width: 820, height: 480 });
  await page.locator('#bm-button-color-filter').click();
  await page.getByTitle('Toggle Compact Color List').click();
  const compact = page.locator('#bmcf-compact-list');
  const handle = compact.locator('[data-drag-handle] h3');
  await handle.hover();
  await page.mouse.down();
  await page.mouse.move(400, 90, { steps: 6 });
  await page.mouse.up();
  assert.ok((await compact.boundingBox()).x < 400);
  await page.setViewportSize({ width: 320, height: 260 });
  await page.waitForFunction(() => {
    const root = document.querySelector('marukyu-marble-ui').shadowRoot;
    const rect = root.querySelector('#bmcf-compact-list').getBoundingClientRect();
    return (
      rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight
    );
  });
  await compact.getByRole('button', { name: 'Close' }).click();
  await compact.waitFor({ state: 'hidden' });
});
