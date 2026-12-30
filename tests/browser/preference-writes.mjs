// SPDX-License-Identifier: MPL-2.0
import { openTools } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, mockTiles, png, tile, upload } from '../extension.mjs';

// Hold one real bridge request so the test can check both the pending and failed states.
async function holdWrite(page, key) {
  await page.evaluate((key) => {
    const post = window.postMessage.bind(window);
    window.postMessage = (message, ...args) => {
      if (
        message?.source !== 'marukyu-marble-main-storage' ||
        !Object.hasOwn(message.payload?.items ?? {}, key)
      )
        return post(message, ...args);
      window.postMessage = post;
      window.rejectWrite = () => {
        delete window.rejectWrite;
        post(
          {
            source: 'marukyu-marble-isolated-storage',
            id: message.id,
            success: false,
            error: 'Quota reached',
          },
          '*'
        );
      };
    };
  }, key);
}

async function rejectWrite(page) {
  await page.waitForFunction(() => Boolean(window.rejectWrite));
  await page.evaluate(() => window.rejectWrite());
}

async function fixture(t) {
  const page = await extension(t);
  await upload(page, await png(page, 2, 1, 'black', [[1, 0, 'white']]), [10, 10, 0, 0]);
  await page.evaluate(() => {
    window.refreshes = [];
    window.mmmap = {
      getStyle: () => ({ sources: { 'pixel-art-layer': { type: 'raster' } } }),
      refreshTiles: (id) => window.refreshes.push(id),
    };
  });
  return page;
}

