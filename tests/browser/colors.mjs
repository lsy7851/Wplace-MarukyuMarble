// SPDX-License-Identifier: MPL-2.0
import { openUsedColors } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, mockTiles, upload, tile } from '../extension.mjs';
import { paintPanel, seedCounts } from '../wplace-palettes.mjs';

test('color rows keep live controls independent of the draft progress selection', async (t) => {
  const page = await extension(t);
  await upload(page, await png(page, 3, 1, 'black', [[1, 0, 'white']]), [1, 2, 0, 0]);
  const panel = page.locator('#bm-color-filter-overlay');
  const rows = panel.locator('[data-color-rgb]');
  const button = (name) => panel.getByRole('button', { name, exact: true });
  const mark = (name) => panel.getByRole('checkbox', { name: 'Enhance ' + name, exact: true });
  await page.locator('#bm-button-color-filter').click();
  await rows.first().waitFor();
  assert.equal(await rows.count(), 2);
  assert.equal(await panel.locator('details').getAttribute('open'), null);
  assert.equal(await button('Used (2)').getAttribute('aria-pressed'), 'true');
  await button('Show Black').click();
  assert.equal(await button('Show Black').getAttribute('aria-pressed'), 'false');
  await mark('Black').press('Space');
  assert.equal(await button('Show Black').getAttribute('aria-pressed'), 'true');
  assert.ok(await mark('Black').isChecked());
  await mark('White').check();
  await button('Highlighted colors (2)').click();
  await panel.getByLabel('Sort colors').selectOption('missing-desc');
  assert.match(await rows.first().innerText(), /Black\s+2 left/);
  await button('Highlight only White').click();
  assert.equal(await rows.count(), 1);
  assert.equal(await button('Highlight only White').getAttribute('aria-pressed'), 'true');
  await button('Count White in progress').click();
  const status = panel.getByRole('status');
  assert.match(await status.innerText(), /Pending count changes · 1/);
  await button('Clear all highlights').click();
  await panel.getByText('No matching colors').waitFor();
  await button('Used (2)').click();
  assert.equal(await button('Count White in progress').getAttribute('aria-pressed'), 'false');
  await button('Count White in progress').click();
  assert.equal(await status.innerText(), 'Marked 0 · Hidden 0 · Excluded 0');
  await button('All colors (63)').click();
  assert.equal(await rows.count(), 63);
  const search = panel.getByLabel('Search colors');
  await search.fill('#FfFfFf');
  assert.equal(await rows.count(), 1);
  await button('Show or hide matching colors').click();
  await button('Hide matches').click();
  await button('Clear search').click();
  assert.ok(await search.evaluate((el) => el.matches(':focus')));
  assert.equal(await button('Show White').getAttribute('aria-pressed'), 'false');
  assert.equal(await button('Show Black').getAttribute('aria-pressed'), 'true');
  await search.fill('흰색');
  await button('Show matches').click();
  assert.equal(await button('Show White').getAttribute('aria-pressed'), 'true');
  await button('Count White in progress').click();
  await button('Apply').click();
  await status.filter({ hasText: /Excluded 1/ }).waitFor();
  await button('Count White in progress').click();
  await panel.getByText('Close', { exact: true }).click();
  await panel.waitFor({ state: 'hidden' });
  await page.locator('#bm-button-color-filter').click();
  assert.equal(await button('Count White in progress').getAttribute('aria-pressed'), 'false');
  assert.equal(await search.inputValue(), '');
  assert.equal(await button('Hide matches').count(), 0);
});

