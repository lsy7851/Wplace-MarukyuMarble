// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { extension, mockTiles, png, tile, upload } from '../extension.mjs';
import { openCoordinates, openTools, tab } from '../workspace.mjs';

test('workspace follows the system theme and supports keyboard tabs and nested dialogs', async (t) => {
  const page = await extension(t);
  const panel = page.locator('#bm-overlay');
  const selected = page.getByRole('tab', { selected: true });
  const background = () => panel.evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  assert.equal(await background(), 'rgb(255, 255, 255)');
  await page.emulateMedia({ colorScheme: 'dark' });
  assert.equal(await background(), 'rgb(19, 37, 63)');
  assert.deepEqual(await page.getByRole('tab').allInnerTexts(), [
    'Work',
    'Correction',
    'Templates',
    'Places',
  ]);
  assert.equal(await selected.innerText(), 'Work');
  await selected.press('ArrowLeft');
  assert.equal(await selected.innerText(), 'Places');
  await selected.press('Home');
  await selected.press('ArrowRight');
  assert.equal(await selected.innerText(), 'Correction');
  assert.equal(await selected.getAttribute('aria-controls'), 'bm-pane-Correction');
  assert.ok(await selected.evaluate((button) => button.matches(':focus')));
  const correction = page.getByRole('tabpanel', { name: 'Correction' });
  await correction.getByRole('button', { name: 'Add template', exact: true }).waitFor();
  await selected.press('ArrowRight');
  assert.equal(await selected.innerText(), 'Templates');
  await selected.press('End');
  assert.equal(await selected.innerText(), 'Places');
  await selected.press('ArrowRight');
  const colors = page.getByRole('button', { name: 'Manage colors' });
  await colors.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Template Color Filter' });
  const opener = dialog.getByRole('button', { name: 'Open settings' });
  await opener.press('Enter');
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.waitFor();
  await page.keyboard.press('Escape');
  await settings.waitFor({ state: 'hidden' });
  assert.ok(await dialog.isVisible());
  assert.ok(await opener.evaluate((el) => el.matches(':focus')));
  const search = dialog.getByRole('textbox', { name: 'Search colors' });
  await search.fill('black');
  await search.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.ok(await colors.evaluate((el) => el.matches(':focus')));
});

test('template visits use each row without changing the enabled set or fitting the world', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null, [[0, 0, 'black']]));
  await page.getByRole('button', { name: 'Add template', exact: true }).click();
  await page.getByRole('tabpanel', { name: 'Templates' }).waitFor();
  await upload(page, await png(page, 1, 1, 'black'), [1024, 1024, 0, 0], 'West.png');
  await upload(page, await png(page, 3, 1, 'black'), [1024, 1024, 500, 0], 'East.png');
  await tile(page, 1024, 1024);
  const mini = page.locator('#bm-mini-tracker');
  assert.match(await mini.innerText(), /2 active templates[\s\S]*25%/);
  await page.getByRole('button', { name: 'Collapse panel' }).click();
  const expand = page.getByRole('button', { name: 'Expand Marukyu Marble' });
  assert.equal(await expand.getAttribute('aria-description'), '25% · 3 left');
  await expand.click();
  assert.equal(await page.locator('#bm-color-list').count(), 0);
  const library = await tab(page, 'Templates');
  assert.match(await library.innerText(), /100% · 0 left/);
  assert.match(await library.innerText(), /0% · 3 left/);
  const west = library.getByRole('checkbox', { name: 'West' });
  const east = library.getByRole('checkbox', { name: 'East' });
  await east.uncheck();
  await library.getByText('1 of 2 active').waitFor();
  assert.ok(await west.isChecked());
  await page.evaluate(() => {
    window.visits = [];
    window.mmmap = {
      flyTo: (options) => window.visits.push(options),
    };
  });
  await library.getByRole('button', { name: 'Go to East' }).click();
  await mini.getByText('West', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.visits.length), 1);
  await tab(page, 'Templates');
  assert.ok(!(await east.isChecked()));
  await library.getByText('All on').click();
  await library.getByText('2 of 2 active').waitFor();
  assert.equal(await library.getByRole('button', { name: /^View (all|on map)$/ }).count(), 0);
  await library.getByRole('button', { name: 'Go to West' }).click();
  await mini.waitFor();
  const visits = await page.evaluate(() => window.visits);
  assert.equal(visits.length, 2);
  assert.ok(visits[0].center[0] > visits[1].center[0]);
  await page.reload();
  await tab(page, 'Templates');
  await library.getByText('2 of 2 active').waitFor();
  await library.getByText('All off').click();
  await library.getByText('0 of 2 active').waitFor();
  const correction = await tab(page, 'Correction');
  await correction.getByText('No active templates').waitFor();
  await correction
    .getByText('Activate a template to find wrong and missing pixels by color.')
    .waitFor();
  assert.equal(await correction.locator('#mm-review-go').count(), 0);
  await correction.getByRole('button', { name: 'Choose templates' }).click();
  assert.equal(await library.getByRole('checkbox', { checked: true }).count(), 0);
  const work = await tab(page, 'Work');
  await work.getByText('No active templates').waitFor();
  await work.getByRole('button', { name: 'Choose templates' }).click();
  assert.equal(await library.getByRole('checkbox', { checked: true }).count(), 0);
});