test('Apply keeps settings open and Close discards only the changes made since Apply', async (t) => {
  const page = await fixture(t);
  const open = page.locator('#bm-button-settings-direct');
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  const apply = dialog.getByRole('button', { name: 'Apply', exact: true });
  const account = dialog.getByRole('checkbox', { name: 'Show account details under More' });
  const bar = page.locator('#bm-top-progress-bar');
  const prompts = [];
  page.on('dialog', async (prompt) => {
    prompts.push(prompt.message());
    await prompt.accept();
  });
  await open.click();
  assert.ok(await apply.isDisabled());
  await dialog.locator('#bm-top-bar-enabled').check();
  await account.uncheck();
  await apply.click();
  await bar.waitFor();
  assert.ok(await dialog.isVisible());
  assert.ok(await apply.isDisabled());
  await account.check();
  await dialog.getByText('Close', { exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(prompts.length, 1);
  await open.click();
  assert.equal(await account.isChecked(), false);
  await dialog.locator('#bm-top-bar-enabled').uncheck();
  await apply.click();
  await bar.waitFor({ state: 'hidden' });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(prompts.length, 1);
  await page.reload();
  await open.click();
  assert.equal(await account.isChecked(), false);
  assert.equal(await dialog.locator('#bm-top-bar-enabled').isChecked(), false);
});

test('failed settings stay editable and discard restores both the preview and the saved state', async (t) => {
  const page = await fixture(t);
  const open = page.locator('#bm-button-settings-direct');
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  const apply = dialog.getByText('Save and close');
  const cancel = dialog.getByText('Close', { exact: true });
  const toggle = dialog.locator('#bm-top-bar-enabled');
  const renderer = dialog.getByLabel('Independent renderer');
  const user = dialog.getByRole('checkbox', { name: 'Show account details under More' });
  await openTools(page);
  const name = page.locator('#bm-user-name');
  const bar = page.locator('#bm-top-progress-bar');
  const prompts = [];
  page.on('dialog', async (d) => {
    prompts.push(d.message());
    await d.accept();
  });
  await open.click();
  await toggle.check();
  await renderer.selectOption('webgl');
  await dialog.locator('#bm-crosshair-border').check();
  await user.uncheck();
  assert.equal(await name.count(), 0);
  await holdWrite(page, 'mmTemplateRenderer');
  await apply.click();
  assert.ok(await apply.isDisabled());
  assert.ok(await cancel.isDisabled());
  await page.keyboard.press('Escape');
  assert.ok(await dialog.isVisible());
  assert.equal(await bar.count(), 0);
  await rejectWrite(page);
  await dialog.locator('button:enabled').filter({ hasText: 'Save and close' }).waitFor();
  assert.match(prompts[0], /Failed to apply settings/);
  assert.ok(await toggle.isChecked());
  assert.equal(await renderer.inputValue(), 'webgl');
  assert.deepEqual(await page.evaluate(() => window.refreshes), []);
  await cancel.click();
  await dialog.waitFor({ state: 'hidden' });
  await name.waitFor();
  assert.equal(await bar.count(), 0);
  await open.click();
  assert.ok(!(await toggle.isChecked()));
  assert.equal(await renderer.inputValue(), 'canvas');
  assert.ok(!(await dialog.locator('#bm-crosshair-border').isChecked()));
  assert.ok(await user.isChecked());
  assert.deepEqual(
    await page.evaluate(() => chrome.storage.sync.get(['mmTopBarEnabled', 'mmTemplateRenderer'])),
    {}
  );
  await page.reload();
  await open.click();
  assert.ok(!(await toggle.isChecked()));
});

test('retrying settings commits the draft and refreshes the board only after success', async (t) => {
  const page = await fixture(t);
  await page.locator('#bm-button-settings-direct').click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  const apply = dialog.getByText('Save and close');
  await dialog.locator('#bm-top-bar-enabled').check();
  await dialog.locator('#bm-crosshair-border').check();
  // An independent control can change while the settings dialog is open.
  await page.evaluate(() => chrome.storage.sync.set({ mmTileRefreshPaused: true }));
  await holdWrite(page, 'mmTopBarEnabled');
  page.once('dialog', (d) => d.accept());
  await apply.click();
  await rejectWrite(page);
  await apply.click();
  await dialog.waitFor({ state: 'hidden' });
  await page.locator('#bm-top-progress-bar').waitFor();
  assert.deepEqual(await page.evaluate(() => window.refreshes), ['pixel-art-layer']);
  assert.deepEqual(await page.evaluate(() => chrome.storage.sync.get('mmTileRefreshPaused')), {
    mmTileRefreshPaused: true,
  });
  await page.reload();
  await page.locator('#bm-top-progress-bar').waitFor();
  await page.locator('#bm-button-settings-direct').click();
  assert.ok(await dialog.locator('#bm-crosshair-border').isChecked());
});

test('closing a failed exclusion edit restores the previously saved selection', async (t) => {
  const page = await fixture(t);
  const open = page.locator('#bm-button-color-filter');
  const panel = page.locator('#bm-color-filter-overlay');
  const black = panel.getByRole('button', { name: 'Show Black', exact: true }).locator('..');
  const tracker = page.locator('#bm-mini-tracker');
  await open.click();
  await black.getByTitle('Click to exclude from progress').click();
  await panel.getByText('Progress and crosshairs').click();
  await panel.getByRole('button', { name: 'Update Stats', exact: true }).click();
  await tracker.filter({ hasText: /0 \/ 1 pixels/ }).waitFor();
  await black.getByTitle('Click to include in progress').click();
  await holdWrite(page, 'mmExcludedColors');
  await panel.getByRole('button', { name: 'Save and close', exact: true }).click();
  await rejectWrite(page);
  await panel.getByRole('alert').waitFor();
  await panel.getByText('Close', { exact: true }).click();
  await panel.waitFor({ state: 'hidden' });
  await open.click();
  await black.getByTitle('Click to include in progress').waitFor();
  assert.equal(await panel.getByRole('alert').count(), 0);
  assert.match(await tracker.innerText(), /0 \/ 1 pixels/);
  await page.reload();
  await tracker.filter({ hasText: /0 \/ 1 pixels/ }).waitFor();
});

test('rejected instant filter edits restore their controls and keep progress and highlights intact', async (t) => {
  const page = await fixture(t);
  await mockTiles(page, await png(page, 1000, 1000, null, [[0, 0, 'white']]));
  await tile(page, 10, 10);
  await page.locator('#bm-button-color-filter').click();
  const panel = page.locator('#bm-color-filter-overlay');
  const tracker = page.locator('#bm-mini-tracker');
  await panel.getByText('Progress and crosshairs').click();
  for (const [id, key] of [
    ['bm-include-wrong-progress', 'mmIncludeWrongColors'],
    ['bm-enhance-wrong', 'mmEnhanceWrongColors'],
  ]) {
    const input = panel.locator('#' + id);
    await holdWrite(page, key);
    await input.click();
    await rejectWrite(page);
    await panel.locator('#' + id + ':enabled:not(:checked)').waitFor();
    assert.match(await tracker.innerText(), /0 \/ 2 pixels/);
  }
  await holdWrite(page, 'mmSortPreference');
  await panel.locator('select').selectOption('name-desc');
  await rejectWrite(page);
  await panel.locator('select:enabled').waitFor();
  assert.equal(await panel.locator('select').inputValue(), 'default');
  await holdWrite(page, 'mmViewPreference');
  await panel.getByTitle('Switch to Grid view').click();
  await rejectWrite(page);
  await panel.getByTitle('Switch to Grid view').waitFor();
  assert.deepEqual(await page.evaluate(() => window.refreshes), []);
  assert.match(await page.locator('#bm-error-notice [role="alert"]').innerText(), /Could not save/);
  await panel.locator('#bm-include-wrong-progress').check();
  await tracker.filter({ hasText: /1 \/ 2 pixels/ }).waitFor();
});

for (const action of ['Apply', 'Save and close', 'Update Stats']) {
  test(`${action} preserves saved progress on failure and can retry the same exclusions`, async (t) => {
    const page = await fixture(t);
    await page.locator('#bm-button-color-filter').click();
    const panel = page.locator('#bm-color-filter-overlay');
    const black = panel.getByRole('button', { name: 'Show Black', exact: true }).locator('..');
    const apply = panel.getByRole('button', { name: 'Save and close', exact: true });
    const stats = panel.getByRole('button', { name: 'Update Stats', exact: true });
    const tracker = page.locator('#bm-mini-tracker');
    await black.getByTitle('Click to exclude from progress').click();
    await panel.getByText('Progress and crosshairs').click();
    await holdWrite(page, 'mmExcludedColors');
    await panel.getByRole('button', {name: action, exact:true}).click();
    assert.ok(await apply.isDisabled());
    assert.ok(await stats.isDisabled());
    assert.ok(await panel.getByRole('button', { name: 'Apply', exact: true }).isDisabled());
    assert.ok(await panel.getByText('Close', { exact: true }).isDisabled());
    assert.ok(await page.locator('#bm-button-color-filter').isDisabled());
    assert.match(await tracker.innerText(), /0 \/ 2 pixels/);
    await rejectWrite(page);
    await panel.getByRole('alert').waitFor();
    assert.ok(await page.locator('#bm-button-color-filter').isEnabled());
    assert.match(await tracker.innerText(), /0 \/ 2 pixels/);
    assert.deepEqual(await page.evaluate(() => window.refreshes), []);
    assert.deepEqual(await page.evaluate(() => chrome.storage.sync.get('mmExcludedColors')), {});
    await black.getByTitle('Click to include in progress').waitFor();
    await panel.getByRole('button', {name: action, exact:true}).click();
    await tracker.filter({ hasText: /0 \/ 1 pixels/ }).waitFor();
    if (action === 'Save and close') await panel.waitFor({ state: 'hidden' });
    else assert.ok(await panel.isVisible());
    assert.equal(await panel.getByRole('alert').count(), 0);
    assert.deepEqual(await page.evaluate(() => window.refreshes), ['pixel-art-layer']);
    await page.reload();
    await tracker.filter({ hasText: /0 \/ 1 pixels/ }).waitFor();
  });
}
