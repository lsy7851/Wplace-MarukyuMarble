// SPDX-License-Identifier: MPL-2.0
import { tab } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png } from '../extension.mjs';

const key = 'bm-location-favorites';
const saved = (page) =>
  page.evaluate(async (key) => (await chrome.storage.sync.get(key))[key], key);
const dialog = (page, name) => page.getByRole('dialog', { name, exact: true });
const button = (node, name) => node.getByRole('button', { name, exact: true });

const open = (page) => tab(page, 'Places');

async function map(page, lat, lng, zoom) {
  await page.evaluate(
    ({ lat, lng, zoom }) => {
      window.flights = [];
      window.mmmap = {
        getCenter: () => ({ lat, lng }),
        getZoom: () => zoom,
        flyTo: (options) => window.flights.push(options),
      };
    },
    { lat, lng, zoom }
  );
}

test('the current view is captured once, filtered locally, then restored after a reload', async (t) => {
  const page = await extension(t);
  const requests = [];
  page.on('request', (r) => {
    if (r.url().startsWith('https://') && !r.isNavigationRequest()) requests.push(r.url());
  });
  const favorites = await open(page);
  assert.equal(await page.locator('#bm-search').count(), 0);
  assert.equal(await favorites.getByRole('textbox').count(), 0);
  const capture = button(favorites, 'Save current view');
  await capture.click();
  await favorites.getByText(/map is not ready/).waitFor();
  assert.equal(await saved(page), undefined);
  await map(page, 37.56654321, 126.97876543, 14.8125);
  await capture.click();
  const add = dialog(page, 'Save current view');
  await add.getByText(/37.566543, 126.978765/).waitFor();
  await map(page, 10, 20, 8);
  const name = add.locator('#location-name');
  await name.fill('  서울 작업  ');
  await name.press('Enter');
  await favorites.getByTitle('Go to 서울 작업').waitFor();
  const [record] = await saved(page);
  assert.equal(record.primaryName, '서울 작업');
  assert.deepEqual([record.lat, record.lon, record.zoom], [37.56654321, 126.97876543, 14.8125]);
  const filter = favorites.getByPlaceholder('Filter favorites...');
  await filter.fill('Tokyo');
  await filter.press('Enter');
  await favorites.getByText('No favorites match your filter').waitFor();
  await filter.fill('서울');
  await favorites.getByTitle('Go to 서울 작업').waitFor();
  await page.reload();
  await map(page, 0, 0, 3);
  await open(page);
  await button(favorites, 'Go to 서울 작업').click();
  await favorites.waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => window.flights), [
    { center: [126.97876543, 37.56654321], zoom: 14.8125 },
  ]);
  assert.deepEqual(requests, []);
});

test('returning to the same view on a wrapped map does not create a duplicate', async (t) => {
  const page = await extension(t);
  const original = { lat: 48.857, lon: 2.352, primaryName: 'Paris' };
  await page.evaluate(
    async ({ key, original }) => {
      await chrome.storage.sync.set({ [key]: [original] });
      window.mmmap = {
        getZoom: () => 13.5,
        getCenter: () => ({
          lat: 48.857,
          lng: 362.352,
          wrap: () => ({ lat: 48.857, lng: 2.3519999999999754 }),
        }),
      };
    },
    { key, original }
  );
  const favorites = await open(page);
  await button(favorites, 'Save current view').click();
  const editor = dialog(page, 'Save current view');
  await editor.locator('#location-name').fill('Same view');
  await editor.getByText(/already in your favorites/).waitFor();
  assert.ok(await button(editor, 'Save to Favorites').isDisabled());
  await button(editor, 'Cancel').click();
  await map(page, 48.857, 2.35217578125, 13.5);
  await button(favorites, 'Save current view').click();
  await editor.locator('#location-name').fill('One pixel east');
  await button(editor, 'Save to Favorites').click();
  await button(favorites, 'Go to One pixel east').waitFor();
  const records = await saved(page);
  assert.equal(records.length, 2);
  assert.deepEqual(records[0], original);
  assert.equal(records[1].lon, 2.35217578125);
});

