// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { openTools } from '../workspace.mjs';
import assert from 'node:assert/strict';
import { extension } from '../extension.mjs';

async function open(page) {
  await openTools(page);
  await page.locator('#bm-button-settings-direct').click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.waitFor();
  return dialog;
}

test('Skirk preference groups only replace selected, valid values upon confirmation', async (t) => {
  const page = await extension(t, { width: 320, height: 550 });
  const stored = {
    bmCrosshairColor: JSON.stringify({
      name: 'Custom',
      isCustom: true,
      rgb: [0, 150, 8],
      alpha: 128,
    }),
    bmCrosshairBorder: 'true',
    bmCrosshairEnhancedSize: 'true',
    bmCrosshairRadius: '29',
    bmShowUsername: 'false',
    bmMiniTracker: 'false',
    bmMobileMode: 'true',
    bmColorMenuHeight: '100',
    bmTemplateColorSort: '"wrong-desc"',
    'bmcf-view-preference': 'list',
    'bmcf-compact-sort': 'most-painted',
    'bmcf-excluded-colors': '["0,0,0","0,0,0"]',
    'bmcf-excluded-colors-pending': '["255,255,255"]',
    bmIncludeWrongColors: 'true',
    bmErrorMap: 'true',
    bmNavigationMethod: '"openurl"',
    bmSmartDetectionEnabled: 'false',
    bmSmartTileCache: 'false',
    bmShowDroplets: 'not-a-boolean',
    otherApp: 'private',
  };
  await page.evaluate(async (records) => {
    await chrome.storage.sync.set({ mmShowDroplets: true, mmSmartCacheEnabled: true });
    for (const [k, v] of Object.entries(records)) localStorage.setItem(k, v);
  }, stored);
  const dialog = await open(page);
  const details = dialog.getByText('Skirk Marble settings', { exact: true });
  await details.click();
  const map = dialog.getByRole('checkbox', { name: /Map and cache/ });
  await map.uncheck();
  const copy = dialog.getByRole('button', { name: /Import Skirk settings/ });
  page.once('dialog', (d) => d.dismiss());
  await copy.click();
  assert.ok(await dialog.isVisible());
  assert.ok(await page.locator('#bm-user-name').isVisible());
  assert.deepEqual(await page.evaluate(() => chrome.storage.sync.get('mmCrosshairColor')), {});
  page.once('dialog', (d) => d.accept());
  await copy.click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.locator('#bm-user-name').count(), 0);
  const sync = await page.evaluate(() => chrome.storage.sync.get(null));
  assert.equal(sync.mmShowDroplets, true);
  assert.equal(sync.mmColorMenuHeight, 100);
  assert.equal(sync.mmMobileMode, true);
  assert.equal(sync.mmShowUsername, false);
  assert.equal(sync.mmMiniTrackerEnabled, false);
  assert.equal(sync.mmCrosshairRadius, 29);
  assert.deepEqual(sync.mmCrosshairColor, {
    name: 'Custom RGB(0, 150, 8)',
    rgb: [0, 150, 8],
    alpha: 128,
    isCustom: true,
  });
  assert.deepEqual(sync.mmExcludedColors, ['0,0,0']);
  assert.equal(sync.mmIncludeWrongColors, true);
  assert.equal(sync.mmCompactSort, 'most-painted');
  assert.equal(sync.mmSortPreference, 'wrong-desc');
  assert.equal(sync.mmErrorMapEnabled, true);
  assert.equal(sync.mmNavigationMethod, undefined);
  assert.equal(sync.mmSmartCacheEnabled, true);
  assert.equal(sync.otherApp, undefined);
  await page.reload();
  await open(page);
  assert.equal(await dialog.getByRole('slider', { name: 'Crosshair radius' }).inputValue(), '29');
  assert.equal(await dialog.getByPlaceholder('G', { exact: true }).inputValue(), '150');
  await details.click();
  await dialog.getByRole('checkbox', { name: /Crosshairs/ }).uncheck();
  await dialog.getByRole('checkbox', { name: /Colors and progress/ }).uncheck();
  await dialog.getByRole('checkbox', { name: /Overlay and trackers/ }).uncheck();
  page.once('dialog', (d) => d.accept());
  await copy.click();
  await dialog.waitFor({ state: 'hidden' });
  const updated = await page.evaluate(() =>
    chrome.storage.sync.get(['mmSmartCacheEnabled', 'mmNavigationMethod'])
  );
  assert.deepEqual(updated, { mmSmartCacheEnabled: false, mmNavigationMethod: 'openurl' });
  assert.deepEqual(
    await page.evaluate(
      (keys) => Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)])),
      Object.keys(stored)
    ),
    stored
  );
});

test('invalid backups are ignored and a local edit prevents accidental import', async (t) => {
  const page = await extension(t);
  await page.evaluate(() => {
    localStorage.bmCrosshairColor = '{"rgb":[0,900,10]}';
    localStorage.bmCrosshairRadius = '100';
    localStorage.bmTemplateColorSort = '"bogus"';
    localStorage['bmcf-excluded-colors-pending'] = '["0,0,0"]';
    localStorage.bmNavigationMethod = 'broken';
  });
  const dialog = await open(page);
  assert.equal(await dialog.getByText('Skirk Marble settings', { exact: true }).count(), 0);
  await dialog.getByText('Cancel', { exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.evaluate(() => {
    localStorage.bmCrosshairBorder = 'true';
  });
  await open(page);
  await dialog.getByText('Skirk Marble settings', { exact: true }).click();
  await dialog.locator('#bm-crosshair-size').check();
  const copy = dialog.getByRole('button', { name: 'Import Skirk settings (1)' });
  assert.ok(await copy.isDisabled());
  await dialog.locator('#bm-crosshair-size').uncheck();
  assert.ok(await copy.isEnabled());
});

test('a failed import leaves existing and original preferences available for retry', async (t) => {
  const page = await extension(t);
  await page.evaluate(() => {
    localStorage.bmShowUsername = 'false';
    localStorage.bmCrosshairBorder = 'true';
    const post = window.postMessage.bind(window);
    window.postMessage = (msg, ...args) => {
      if (
        msg?.source === 'marukyu-marble-main-storage' &&
        msg.action === 'set' &&
        msg.payload?.items?.mmCrosshairBorder === true
      ) {
        window.postMessage = post;
        return post(
          {
            source: 'marukyu-marble-isolated-storage',
            id: msg.id,
            success: false,
            error: 'Sync is full',
          },
          '*'
        );
      }
      return post(msg, ...args);
    };
  });
  const dialog = await open(page);
  await dialog.getByText('Skirk Marble settings', { exact: true }).click();
  const copy = dialog.getByRole('button', { name: 'Import Skirk settings (2)' });
  page.on('dialog', (d) => d.accept());
  await copy.click();
  await dialog.getByText('Could not save these preferences. Try again.').waitFor();
  assert.ok(await page.locator('#bm-user-name').isVisible());
  assert.deepEqual(
    await page.evaluate(() => chrome.storage.sync.get(['mmShowUsername', 'mmCrosshairBorder'])),
    {}
  );
  assert.equal(await page.evaluate(() => localStorage.bmCrosshairBorder), 'true');
  await copy.click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.locator('#bm-user-name').count(), 0);
  assert.deepEqual(
    await page.evaluate(() => chrome.storage.sync.get(['mmShowUsername', 'mmCrosshairBorder'])),
    { mmShowUsername: false, mmCrosshairBorder: true }
  );
});
