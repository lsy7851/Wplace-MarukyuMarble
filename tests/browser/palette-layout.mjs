// SPDX-License-Identifier: MPL-2.0
import { openUsedColors } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, upload } from '../extension.mjs';

const paintPanel = `<section class="game-paint-panel" style="position:fixed;left:12px;right:12px;bottom:18px;height:164px">
  <div class="game-panel-surface">
    <header style="height:60px"><h2 style="margin:0">Paint pixel</h2></header>
    <div style="display:flex;gap:4px;padding:14px 24px">
      <button class="game-color-swatch" style="width:32px;height:32px;background:black" aria-label="Black"></button>
      <button class="game-color-swatch" style="width:32px;height:32px;background:gray;margin-left:36px" aria-label="Gray"></button>
      <button class="game-color-swatch" style="width:32px;height:32px;background:white;margin-left:72px" aria-label="White"></button>
    </div>
  </div>
</section>`;

async function checkClear(page, side, ids = ['bm-overlay']) {
  await page.waitForFunction(
    ({ side, ids }) => {
      const root = document.querySelector('marukyu-marble-ui').shadowRoot;
      const dock = document.querySelector('.game-paint-panel').getBoundingClientRect();
      return ids.every((id) => {
        const panel = root.getElementById(id);
        if (!panel || getComputedStyle(panel).visibility !== 'visible') return false;
        const bounds = panel.getBoundingClientRect();
        return (
          bounds.height > 0 &&
          bounds.top >= 0 &&
          bounds.bottom <= innerHeight &&
          (side === 'top' ? bounds.top >= dock.bottom : bounds.bottom <= dock.top)
        );
      });
    },
    { side, ids }
  );
  const covered = await page.locator('.game-paint-panel button').evaluateAll((buttons) =>
    buttons
      .filter((button) => {
        const r = button.getBoundingClientRect();
        return !button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      })
      .map((button) => button.getAttribute('aria-label'))
  );
  assert.deepEqual(covered, [], 'All swatches and Move must receive clicks at their centers');
}

test('the overlay leaves the palette clickable across moves, expansion and host replacement', async (t) => {
  const page = await extension(t, { width: 1384, height: 819 });
  await upload(
    page,
    await png(page, 3, 2, 'black', [
      [1, 0, 'white'],
      [2, 0, '#aaa'],
    ]),
    [1, 2, 0, 0]
  );
  const overlay = page.locator('#bm-overlay');
  const before = await overlay.boundingBox();
  await page.evaluate((html) => document.body.insertAdjacentHTML('beforeend', html), paintPanel);
  const dock = page.locator('.game-paint-panel');
  const move = page.locator('#bm-button-move');
  await move.waitFor();
  await checkClear(page, 'bottom');
  await page.keyboard.down('x');
  await dock.getByLabel('White').click();
  await page.keyboard.up('x');
  await openUsedColors(page);
  assert.ok(await page.getByLabel('Enhance White').isChecked());
  await page.locator('#bm-toggle-color-list').click();
  await page.getByTitle('Clear all highlights').click();
  await page.getByTitle('Clear all highlights').waitFor({ state: 'detached' });
  await dock.evaluate((node) => (node.style.height = '220px'));
  await checkClear(page, 'bottom');
  await move.click();
  await checkClear(page, 'top');
  await page.getByRole('button', { name: 'Minimize Marukyu Marble' }).click();
  await checkClear(page, 'top');
  await dock.evaluate((node, html) => (node.outerHTML = html), paintPanel);
  await page.getByRole('button', { name: 'Move palette down' }).waitFor();
  await checkClear(page, 'top');
  await move.click();
  await page.getByRole('button', { name: 'Expand Marukyu Marble' }).click();
  await checkClear(page, 'bottom');
  await dock.evaluate((node) => node.remove());
  await page.waitForFunction((height) => {
    const root = document.querySelector('marukyu-marble-ui').shadowRoot;
    return root.getElementById('bm-overlay').getBoundingClientRect().height === height;
  }, before.height);
  assert.deepEqual(await overlay.boundingBox(), before);
});

test('a raised palette clears the progress bar and pinned list on narrow screens', async (t) => {
  const page = await extension(t, { width: 1366, height: 768, html: paintPanel });
  await page.locator('#bm-button-settings-direct').click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.locator('#bm-top-bar-enabled').click();
  await settings.getByText('Apply Settings').click();
  await settings.waitFor({ state: 'hidden' });
  await upload(page, await png(page, 2, 1, 'black'), [1, 2, 0, 0]);
  await page.locator('#bm-button-color-filter').click();
  await page.getByTitle('Toggle Compact Color List').click();
  const filter = page.locator('#bm-color-filter-overlay');
  await filter.getByRole('button', { name: 'Close' }).click();
  await filter.waitFor({ state: 'hidden' });
  const ids = ['bm-overlay', 'bm-top-progress-bar', 'bmcf-compact-list'];
  await checkClear(page, 'bottom', ids);
  await page.locator('#bm-button-move').click();
  await page.setViewportSize({ width: 390, height: 740 });
  await checkClear(page, 'top', ids);
  await page.setViewportSize({ width: 640, height: 320 });
  await checkClear(page, 'top', ids);
  await page.locator('#bm-button-move').click();
  await checkClear(page, 'bottom', ids);
  // Even when there is no space for another control, the palette stays usable.
  const dock = page.locator('.game-paint-panel');
  await dock.evaluate((node) => (node.style.height = '290px'));
  for (const id of ids) await page.locator(`#${id}`).waitFor({ state: 'hidden' });
  await page.locator('#bm-button-move').click();
  await page.getByRole('button', { name: 'Move palette down' }).waitFor();
  await dock.evaluate((node) => (node.style.height = '164px'));
  await checkClear(page, 'top', ids);
  await page.locator('#bmcf-compact-list').getByRole('button', { name: 'Close' }).click();
  await page.locator('#bmcf-compact-list').waitFor({ state: 'hidden' });
  const body = page.locator('#bm-overlay-body');
  assert.ok(
    (await body.boundingBox()).height > 0,
    'The body should remain accessible by scrolling'
  );
  await page.locator('#bm-button-settings-direct').click();
  await page.getByRole('dialog', { name: 'Settings' }).waitFor();
});

test('a narrow palette only constrains overlapping panels and preserves the dragged position', async (t) => {
  const page = await extension(t, { width: 960, height: 600 });
  await page.getByRole('button', { name: 'Minimize Marukyu Marble' }).click();
  const panel = page.locator('#bm-overlay');
  const drag = page.locator('#bm-bar-drag');
  await drag.hover();
  await page.mouse.down();
  await page.mouse.move(180, 338, { steps: 6 });
  await page.mouse.up();
  const position = () =>
    panel.evaluate((element) => {
      const { x, y } = element.getBoundingClientRect();
      return { x, y };
    });
  const before = await position();
  assert.ok(before.y > 250);
  await page.evaluate(
    (html) => document.body.insertAdjacentHTML('beforeend', html),
    paintPanel.replace('left:12px', 'left:600px')
  );
  const dock = page.locator('.game-paint-panel');
  await page.locator('#bm-button-move').waitFor();
  assert.deepEqual(await position(), before);
  await dock.evaluate((node) => (node.style.left = '12px'));
  await checkClear(page, 'bottom');
  await dock.evaluate((node) => (node.hidden = true));
  await page.waitForFunction((y) => {
    const root = document.querySelector('marukyu-marble-ui').shadowRoot;
    return root.getElementById('bm-overlay').getBoundingClientRect().y === y;
  }, before.y);
  assert.deepEqual(await position(), before);
});