test('a selected pixel uses the last detected tile, independently of editable coordinates and map center', async (t) => {
  const page = await extension(t, { width: 320, height: 530 });
  await map(page, 50, 2, 18.125);
  await page.route('**/pixel/**', (route) =>
    route.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*' } })
  );
  const pick = (url) =>
    page.evaluate(
      (path) => fetch('https://backend.wplace.live/s0/pixel/' + path).then((r) => r.json()),
      url
    );
  await tab(page, 'Templates');
  await page.locator('#bm-input-file-template').setInputFiles({ name: 'anchor.png', mimeType: 'image/png', buffer: await png(page, 1, 1, 'black') });
  for (const input of await page.locator('#bm-contain-inputs input').all()) await input.fill('1');
  const favorites = await open(page);
  const capture = button(favorites, 'Save selected pixel');
  await capture.waitFor();
  assert.ok(await capture.isDisabled());
  await pick('1037/704?x=445&y=590');
  await favorites.getByText('Tile 1037, 704 · Pixel 445, 590').waitFor();
  await capture.click();
  const add = dialog(page, 'Save selected pixel');
  await pick('1024/1024?x=0&y=0');
  await add.locator('#location-name').fill('My pixel');
  await button(add, 'Save to Favorites').click();
  await favorites.getByTitle('Go to My pixel').waitFor();
  const [record] = await saved(page);
  assert.equal(record.secondaryInfo, 'Tile 1037, 704 · Pixel 445, 590');
  assert.ok(Math.abs(record.lon - 2.363379) < 0.000001);
  assert.ok(Math.abs(record.lat - 48.854306) < 0.000001);
  assert.equal(record.zoom, 18.125);
  await capture.click();
  await add.locator('#location-name').fill('Zero');
  await button(add, 'Save to Favorites').click();
  await favorites.getByTitle('Go to Zero').waitFor();
  await capture.click();
  await add.getByText(/already in your favorites/).waitFor();
  assert.ok(await button(add, 'Save to Favorites').isDisabled());
  await button(add, 'Cancel').click();
  assert.equal((await saved(page)).length, 2);
  await favorites.getByTitle('Go to Zero').click();
  await favorites.waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => window.flights), [{ center: [0, 0], zoom: 18.125 }]);
  assert.equal(await page.locator('#bm-input-tx').inputValue(), '1');
});

test('manual coordinate entry validates ranges, survives a pasted link and works without the map', async (t) => {
  const page = await extension(t, { width: 320, height: 420 });
  const favorites = await open(page);
  await button(favorites, 'Link or coordinates').click();
  const add = dialog(page, 'Add location');
  const name = add.locator('#location-name');
  const lat = add.locator('#location-lat');
  const lon = add.locator('#location-lon');
  const zoom = add.locator('#location-zoom');
  const link = add.locator('#location-link');
  const save = button(add, 'Save to Favorites');
  await name.fill('East');
  await lon.fill('2');
  await zoom.fill('1');
  assert.ok(await save.isDisabled());
  await lat.fill('0');
  await lon.fill('180.1');
  assert.ok(await save.isDisabled());
  await lon.fill('180');
  await zoom.fill('22.5');
  assert.ok(await save.isDisabled());
  await lat.fill('-30.125');
  await zoom.fill('0');
  await link.fill('https://wplace.live/?lat=0&lng=-3&zoom=2.5');
  assert.equal(await lat.inputValue(), '0');
  assert.equal(await zoom.inputValue(), '2.5');
  assert.ok(!(await lon.isEditable()));
  await link.fill('');
  assert.equal(await lat.inputValue(), '-30.125');
  await save.click();
  await favorites.getByTitle('Go to East').waitFor();
  const [record] = await saved(page);
  assert.deepEqual([record.lat, record.lon, record.zoom], [-30.125, 180, 0]);
  await favorites.getByTitle('Go to East').click();
  await favorites.getByText('Map not ready').waitFor();
  await map(page, 1, 2, 18);
  await favorites.getByTitle('Go to East').click();
  await favorites.waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => window.flights), [
    { center: [180, -30.125], zoom: 0 },
  ]);
});

