// SPDX-License-Identifier: MPL-2.0
import { tab, openManager, openUsedColors } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, mockTiles, upload, tile } from '../extension.mjs';

async function counts(page) {
  return page.evaluate(async () => {
    const query = (request) =>
      new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const db = await query(indexedDB.open('marukyu-marble'));
    const stores = ['templates', 'template-tiles'];
    const tx = db.transaction(stores);
    const results = await Promise.all(stores.map((store) => query(tx.objectStore(store).count())));
    db.close();
    return results;
  });
}

test('v1 metadata migrates once with its original tile and a deleted record stays deleted', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await tile(page, 1, 2);
  const base64 = (await png(page, 3, 3, null, [[1, 1, 'black']])).toString('base64');
  await page.evaluate(async (base64) => {
    const query = (request) =>
      new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    await query(indexedDB.deleteDatabase('marukyu-marble'));
    const opening = indexedDB.open('marukyu-marble', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('template-tiles');
    const old = await query(opening);
    const blob = new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], {
      type: 'image/png',
    });
    const tx = old.transaction('template-tiles', 'readwrite');
    await query(tx.objectStore('template-tiles').add({ blob }, 'old:0001,0002,000,000'));
    old.close();
    await chrome.storage.sync.set({
      templates: [
        {
          id: 'old',
          sortID: 3,
          authorID: 'a',
          displayName: 'Legacy',
          coords: [1, 2, 0, 0],
          enabled: true,
          pixelCount: 1,
          validPixelCount: 1,
          colorPalette: { '0,0,0': 1 },
        },
      ],
    });
  }, base64);
  await page.reload();
  await openManager(page);
  await page.getByRole('dialog', { name: 'Manage Templates' }).getByText('Legacy', { exact: true }).waitFor();
  assert.deepEqual((await tile(page, 1, 2, [[1, 1]])).samples, [[0, 0, 0, 255]]);
  assert.deepEqual(await counts(page), [1, 1]);
  page.once('dialog', (d) => d.accept());
  await page.getByTitle('Delete this template').click();
  await page.getByRole('dialog', { name: 'Manage Templates' }).getByText('Legacy', { exact: true }).waitFor({ state: 'hidden' });
  assert.deepEqual(await counts(page), [0, 0]);
  await page.reload();
  assert.equal((await tile(page, 1, 2)).width, 1000);
  assert.deepEqual(await counts(page), [0, 0]);
  assert.equal(
    await page.evaluate(
      async () => (await chrome.storage.sync.get('templates')).templates[0].displayName
    ),
    'Legacy'
  );
});

test('large palettes bypass sync item limits and bulk changes persist', async (t) => {
  const page = await extension(t);
  const colors = Array.from({ length: 1500 }, (_, i) => [
    i,
    0,
    `rgb(${i % 256},${Math.floor(i / 256)},11)`,
  ]);
  await upload(page, await png(page, 1500, 1, null, colors), [2, 3, 0, 0], 'palette.png');
  await upload(page, await png(page, 2, 1, 'black'), [2, 3, 999, 1], 'second.png');
  assert.deepEqual(await counts(page), [2, 4]);
  assert.deepEqual(await page.evaluate(() => chrome.storage.sync.get('templates')), {});
  await openManager(page);
  await page.getByText('Disable All', { exact: true }).click();
  await page.getByText('Disabled', { exact: true }).nth(1).waitFor();
  await page.reload();
  await openManager(page);
  await page.getByText('Disabled', { exact: true }).nth(1).waitFor();
  await page.getByText('Enable All', { exact: true }).click();
  await page.getByText('Enabled', { exact: true }).nth(1).waitFor();
});

test('a failed second chunk rolls back both the first tile and metadata', async (t) => {
  const page = await extension(t);
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    let writes = 0;
    IDBObjectStore.prototype.add = function (...args) {
      if (this.name === 'template-tiles' && ++writes === 2)
        throw new Error('fixture quota failure');
      return add.apply(this, args);
    };
  });
  const buffer = await png(page, 2, 1, 'black');
  await tab(page, 'Templates');
  await page
    .locator('#bm-input-file-template')
    .setInputFiles({ name: 'fail.png', buffer, mimeType: 'image/png' });
  for (const [i, n] of [1, 2, 999, 0].entries())
    await page.locator('#bm-contain-inputs input').nth(i).fill(String(n));
  await page.locator('#bm-button-create').click();
  await page.locator('#bm-error-notice [role="alert"]').filter({ hasText: 'fixture quota failure' }).waitFor();
  assert.deepEqual(await counts(page), [0, 0]);
  await page.locator('#bm-button-create').click();
  await openUsedColors(page);
  await page.getByText('Black', { exact: true }).waitFor();
  assert.deepEqual(await counts(page), [1, 2]);
});

test('reset clears extension data and leaves other origin and userscript data intact', async (t) => {
  const page = await extension(t);
  await upload(page, await png(page, 1, 1, 'black'), [1, 2, 0, 0]);
  await page.evaluate(async () => {
    localStorage.setItem('bmTemplate', 'other');
    localStorage.setItem('mm-foreign', 'other');
    sessionStorage.setItem('blueMarble', 'other');
    await chrome.storage.sync.set({ mmDragMode: false, templates: [] });
    await chrome.storage.local.set({ sample: true });
  });
  page.once('dialog', (d) => d.dismiss());
  await page.locator('#bm-button-settings-direct').click();
  await page.locator('#bm-button-clear-storage').click();
  assert.deepEqual(await counts(page), [1, 1]);
  page.once('dialog', (d) => d.accept());
  await Promise.all([
    page.waitForEvent('domcontentloaded'),
    page.locator('#bm-button-clear-storage').click(),
  ]);
  await page.locator('#bm-overlay').waitFor();
  assert.deepEqual(await counts(page), [0, 0]);
  const data = await page.evaluate(async () => [
    localStorage.bmTemplate,
    localStorage['mm-foreign'],
    sessionStorage.blueMarble,
    await chrome.storage.sync.get(['mmDragMode', 'templates']),
    await chrome.storage.local.get('sample'),
  ]);
  assert.deepEqual(data, ['other', 'other', 'other', {}, {}]);
});

test('failed filter changes restore the last committed colors without affecting the image', async (t) => {
  const page = await extension(t);
  await upload(page, await png(page, 1, 1, 'black'), [1, 2, 0, 0]);
  await page.locator('#bm-button-color-filter').click();
  const toggle = page
    .locator('#bm-color-filter-overlay')
    .getByRole('button', { name: 'Show Black', exact: true });
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'templates') throw new Error('fixture write failure');
      return put.apply(this, args);
    };
  });
  await toggle.click();
  await page.locator('#bm-error-notice [role="alert"]').filter({ hasText: 'Could not save color filters' }).waitFor();
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await counts(page), [1, 1]);
});
