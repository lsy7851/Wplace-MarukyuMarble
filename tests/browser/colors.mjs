// SPDX-License-Identifier: MPL-2.0
import { openUsedColors } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, mockTiles, upload, tile } from '../extension.mjs';

test('progress counts each visible template pixel once and keeps filtering independent', async (t) => {
  const page = await extension(t);
  await mockTiles(
    page,
    await png(page, 1000, 1000, null, [
      [0, 0, 'black'],
      [1, 0, 'black'],
    ])
  );
  const colors = page.locator('#bm-color-list');
  await page.getByText('Add your first template').waitFor();
  await upload(
    page,
    await png(page, 3, 1, null, [
      [0, 0, 'black'],
      [1, 0, 'white'],
    ]),
    [20, 30, 0, 0]
  );
  await upload(page, await png(page, 1, 1, 'black'), [20, 30, 3, 0], 'second.png');
  await tile(page, 20, 30);
  await openUsedColors(page);
  const tracker = page.locator('#bm-mini-tracker');
  assert.match(await tracker.innerText(), /33.33%\s+1 \/ 3 pixels painted/);
  assert.match(await colors.innerText(), /Black\s+1 \/ 2/);
  assert.doesNotMatch(await colors.innerText(), /Transparent/);
  await page.locator('#bm-button-color-filter').click();
  const panel = page.locator('#bm-color-filter-overlay');
  const show = panel.getByRole('button', { name: 'Show Black', exact: true });
  await show.click();
  assert.equal(await show.getAttribute('aria-pressed'), 'false');
  assert.deepEqual(
    (
      await tile(page, 20, 30, [
        [10, 1],
        [4, 1],
      ])
    ).samples,
    [
      [0, 0, 0, 0],
      [255, 255, 255, 255],
    ]
  );
  assert.match(await tracker.innerText(), /1 \/ 3 pixels/);
  await panel.locator('#bm-enhance-wrong').check();
  assert.match(await tracker.innerText(), /1 \/ 3 pixels/);
  await panel.locator('#bm-include-wrong-progress').check();
  await panel.locator('#bm-include-wrong-progress:enabled:checked').waitFor();
  assert.match(await tracker.innerText(), /66.67%\s+2 \/ 3 pixels/);
  await show.locator('..').getByTitle('Click to exclude from progress').click();
  assert.match(await tracker.innerText(), /2 \/ 3 pixels/);
  await panel.getByRole('button', { name: 'Close' }).click();
  await panel.waitFor({ state: 'hidden' });
  await page.locator('#bm-button-color-filter').click();
  await show.locator('..').getByTitle('Click to exclude from progress').click();
  await panel.getByRole('button', { name: 'Update Stats', exact: true }).click();
  await panel.locator('button:enabled').filter({ hasText: 'Update Stats' }).waitFor();
  assert.match(await tracker.innerText(), /100%\s+1 \/ 1 pixels/);
  await panel.getByTitle('Switch to List view').click();
  await panel.locator('select').selectOption('name-desc');
  await panel.locator('select:enabled').waitFor();
  await page.reload();
  await openUsedColors(page);
  await colors.getByText('Black', { exact: true }).waitFor();
  await tile(page, 20, 30);
  await page.locator('#bm-button-color-filter').click();
  await panel.getByTitle('Switch to Grid view').waitFor();
  assert.equal(await panel.locator('select').inputValue(), 'name-desc');
  assert.equal(await page.locator('#bm-color-sort').inputValue(), 'default');
  assert.equal(await show.getAttribute('aria-pressed'), 'false');
  assert.ok(await panel.locator('#bm-enhance-wrong').isChecked());
  assert.ok(await panel.locator('#bm-include-wrong-progress').isChecked());
  assert.match(await tracker.innerText(), /1 \/ 1 pixels/);
  await show.locator('..').getByTitle('Click to include in progress').click();
  await panel.getByRole('button', { name: 'Apply Colors', exact: true }).click();
  await panel.waitFor({ state: 'hidden' });
  assert.match(await tracker.innerText(), /2 \/ 3 pixels/);
});

test('batch visibility honors the menu search and refreshes only the paint layer', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await upload(page, await png(page, 2, 1, 'black', [[1, 0, 'white']]), [1, 2, 0, 0]);
  await page.evaluate(() => {
    window.refreshes = [];
    window.mmmap = {
      getStyle: () => ({
        sources: { terrain: { type: 'raster' }, 'pixel-art-layer': { type: 'raster' } },
      }),
      refreshTiles: (id) => window.refreshes.push(id),
    };
  });
  await openUsedColors(page);
  const query = page.locator('#bm-color-search');
  const toggle = page.locator('#bm-color-toggle-all');
  for (const name of ['White', 'Black', 'White']) {
    await query.fill(name);
    await toggle.click();
  }
  await page.waitForFunction(() => window.refreshes.length === 3);
  assert.deepEqual(await page.evaluate(() => window.refreshes), Array(3).fill('pixel-art-layer'));
  assert.deepEqual(
    (
      await tile(page, 1, 2, [
        [1, 1],
        [4, 1],
      ])
    ).samples,
    [
      [0, 0, 0, 0],
      [255, 255, 255, 255],
    ]
  );
  await page.locator('#bm-button-color-filter').click();
  const show = page.getByRole('button', { name: 'Show Black', exact: true });
  await show.click();
  await show.locator('..').getByRole('checkbox', { name: 'Enhance Black' }).click();
  assert.ok(await show.locator('..').getByRole('checkbox').isChecked());
  assert.equal(await show.getAttribute('aria-pressed'), 'true');
});