test('renaming a synced favorite preserves raw fields, order and other parts, even after a rejected save', async (t) => {
  const page = await extension(t);
  const records = Array.from({ length: 90 }, (_, i) => ({
    lat: String(i),
    lng: '0',
    primaryName: 'Place ' + i,
    secondaryInfo: 'Existing city ' + i,
    fullAddress: 'Wplace legacy address ' + i,
    addedAt: 1000 + i,
    ...(i === 62 ? { zoom: 15.125 } : {}),
    extra: i + 700,
  }));
  await page.evaluate(
    ({ key, records }) =>
      chrome.storage.sync.set({
        [key]: { parts: 2 },
        [key + ':0']: records.slice(0, 45),
        [key + ':1']: records.slice(45),
      }),
    { key, records }
  );
  const getRecords = () =>
    page.evaluate(async (key) => {
      const data = await chrome.storage.sync.get(null);
      return Array.from({ length: data[key].parts }, (_, i) => data[key + ':' + i]).flat();
    }, key);
  const favorites = await open(page);
  const filter = favorites.getByPlaceholder('Filter favorites...');
  await filter.fill('Place 62');
  const edit = button(favorites, 'Rename Place 62');
  await edit.click();
  const editor = dialog(page, 'Rename favorite');
  const name = editor.locator('#location-name');
  assert.equal(await name.inputValue(), 'Place 62');
  await name.fill(' ');
  assert.ok(await button(editor, 'Save name').isDisabled());
  await name.press('Escape');
  assert.equal(await filter.inputValue(), 'Place 62');
  assert.deepEqual(await getRecords(), records);
  await edit.click();
  await name.fill('  그림 <마을>  ');
  await page.evaluate(() => {
    const post = window.postMessage.bind(window);
    window.postMessage = (msg, ...args) => {
      if (
        msg?.source === 'marukyu-marble-main-storage' &&
        msg.action === 'set' &&
        msg.payload?.items?.['bm-location-favorites']
      ) {
        window.postMessage = post;
        return post(
          {
            source: 'marukyu-marble-isolated-storage',
            id: msg.id,
            success: false,
            error: 'Quota reached',
          },
          '*'
        );
      }
      return post(msg, ...args);
    };
  });
  await button(editor, 'Save name').click();
  await editor.getByText(/Quota reached/).waitFor();
  assert.deepEqual(await getRecords(), records);
  await name.press('Enter');
  const renamed = favorites.getByTitle('Go to 그림 <마을>');
  await renamed.waitFor();
  assert.ok(await renamed.evaluate((el) => el.matches(':focus')));
  assert.ok(
    await renamed.evaluate((el) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      const hit = el.getRootNode().elementFromPoint(x + width / 2, y + height / 2);
      return el.contains(hit);
    })
  );
  records[62].primaryName = '그림 <마을>';
  assert.deepEqual(await getRecords(), records);
  await page.reload();
  await open(page);
  await filter.fill('legacy address 62');
  await favorites.getByTitle('Go to 그림 <마을>').waitFor();
  assert.equal(await favorites.locator('[title^="Go to "]').count(), 1);
  await favorites.getByText('Zoom 15.125').waitFor();
});

test('an incomplete sync does not permit writes and can be reopened when the missing part arrives', async (t) => {
  const page = await extension(t);
  const first = { lat: 1, lon: 0, primaryName: 'First' };
  const second = { lat: 2, lon: 0, primaryName: 'Second' };
  await page.evaluate(
    ({ key, first }) => chrome.storage.sync.set({ [key]: { parts: 2 }, [key + ':0']: [first] }),
    { key, first }
  );
  const panel = await open(page);
  await panel.getByRole('alert').waitFor();
  assert.equal(await button(panel, 'Link or coordinates').count(), 0);
  await tab(page, 'Work');
  await panel.waitFor({ state: 'hidden' });
  await page.evaluate(({ key, second }) => chrome.storage.sync.set({ [key + ':1']: [second] }), {
    key,
    second,
  });
  await open(page);
  await panel.getByTitle('Go to First').waitFor();
  await panel.getByTitle('Go to Second').waitFor();
  assert.deepEqual(await saved(page), { parts: 2 });
});

test('failure to remove obsolete parts after a successful edit never asks for a second save', async (t) => {
  const page = await extension(t);
  const first = { lat: 1, lon: 0, primaryName: 'First' };
  const second = { lat: 2, lon: 0, primaryName: 'Second' };
  await page.evaluate(
    async ({ key, first, second }) => {
      await chrome.storage.sync.set({
        [key]: { parts: 2 },
        [key + ':0']: [first],
        [key + ':1']: [second],
      });
      const post = window.postMessage.bind(window);
      window.postMessage = (msg, ...args) => {
        if (
          msg?.source === 'marukyu-marble-main-storage' &&
          msg.action === 'remove' &&
          msg.payload.keys.includes(key + ':0')
        ) {
          window.postMessage = post;
          return post(
            {
              source: 'marukyu-marble-isolated-storage',
              id: msg.id,
              success: false,
              error: 'Could not remove keys',
            },
            '*'
          );
        }
        return post(msg, ...args);
      };
    },
    { key, first, second }
  );
  const panel = await open(page);
  await button(panel, 'Rename First').click();
  const editor = dialog(page, 'Rename favorite');
  await editor.locator('#location-name').fill('Updated');
  await button(editor, 'Save name').click();
  await panel.getByText(/Favorites saved/).waitFor();
  assert.deepEqual(await saved(page), [{ ...first, primaryName: 'Updated' }, second]);
  await page.reload();
  await open(page);
  await button(panel, 'Go to Updated').waitFor();
  assert.equal(await panel.locator('[title^="Go to "]').count(), 2);
});