test('the map destination, image draft and pinned colors survive switching tabs and minimizing', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await upload(page, await png(page, 2, 1, 'white', [[0, 0, 'black']]), [9, 10, 11, 12]);
  await openTools(page);
  await page.getByRole('button', { name: 'Pin color list' }).click();
  const pin = page.locator('#bmcf-compact-list');
  await pin.getByRole('textbox').fill('Black');
  const library = await tab(page, 'Templates');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    library.getByRole('button', { name: 'Upload image' }).click(),
  ]);
  await chooser.setFiles({
    name: 'draft.png',
    mimeType: 'image/png',
    buffer: await png(page, 1, 1, 'white'),
  });
  await library.locator('#bm-input-tx').fill('123');
  await openCoordinates(page);
  await page.locator('#bm-dest-input-tx').fill('456');
  await page.getByRole('button', { name: 'Minimize Marukyu Marble' }).click();
  await page.getByRole('button', { name: 'Manage colors' }).click();
  const dialog = page.locator('#bm-color-filter-overlay');
  await dialog.getByTitle('Highlight only White').click();
  await dialog.locator('[id="enhanced-255,255,255"]:checked').waitFor();
  await dialog.getByText('Close', { exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await pin.getByRole('textbox').inputValue(), 'Black');
  await page.getByRole('button', { name: 'Expand Marukyu Marble' }).click();
  assert.equal(await page.locator('#bm-dest-input-tx').inputValue(), '456');
  await tab(page, 'Templates');
  await library.getByText('draft.png').waitFor();
  assert.equal(await library.locator('#bm-input-tx').inputValue(), '123');
  await library.getByRole('button', { name: 'Cancel' }).click();
  await library.getByRole('button', { name: 'Upload image' }).waitFor();
});

test('switching tabs keeps an open favorite editor and its draft intact', async (t) => {
  const page = await extension(t);
  const places = await tab(page, 'Places');
  await places.getByRole('button', { name: 'Link or coordinates' }).click();
  const editor = page.getByRole('dialog', { name: 'Add location' });
  await editor.locator('#location-name').fill('North pier');
  await editor.locator('#location-link').fill('https://wplace.live/?lat=0&lng=0&zoom=16');
  await tab(page, 'Work');
  await tab(page, 'Places');
  assert.equal(await editor.locator('#location-name').inputValue(), 'North pier');
  await editor.getByRole('button', { name: 'Save to Favorites' }).click();
  await editor.waitFor({ state: 'hidden' });
  await places.getByTitle('Go to North pier').waitFor();
});

