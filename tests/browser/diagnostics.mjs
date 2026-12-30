// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { tab } from '../workspace.mjs';
import { tileToLatLng } from '../../src/utils/coordinates.js';
import assert from 'node:assert/strict';
import { extension, png, mockTiles, upload, tile } from '../extension.mjs';

test('composition samples native board pixels and keeps the 3x image and nonstandard fallback', async (t) => {
  const page = await extension(t);
  let board = await png(page, 1000, 1000, 'white', [[999, 999, 'black']]);
  await mockTiles(page, () => board);
  await upload(page, await png(page, 2, 1, 'black'), [11, 12, 998, 999]);
  await page.evaluate(() => {
    const proto = Object.getPrototypeOf(new OffscreenCanvas(1, 1).getContext('2d'));
    const read = proto.getImageData;
    window.boardReads = [];
    proto.getImageData = function (...args) {
      if (this.canvas.width >= 1000) window.boardReads.push(args.slice(2, 4));
      return read.apply(this, args);
    };
  });
  const points = [
    [2994, 2997],
    [2995, 2998],
    [2999, 2999],
  ];
  assert.deepEqual(await tile(page, 11, 12, points), {
    width: 3000,
    samples: [
      [255, 255, 255, 255],
      [0, 0, 0, 255],
      [0, 0, 0, 255],
    ],
  });
  assert.match(await page.locator('#bm-mini-tracker').innerText(), /1 \/ 2 pixels/);
  board = await png(page, 500, 500, 'white');
  assert.equal((await tile(page, 11, 12)).width, 3000);
  assert.match(await page.locator('#bm-mini-tracker').innerText(), /0 \/ 2 pixels/);
  assert.deepEqual(await page.evaluate(() => window.boardReads), [
    [1000, 1000],
    [3000, 3000],
  ]);
});

test('the error map marks correct and incorrect pixels without changing progress', async (t) => {
  const page = await extension(t);
  await mockTiles(
    page,
    await png(page, 1000, 1000, null, [
      [0, 0, 'black'],
      [1, 0, 'white'],
      [3, 0, 'black'],
    ])
  );
  await upload(
    page,
    await png(page, 4, 1, null, [
      [0, 0, 'black'],
      [1, 0, 'black'],
      [2, 0, 'black'],
    ]),
    [11, 12, 0, 0]
  );
  await page.evaluate(() => {
    window.refreshes = [];
    window.mmmap = {
      getStyle: () => ({ sources: { 'pixel-art-layer': { type: 'raster' } } }),
      refreshTiles: (id) => window.refreshes.push(id),
    };
  });
  await page.locator('#bm-button-error-map').click();
  const points = [
    [0, 0],
    [3, 0],
    [6, 0],
    [9, 0],
  ];
  const {
    samples: [correct, wrong, missing, transparent],
  } = await tile(page, 11, 12, points);
  assert.ok(correct[1] > 70 && correct[0] === 0);
  assert.ok(wrong[0] === 255 && wrong[1] < 55);
  assert.deepEqual(missing, [0, 0, 0, 0]);
  assert.deepEqual(transparent, [0, 0, 0, 255]);
  assert.match(await page.locator('#bm-mini-tracker').innerText(), /1 \/ 3 pixels/);
  await page.locator('#bm-button-error-map').click();
  assert.deepEqual(await page.evaluate(() => window.refreshes), [
    'pixel-art-layer',
    'pixel-art-layer',
  ]);
  assert.deepEqual((await tile(page, 11, 12, points)).samples.slice(0, 2), [
    [0, 0, 0, 255],
    [255, 255, 255, 255],
  ]);
});

