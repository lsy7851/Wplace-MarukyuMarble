// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension } from './extension.mjs';

async function open(page) {
  await page.getByRole('button', { name: 'Favorites', exact: true }).click();
  const favorites = page.getByRole('dialog', { name: 'Favorites', exact: true });
  await favorites.waitFor();
  return favorites;
}

test('custom favorites validate the Wplace URL, preserve zeroes and fly to the saved point', async (t) => {
  const page = await extension(t, { width: 350, height: 540 });
  const favorites = await open(page);
  const add = page.getByRole('dialog', { name: 'Add location' });
  const location = favorites.getByRole('button', { name: 'Link or coordinates' });
  await location.click();
  await add.locator('#location-name').fill('바다');
  const link = add.locator('#location-link');
  const save = add.getByText('Save to Favorites');
  for (const url of [
    'https://wplace.live.example.org/?lat=1&lng=2',
    'https://wplace.live/?lat=&lng=2',
    'https://wplace.live/?lat=5oops&lng=1',
    'https://wplace.live/?lat=91&lng=1',
    'https://wplace.live/?lat=0&lng=0&zoom=nope',
    'https://wplace.live/?lat=0&lng=0&zoom=23',
    'https://wplace.live/?lat=0&lng=0&zoom=-3',
  ]) {
    await link.fill(url);
    assert.ok(await save.isDisabled());
    assert.equal(await add.locator('#location-lat').inputValue(), '');
  }
  await link.fill('https://wplace.live/?lat=0&lng=0&zoom=17.375');
  assert.equal(await add.locator('#location-lat').inputValue(), '0');
  assert.equal(await add.locator('#location-lon').inputValue(), '0');
  await save.click();
  await add.waitFor({ state: 'hidden' });
  await favorites.getByText('바다', { exact: true }).waitFor();
  await location.click();
  await add.locator('#location-name').fill('same');
  await link.fill('https://wplace.live/?lng=0.00&lat=-0');
  assert.ok(await save.isDisabled());
  await add.getByText(/already in your favorites/).waitFor();
  await link.press('Escape');
  await add.waitFor({ state: 'hidden' });
  assert.ok(await favorites.isVisible());
  await page.reload();
  await open(page);
  await page.evaluate(() => {
    window.flights = [];
    window.mmmap = { flyTo: (opts) => window.flights.push(opts) };
  });
  await favorites.getByTitle('Go to 바다').click();
  await favorites.waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => window.flights), [{ center: [0, 0], zoom: 17.375 }]);
});

test('importing Skirk favorites is optional, keeps the old list and supports large, searchable libraries', async (t) => {
  const page = await extension(t);
  const list = Array.from({ length: 85 }, (_, i) => ({
    lat: String(i),
    lon: '0',
    primaryName: '위치 ' + i,
    secondaryInfo: 'Test place',
    fullAddress: 'Region ' + i,
  }));
  list.push({ lat: 'err', lon: '12', primaryName: 'bad' });
  await page.evaluate(async (list) => {
    localStorage.setItem('bm-search-favorites', JSON.stringify(list));
    await chrome.storage.sync.set({
      'bm-location-favorites': [{ lat: 0, lon: 0, primaryName: 'Saved origin' }],
    });
  }, list);
  const favorites = await open(page);
  const copy = favorites.getByText('Import Skirk favorites (84)');
  await copy.waitFor();
  page.once('dialog', (d) => d.dismiss());
  await copy.click();
  assert.equal(await favorites.getByTitle('Go to 위치 3', { exact: true }).count(), 0);
  await favorites.getByRole('button', { name: 'Saved 1', exact: true }).click();
  assert.equal(await favorites.getByPlaceholder('Filter favorites...').count(), 0);
  page.once('dialog', (d) => d.accept());
  await copy.click();
  await favorites.getByTitle('Go to 위치 3', { exact: true }).waitFor();
  assert.equal(await copy.count(), 0);
  await page.reload();
  await open(page);
  await favorites.getByTitle('Go to Saved origin').waitFor();
  assert.equal(await favorites.locator('[title^="Go to "]').count(), 85);
  const filter = favorites.getByPlaceholder('Filter favorites...');
  await filter.fill('REGION 83');
  assert.equal(await favorites.locator('[title^="Go to "]').count(), 1);
  await favorites.getByRole('button', { name: 'Remove 위치 83 from favorites' }).click();
  await favorites.getByText('No favorites match your filter').waitFor();
  await filter.fill('');
  const header = favorites.getByRole('button', { name: /Saved 84/ });
  await header.click();
  assert.equal(await filter.count(), 0);
  await header.click();
  await filter.waitFor();
  page.once('dialog', (d) => d.accept());
  await favorites.getByText('Clear All').click();
  await favorites.getByText('Import Skirk favorites (85)').waitFor();
  await page.reload();
  await open(page);
  assert.deepEqual(
    await page.evaluate(() => JSON.parse(localStorage.getItem('bm-search-favorites'))),
    list
  );
  const stored = await page.evaluate(() =>
    chrome.storage.sync.get(['bm-location-favorites', 'bm-location-favorites:0'])
  );
  assert.deepEqual(stored, { 'bm-location-favorites': [] });
});