test('all 63 rows keep a fixed heading, aligned controls and readable counts on touch screens', async (t) => {
  const page = await extension(t, { html: paintPanel('pixel') });
  await seedCounts(page);
  await page.locator('#bm-button-color-filter').click();
  const panel = page.locator('#bm-color-filter-overlay');
  const list = panel.locator('#mm-color-results');
  const rows = list.locator('[data-color-rgb]');
  await rows.first().waitFor();
  assert.equal(await rows.count(), 63);
  const top = () => list.evaluate((el) => el.firstElementChild.getBoundingClientRect().y);
  const heading = await top();
  const bounds = await list.boundingBox();
  const boxes = await rows.evaluateAll((items) =>
    items.map((el) => el.getBoundingClientRect().bottom)
  );
  assert.ok(boxes.filter((y) => y <= bounds.y + bounds.height).length >= 9);
  await rows.last().scrollIntoViewIfNeeded();
  assert.ok(await list.evaluate((el) => el.scrollTop > 0));
  assert.equal(await top(), heading);
  await panel.getByLabel('Search colors').fill('Medium Gray');
  assert.equal(await list.evaluate((el) => el.scrollTop), 0);
  await page.locator('.game-color-swatch[aria-label="Medium Gray"]').evaluate((el) => {
    el.addEventListener('click', () => (window.pickCount = (window.pickCount ?? 0) + 1));
  });
  await panel.getByRole('button', { name: 'Select Medium Gray in Wplace' }).click();
  assert.equal(await page.evaluate(() => window.pickCount), 1);
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'hidden' });
  await page.evaluate(() => chrome.storage.sync.set({ mmMobileMode: true, mmLanguage: 'ko' }));
  await page.setViewportSize({ width: 320, height: 520 });
  await page.reload();
  await page.locator('#bm-button-color-filter').click();
  await panel.getByText('1,178,222', { exact: true }).first().waitFor();
  assert.deepEqual(await list.locator(':scope > :first-child > span').allTextContents(), [
    '색상 · 남은 수량',
    '표시',
    '강조',
    '단독',
    '집계',
  ]);
  const fits = await list.evaluate((el) => {
    const headers = Array.from(el.firstElementChild.children).slice(1);
    const center = (node) => node.getBoundingClientRect().x + node.offsetWidth / 2;
    return (
      el.scrollWidth === el.clientWidth &&
      Array.from(el.querySelectorAll('[data-color-rgb]')).every((row) => {
        const [info, ...controls] = row.children;
        return (
          info.scrollWidth === info.clientWidth &&
          controls.length === 4 &&
          controls.every(
            (item, i) =>
              item.offsetWidth >= 44 &&
              item.offsetHeight >= 44 &&
              Math.abs(center(item) - center(headers[i])) < 1
          )
        );
      })
    );
  });
  assert.ok(fits);

  // Following a Wplace selection narrows every tab, including its count.
  await page.evaluate(() =>
    chrome.storage.local.set({ mmToolProfiles: { normal: { follow: true } } })
  );
  await page.reload();
  await page.locator('#bm-button-color-filter').click();
  await panel.getByRole('button', { name: '모든 색 (1)', exact: true }).click();
  assert.equal(await rows.count(), 1);
  assert.equal(await rows.first().getAttribute('data-color-rgb'), '0,0,0');
});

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
  await panel.getByText('Progress and crosshairs').click();
  await panel.locator('#bm-enhance-wrong').check();
  assert.match(await tracker.innerText(), /1 \/ 3 pixels/);
  await panel.locator('#bm-include-wrong-progress').check();
  await panel.locator('#bm-include-wrong-progress:enabled:checked').waitFor();
  assert.match(await tracker.innerText(), /66.67%\s+2 \/ 3 pixels/);
  await show.locator('..').getByTitle('Click to exclude from progress').click();
  assert.match(await tracker.innerText(), /2 \/ 3 pixels/);
  await panel.getByText('Close', { exact: true }).click();
  await panel.waitFor({ state: 'hidden' });
  await page.locator('#bm-button-color-filter').click();
  await show.locator('..').getByTitle('Click to exclude from progress').click();
  await panel.getByText('Progress and crosshairs').click();
  await panel.getByRole('button', { name: 'Update Stats', exact: true }).click();
  await panel.locator('button:enabled').filter({ hasText: 'Update Stats' }).waitFor();
  assert.match(await tracker.innerText(), /100%\s+1 \/ 1 pixels/);
  await panel.getByTitle('Switch to Grid view').click();
  await panel.locator('select').selectOption('name-desc');
  await panel.locator('select:enabled').waitFor();
  await page.reload();
  await openUsedColors(page);
  await colors.getByText('Black', { exact: true }).waitFor();
  await tile(page, 20, 30);
  await page.locator('#bm-button-color-filter').click();
  await panel.getByTitle('Switch to List view').waitFor();
  assert.equal(await panel.locator('select').inputValue(), 'name-desc');
  assert.equal(await page.locator('#bm-color-sort').inputValue(), 'default');
  assert.equal(await show.getAttribute('aria-pressed'), 'false');
  assert.ok(await panel.locator('#bm-enhance-wrong').isChecked());
  assert.ok(await panel.locator('#bm-include-wrong-progress').isChecked());
  assert.match(await tracker.innerText(), /1 \/ 1 pixels/);
  await show.locator('..').getByTitle('Click to include in progress').click();
  await panel.getByRole('button', { name: 'Save and close', exact: true }).click();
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