test('Work reports pixels; Correction groups cross-tile neighbors and separates disconnected runs', async (t) => {
  const page = await extension(t);
  const left = await png(page, 1000, 1000, null, [[998, 0, 'white']]);
  const right = await png(page, 1000, 1000, null, [
    [2, 0, 'white'],
    [3, 0, 'white'],
    [5, 0, 'white'],
  ]);
  await mockTiles(page, (url) => (url.includes('/1025/') ? right : left));
  await page.evaluate(() => {
    window.flights = [];
    window.mmmap = {
      getCanvas: () => document.querySelector('#map canvas'),
      project: ({ lat, lng }) => ({ x: 400 + lng * 1000, y: 200 - lat * 1000 }),
      flyTo: (options) => window.flights.push(options),
    };
  });
  await upload(page, await png(page, 8, 1, 'black'), [1024, 1024, 998, 0]);
  await tile(page, 1024, 1024);
  await tile(page, 1025, 1024);
  const work = await tab(page, 'Work');
  const numbers = work.locator('#bm-mini-tracker #mm-work-counts');
  assert.deepEqual(await numbers.locator('dd').allTextContents(), ['4', '4']);
  assert.equal(await numbers.locator('button').count(), 0);
  assert.equal(await work.getByRole('button', { name: 'Region list' }).count(), 0);
  await page.getByRole('button', { name: 'Collapse panel' }).click();
  await page.locator('#bm-button-error-map').waitFor();
  assert.equal(await page.locator('#mm-review-shortcuts').count(), 0);
  await page.getByRole('button', { name: 'Expand Marukyu Marble' }).click();

  const correction = await tab(page, 'Correction');
  await correction.locator('#mm-review-count').getByText('3 regions · 4 pixels').waitFor();
  await correction.getByRole('button', { name: 'Region list' }).click();
  const wrong = page.getByRole('dialog', { name: 'Wrong-color regions' });
  const groups = wrong.getByRole('button', { name: /Black/ });
  assert.equal(await groups.count(), 3);
  assert.match(await groups.first().innerText(), /2 × 1[\s\S]*2 pixels/);
  await wrong.getByRole('button', { name: 'Close' }).click();
  await correction.locator('#mm-review-missing').click();
  await correction.locator('#mm-review-count').getByText('2 regions · 4 pixels').waitFor();
  await page.getByRole('button', { name: 'Collapse panel' }).click();
  assert.ok(!(await page.locator('#bm-button-error-map').isVisible()));
  const shortcuts = page.locator('#mm-review-shortcuts');
  await shortcuts.getByRole('button', { name: 'Region list' }).click();
  const missing = page.getByRole('dialog', { name: 'Unpainted regions' });
  const entries = missing.getByRole('button', { name: /Black/ });
  assert.equal(await entries.count(), 2);
  assert.match(await entries.first().innerText(), /3 × 1[\s\S]*3 pixels/);
  await entries.first().click();
  await missing.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => window.flights.length === 1);
  assert.equal(await page.locator('#bm-pixel-locator').count(), 0);
  await shortcuts.getByRole('button', { name: 'Next region' }).click();
  await page.waitForFunction(() => window.flights.length === 2);
  await page.getByRole('button', { name: 'Expand Marukyu Marble' }).click();
  await correction.getByText('2 / 2', { exact: true }).waitFor();
  assert.equal(await correction.locator('#mm-review-missing').getAttribute('aria-pressed'), 'true');
});

test('a single-cell group has a bold outer border without a round locator', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await upload(page, await png(page, 1, 1, 'black'), [1024, 1024, 0, 0]);
  await page.evaluate(() => {
    const scale = (2048000 / 360) * 24;
    window.mmmap = {
      getCanvas: () => document.querySelector('#map canvas'),
      project: ({ lat, lng }) => ({ x: 560 + lng * scale, y: 300 - lat * scale }),
      flyTo() {},
    };
  });
  await tile(page, 1024, 1024);
  const correction = await tab(page, 'Correction');
  await correction.locator('#mm-review-go').click();
  await page.waitForFunction(() => {
    const c = document
      .querySelector('marukyu-marble-ui')
      .shadowRoot.querySelector('#mm-review-outline');
    return c?.getContext('2d').getImageData(555, 310, 1, 1).data[3] === 255;
  });
  const alpha = await page.locator('#mm-review-outline').evaluate((el) => {
    const ctx = el.getContext('2d');
    return [552, 555, 558, 571].map((x) => ctx.getImageData(x, 310, 1, 1).data[3]);
  });
  assert.deepEqual(alpha.slice(0, 3), [0, 255, 255]);
  assert.ok(alpha[3] < 50);
  assert.equal(await page.locator('#bm-pixel-locator').count(), 0);
  await tab(page, 'Work');
  assert.equal(await page.locator('#mm-review-outline').count(), 0);
});

test('OpenURL restores a conflict marker once without a circular group locator', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await upload(page, await png(page, 1, 1, 'black'), [1024, 1024, 7, 9]);
  await upload(page, await png(page, 1, 1, 'white'), [1024, 1024, 7, 9], 'Other.png');
  await tile(page, 1024, 1024);
  await page.getByText('1 conflicts').waitFor();
  await page.locator('#bm-button-settings-direct').click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByText('OpenURL', { exact: true }).click();
  await settings.getByText('Save and close').click();
  await settings.waitFor({ state: 'hidden' });
  const { lat, lng } = tileToLatLng(1024, 1024, 7.5, 9.5);
  const target = `https://wplace.live/?lat=${lat}&lng=${lng}&zoom=19.5`;
  await page.route(target, (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><body style="margin:0"><canvas width="900" height="600"></canvas></body>',
    })
  );
  await Promise.all([page.waitForURL(target), page.getByText('1 conflicts').click()]);
  async function ready() {
    await page.locator('#bm-overlay').waitFor();
    await page.evaluate(() => {
      window.mmmap = {
        on() {},
        off() {},
        isMoving: () => true,
        loaded: () => false,
        getCanvas: () => document.querySelector('canvas'),
        project: () => ({ x: 540, y: 220 }),
      };
      window.postMessage({ source: 'marukyu-marble-main', type: 'MAP_READY' }, '*');
    });
  }
  await ready();
  const ring = page.locator('#bm-pixel-locator');
  await ring.waitFor();
  assert.equal(await ring.getAttribute('data-kind'), 'wrong');
  assert.equal(await ring.evaluate((el) => getComputedStyle(el).borderRadius), '2px');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('mmPixelLocator')), null);
  await page.reload();
  await ready();
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  );
  assert.equal(await ring.count(), 0);
});