test('progress distinguishes pending tiles, observations, all excluded, and true completion', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, 'black'));
  await upload(page, await png(page, 2, 1, 'black'), [1, 2, 999, 0]);
  const tracker = page.locator('#bm-mini-tracker');
  await tracker.getByText('Waiting for map tiles').waitFor();
  await tile(page, 1, 2);
  assert.match(await tracker.innerText(), /50%/);
  assert.match(await tracker.innerText(), /1 pixel.*not checked yet/);
  await tile(page, 2, 2);
  await tracker.getByText('Complete', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Manage colors' }).click();
  const dialog = page.locator('#bm-color-filter-overlay');
  await dialog.getByTitle('Click to exclude from progress').click();
  await dialog.getByRole('button', { name: 'Save and close' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await tracker.getByText('All colors excluded from progress').waitFor();
  assert.doesNotMatch(await tracker.innerText(), /100%|Complete/);
  await page.getByRole('button', { name: 'Collapse panel' }).click();
  assert.equal(await page.locator('#bm-logo-progress').count(), 0);
});

test('narrow touch layouts keep all workspace panels and dialog controls reachable', async (t) => {
  const page = await extension(t, { width: 320, height: 520 });
  await page.locator('#bm-button-settings-direct').click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.locator('#bm-mobile-mode').check();
  await settings.getByRole('button', { name: 'Save and close' }).click();
  await settings.waitFor({ state: 'hidden' });
  await upload(
    page,
    await png(page, 3, 1, 'white'),
    [10, 10, 100, 200],
    'A really long template name that must not stretch the workspace.png'
  );
  for (const [width, height] of [
    [320, 520],
    [568, 270],
  ]) {
    await page.setViewportSize({ width, height });
    for (const name of ['Templates', 'Places', 'Correction', 'Work']) {
      const panel = await tab(page, name);
      if (name === 'Places') await openCoordinates(page);
      const metrics = await panel.evaluate((el) => ({
        overflow: el.scrollWidth - el.clientWidth,
        tabs: Array.from(el.getRootNode().querySelectorAll('[role="tab"]'), (tab) => ({
          width: tab.offsetWidth,
          height: tab.offsetHeight,
          overflow: tab.scrollWidth - tab.clientWidth,
        })),
        buttonHeights: Array.from(el.querySelectorAll('button'), (btn) => btn.offsetHeight).filter(
          Boolean
        ),
      }));
      assert.equal(metrics.overflow, 0, name);
      assert.ok(
        metrics.tabs.every(
          ({ width, height, overflow }) => width >= 44 && height >= 44 && overflow <= 1
        ) &&
          metrics.buttonHeights.length &&
          metrics.buttonHeights.every((height) => height >= 44),
        name + ' ' + JSON.stringify(metrics)
      );
    }
    await page.getByRole('button', { name: 'Manage colors' }).click();
    const colors = page.locator('#bm-color-filter-overlay');
    await colors.getByRole('button', { name: 'All colors', exact: false }).click();
    assert.ok((await colors.getByRole('button', { name: /^Show / }).count()) > 40);
    await colors.getByText('Close', { exact: true }).click();
    await colors.waitFor({ state: 'hidden' });
  }
});

test('temporary visibility preserves the board, the active set and saved color preferences', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await upload(page, await png(page, 1, 1, 'black'), [0, 0, 0, 0]);
  const mini = page.locator('#bm-mini-tracker');
  assert.equal((await tile(page, 0, 0)).width, 3000);
  await page.getByRole('button', { name: 'Temporarily hide active templates' }).click();
  await mini.getByText('Hidden on map').waitFor();
  assert.equal((await tile(page, 0, 0)).width, 1000);
  assert.match(await mini.innerText(), /0 \/ 1 pixels/);
  const library = await tab(page, 'Templates');
  assert.ok(await library.getByRole('checkbox', { name: 'fixture' }).isChecked());
  await tab(page, 'Work');
  await page.getByRole('button', { name: 'Show active templates' }).click();
  assert.equal((await tile(page, 0, 0)).width, 3000);
  await page.getByRole('button', { name: 'Manage colors' }).click();
  const colors = page.locator('#bm-color-filter-overlay');
  await colors.getByTitle('Highlight only Black').click();
  await colors.getByRole('button', { name: 'Show Black' }).click();
  await colors.getByText('Close', { exact: true }).click();
  await colors.waitFor({ state: 'hidden' });
  await page.getByTitle('Show hidden colors').click();
  await page.getByTitle('Clear all highlights').click();
  await page.getByTitle('Clear all highlights').waitFor({ state: 'detached' });
  await page.reload();
  await mini.getByText('fixture', { exact: true }).waitFor();
  assert.equal(await page.getByTitle('Show hidden colors').count(), 0);
  assert.equal(await page.getByTitle('Clear all highlights').count(), 0);
});

test('the expanded panel uses eight-pixel padding and a compact progress summary', async (t) => {
  const page = await extension(t);
  await upload(page, await png(page, 3, 1, 'black'), [1, 2, 0, 0]);
  const body = page.locator('#bm-overlay-body');
  assert.equal(await body.evaluate((node) => getComputedStyle(node).paddingLeft), '8px');
  const metric = page.locator('#bm-mini-tracker strong').first();
  assert.equal(await metric.evaluate((node) => getComputedStyle(node).fontSize), '22px');
  assert.ok((await page.locator('#bm-mini-tracker').boundingBox()).height < 176);
  const color = page.locator('#bm-toggle-color-list');
  const more = page.locator('#bm-button-more');
  const manage = await page.locator('#bm-button-color-filter').boundingBox();
  const a = await color.boundingBox(),
    b = await more.boundingBox();
  assert.ok(manage.y + manage.height <= a.y && a.y + a.height <= b.y);
  assert.deepEqual([a.x, a.height, a.width], [b.x, b.height, b.width]);
  for (const button of [color, more]) {
    await button.press('Enter');
    assert.equal(await button.getAttribute('aria-expanded'), 'true');
    await button.press('Space');
    assert.equal(await button.getAttribute('aria-expanded'), 'false');
  }
});