test('a storage rejection leaves the custom favorite form open with a retryable error', async (t) => {
  const page = await extension(t);
  const favorites = await open(page);
  await favorites.getByRole('button', { name: 'Link or coordinates' }).click();
  const add = page.getByRole('dialog', { name: 'Add location' });
  await add.locator('#location-name').fill('x'.repeat(8000));
  await add.locator('#location-link').fill('https://wplace.live/?lat=37&lng=127');
  await add.getByText('Save to Favorites').click();
  await add.getByText(/too large/).waitFor();
  await add.locator('#location-name').fill('Seoul');
  await add.getByText('Save to Favorites').click();
  await add.waitFor({ state: 'hidden' });
  await favorites.getByTitle('Go to Seoul').waitFor();
});

const key = 'bm-location-favorites';
const getSaved = (page) =>
  page.evaluate(async (key) => (await chrome.storage.sync.get(key))[key], key);

test('old sync records retain metadata, default zoom and changes made in another tab', async (t) => {
  const page = await extension(t);
  const previous = {
    lat: '27',
    lng: '0',
    primaryName: 'Original',
    secondaryInfo: 'Legacy',
    fullAddress: 'Old address',
    addedAt: 100,
    extra: 'keep',
  };
  const recent = { lat: 1, lon: 2, primaryName: 'Other tab', addedAt: 300 };
  await page.evaluate(
    async ({ key, previous }) => {
      await chrome.storage.sync.set({ [key]: [previous] });
      window.flights = [];
      window.mmmap = { flyTo: (opts) => window.flights.push(opts) };
    },
    { key, previous }
  );
  const dialog = await open(page);
  await dialog.getByTitle('Go to Original').click();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => window.flights), [{ center: [0, 27], zoom: 16 }]);
  assert.deepEqual(await getSaved(page), [previous]);
  await open(page);
  await dialog.getByRole('button', { name: 'Link or coordinates' }).click();
  const form = page.getByRole('dialog', { name: 'Add location' });
  await form.locator('#location-name').fill('New');
  await form.locator('#location-link').fill('https://wplace.live/?lat=0&lng=0&zoom=0');
  await page.evaluate(
    ({ key, previous, recent }) => chrome.storage.sync.set({ [key]: [previous, recent] }),
    { key, previous, recent }
  );
  await form.getByText('Save to Favorites').click();
  await form.waitFor({ state: 'hidden' });
  const saved = await getSaved(page);
  assert.deepEqual(saved.slice(0, 2), [previous, recent]);
  assert.equal(saved[2].zoom, 0);
  await dialog.getByTitle('Go to New').click();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => window.flights.at(-1)), { center: [0, 0], zoom: 0 });
});

test('OpenURL restores a favorite zoom and keeps the default for legacy records', async (t) => {
  const page = await extension(t);
  await page.evaluate(async (key) => {
    await chrome.storage.sync.set({
      mmNavigationMethod: 'openurl',
      [key]: [
        { lat: 0, lon: 10, primaryName: 'Saved view', zoom: '15.625' },
        { lat: 0, lon: 25, primaryName: 'Old view' },
      ],
    });
  }, key);
  await page.route('https://wplace.live/?lat=**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><body><div id="map"><canvas class="maplibregl-canvas"></canvas></div></body>',
    })
  );
  await page.reload();
  for (const [name, lon, zoom] of [
    ['Saved view', 10, 15.625],
    ['Old view', 25, 13.62],
  ]) {
    const dialog = await open(page);
    await Promise.all([
      page.waitForURL('https://wplace.live/?lat=0&lng=' + lon + '&zoom=' + zoom),
      dialog.getByTitle('Go to ' + name).click(),
    ]);
  }
});
