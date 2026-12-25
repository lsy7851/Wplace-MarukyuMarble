// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension } from './extension.mjs';

async function open(page) {
  await page.locator('#bm-search').click();
  const search = page.getByRole('dialog', { name: /Location Search/ });
  await search.waitFor();
  return search;
}

test('custom favorites validate the Wplace URL, preserve zeroes and fly to the saved point', async (t) => {
  const page = await extension(t, { width: 350, height: 540 });
  const search = await open(page);
  const add = page.getByRole('dialog', { name: 'Add Custom Location' });
  const location = search.getByText('Location', { exact: true });
  await location.click();
  await add.locator('#location-name').fill('바다');
  const link = add.locator('#location-link');
  const save = add.getByText('Save to Favorites');
  for (const url of [
    'https://wplace.live.example.org/?lat=1&lng=2',
    'https://wplace.live/?lat=&lng=2',
    'https://wplace.live/?lat=5oops&lng=1',
    'https://wplace.live/?lat=91&lng=1',
  ]) {
    await link.fill(url);
    assert.ok(await save.isDisabled());
    assert.equal(await add.locator('#location-lat').inputValue(), '');
  }
  await link.fill('https://wplace.live/?lat=0&lng=0&zoom=16');
  assert.equal(await add.locator('#location-lat').inputValue(), '0');
  assert.equal(await add.locator('#location-lon').inputValue(), '0');
  await save.click();
  await add.waitFor({ state: 'hidden' });
  await search.getByText('바다', { exact: true }).waitFor();
  await location.click();
  await add.locator('#location-name').fill('same');
  await link.fill('https://wplace.live/?lng=0.00&lat=-0');
  assert.ok(await save.isDisabled());
  await add.getByText(/already in your favorites/).waitFor();
  await link.press('Escape');
  await add.waitFor({ state: 'hidden' });
  assert.ok(await search.isVisible());
  await page.reload();
  await open(page);
  await page.evaluate(() => {
    window.flights = [];
    window.mmmap = { flyTo: (opts) => window.flights.push(opts) };
  });
  await search.getByTitle('Go to 바다').click();
  await search.waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => window.flights), [{ center: [0, 0], zoom: 16 }]);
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
  const search = await open(page);
  const copy = search.getByText('Import Skirk favorites (84)');
  await copy.waitFor();
  page.once('dialog', (d) => d.dismiss());
  await copy.click();
  assert.equal(await search.getByTitle('Go to 위치 3', { exact: true }).count(), 0);
  page.once('dialog', (d) => d.accept());
  await copy.click();
  await search.getByTitle('Go to 위치 3', { exact: true }).waitFor();
  assert.equal(await copy.count(), 0);
  await page.reload();
  await open(page);
  await search.getByTitle('Go to Saved origin').waitFor();
  assert.equal(await search.locator('[title^="Go to "]').count(), 85);
  const filter = search.getByPlaceholder('Filter favorites...');
  await filter.fill('REGION 83');
  assert.equal(await search.locator('[title^="Go to "]').count(), 1);
  await search.getByRole('button', { name: 'Remove 위치 83 from favorites' }).click();
  await search.getByText('No favorites match your filter').waitFor();
  await filter.fill('');
  const header = search.getByRole('button', { name: /Favorites 84/ });
  await header.click();
  assert.equal(await filter.count(), 0);
  await header.click();
  await filter.waitFor();
  page.once('dialog', (d) => d.accept());
  await search.getByText('Clear All').click();
  await search.getByText('Import Skirk favorites (85)').waitFor();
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
  const search = await open(page);
  await search.getByText('Location', { exact: true }).click();
  const add = page.getByRole('dialog', { name: 'Add Custom Location' });
  await add.locator('#location-name').fill('x'.repeat(8000));
  await add.locator('#location-link').fill('https://wplace.live/?lat=37&lng=127');
  await add.getByText('Save to Favorites').click();
  await add.getByText(/too large/).waitFor();
  await add.locator('#location-name').fill('Seoul');
  await add.getByText('Save to Favorites').click();
  await add.waitFor({ state: 'hidden' });
  await search.getByTitle('Go to Seoul').waitFor();
});
