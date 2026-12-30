// SPDX-License-Identifier: MPL-2.0
import { openTools, openUsedColors } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, mockTiles, upload, tile } from '../extension.mjs';

async function changingTile(page) {
  const black = await png(page, 1000, 1000, 'black');
  const white = await png(page, 1000, 1000, 'white');
  // Padding after the PNG end marker changes no pixels. Force a size collision.
  const size = Math.max(black.length, white.length);
  const pad = (buffer) => Buffer.concat([buffer, Buffer.alloc(size - buffer.length)]);
  let image = pad(black);
  await mockTiles(page, () => image);
  await upload(page, await png(page, 1, 1, 'black'), [200, 300, 0, 0]);
  return () => {
    image = pad(white);
  };
}

test('the same tile can change without changing its byte length', async (t) => {
  const page = await extension(t);
  const change = await changingTile(page);
  const read = async () => (await tile(page, 200, 300, [[0, 0]])).samples[0];
  assert.deepEqual(await read(), [0, 0, 0, 255]);
  assert.deepEqual(await read(), [0, 0, 0, 255]);
  assert.match(await page.locator('#bm-mini-tracker').innerText(), /1 \/ 1 pixels/);
  change();
  assert.deepEqual(await read(), [255, 255, 255, 255]);
  assert.match(await page.locator('#bm-mini-tracker').innerText(), /0 \/ 1 pixels/);
});

test('cache preferences, live counts and pause survive the relevant UI transitions', async (t) => {
  const page = await extension(t);
  const change = await changingTile(page);
  const read = async () =>
    tile(page, 200, 300, [
      [0, 0],
      [1, 1],
    ]);
  const first = await read();
  assert.deepEqual(await read(), first);
  const settings = page.getByRole('dialog', { name: 'Settings' });
  const openSettings = () => page.locator('#bm-button-settings-direct').click();
  await openSettings();
  const stats = page.locator('#bm-cache-stats');
  assert.match(await stats.innerText(), /Cache enabled · 1\/500 tiles\s+Session hits 1 · misses 1/);
  await page.locator('#bm-cache-toggle').getByText('OFF').click();
  await settings.getByText('Save and close').click();
  await settings.waitFor({ state: 'hidden' });
  assert.deepEqual(await read(), first);
  await openTools(page);
  const toggle = page.locator('#bm-button-pause-tiles');
  await toggle.click();
  assert.match(await toggle.innerText(), /Resume/);
  change();
  assert.deepEqual(await read(), first);
  assert.equal((await tile(page, 202, 302)).width, 1000);
  assert.match(await page.locator('#bm-mini-tracker').innerText(), /1 \/ 1 pixels/);
  await toggle.click();
  assert.match(await toggle.innerText(), /Pause/);
  const live = await read();
  assert.deepEqual(live.samples, [
    [255, 255, 255, 255],
    [0, 0, 0, 255],
  ]);
  assert.match(await page.locator('#bm-mini-tracker').innerText(), /0 \/ 1 pixels/);
  await toggle.click();
  await page.getByText('Tile updates paused', { exact: true }).waitFor();
  await page.waitForFunction(async () => (await chrome.storage.sync.get('mmTileRefreshPaused')).mmTileRefreshPaused);
  await page.reload();
  await openUsedColors(page);
  await page.locator('#bm-color-list').getByText('Black', { exact: true }).waitFor();
  assert.match(await toggle.innerText(), /Resume/);
  assert.equal((await read()).width, 1000);
  await toggle.click();
  assert.deepEqual(await read(), live);
  await openSettings();
  assert.match(await stats.innerText(), /Cache disabled · 0\/500 tiles/);
});

test('creating a second template invalidates an already processed tile', async (t) => {
  const page = await extension(t);
  const black = await png(page, 1, 1, 'black');
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await page.evaluate(() => {
    window.refreshes = [];
    window.mmmap = {
      getStyle: () => ({ sources: { 'pixel-art-layer': { type: 'raster' } } }),
      refreshTiles: (id) => window.refreshes.push(id),
    };
  });
  await upload(page, black, [1, 2, 0, 0]);
  const read = async () =>
    (
      await tile(page, 1, 2, [
        [1, 1],
        [4, 1],
      ])
    ).samples;
  assert.deepEqual(await read(), [
    [0, 0, 0, 255],
    [255, 255, 255, 255],
  ]);
  await upload(page, black, [1, 2, 1, 0], 'second.png');
  assert.deepEqual(await read(), [
    [0, 0, 0, 255],
    [0, 0, 0, 255],
  ]);
  assert.deepEqual(await page.evaluate(() => window.refreshes), [
    'pixel-art-layer',
    'pixel-art-layer',
  ]);
});

test('simultaneous fetches of the same tile both receive the overlay', async (t) => {
  const page = await extension(t);
  await changingTile(page);
  const fetchTile = () => tile(page, 200, 300, [[1, 1]]);
  const [a, b] = await Promise.all([fetchTile(), fetchTile()]);
  assert.equal(a.width, 3000);
  assert.deepEqual(a, b);
  assert.match(await page.locator('#bm-mini-tracker').innerText(), /1 \/ 1 pixels/);
});
