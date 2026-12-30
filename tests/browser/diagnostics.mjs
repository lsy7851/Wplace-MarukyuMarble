// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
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

test('diagnostics use real coordinates including tile origins and stay available when minimized', async (t) => {
  const page = await extension(t, { width: 390, height: 720 });
  await page.locator('#bm-button-wrong-pixels').click();
  const empty = page.getByRole('dialog', { name: 'Wrong Pixels' });
  assert.match(await empty.innerText(), /Create or enable/);
  await empty.getByRole('button', { name: 'Close' }).click();
  await empty.waitFor({ state: 'hidden' });
  const left = await png(page, 1000, 1000, null, [[998, 0, 'white']]);
  const right = await png(page, 1000, 1000, null, [
    [2, 0, 'white'],
    [3, 0, 'white'],
  ]);
  await mockTiles(page, (url) => (url.includes('/1025/') ? right : left));
  await page.evaluate(() => {
    window.flights = [];
    window.mmmap = { flyTo: (options) => window.flights.push(options) };
  });
  await upload(page, await png(page, 6, 1, 'black'), [1024, 1024, 998, 0]);
  await page.getByRole('button', { name: 'Minimize Marukyu Marble' }).click();
  await page.locator('#bm-button-missing-pixels').click();
  const missing = page.getByRole('dialog', { name: 'Missing Pixels' });
  assert.match(await missing.innerText(), /Move the map/);
  await tile(page, 1024, 1024);
  await tile(page, 1025, 1024);
  const rows = missing.locator('button[title^="Go to pixel"]');
  assert.equal(await rows.count(), 2);
  assert.match(
    await rows.first().innerText(),
    /Tile 1025, 1024 · Pixel 0, 0\s+2 missing pixels · Black/
  );
  assert.match(await rows.last().innerText(), /Tile 1024, 1024 · Pixel 999, 0/);
  await rows.first().click();
  await missing.waitFor({ state: 'hidden' });
  const flights = await page.evaluate(() => window.flights);
  assert.equal(flights.length, 1);
  assert.equal(flights[0].zoom, 19.5);
  const center = tileToLatLng(1025, 1024, 0.5, 0.5);
  assert.ok(Math.abs(flights[0].center[0] - center.lng) < 1e-8);
  assert.ok(Math.abs(flights[0].center[1] - center.lat) < 1e-8);
  const coords = () =>
    page
      .locator('#bm-contain-inputs input')
      .evaluateAll((inputs) => inputs.map((input) => Number(input.value)));
  assert.deepEqual(await coords(), [1025, 1024, 0, 0]);
  await page.locator('#bm-button-wrong-pixels').click();
  const wrong = page.getByRole('dialog', { name: 'Wrong Pixels' });
  const first = wrong.locator('button[title^="Go to pixel"]').first();
  assert.match(await first.innerText(), /Pixel 2, 0\s+2 wrong pixels/);
  await first.click();
  await wrong.waitFor({ state: 'hidden' });
  assert.deepEqual(await coords(), [1025, 1024, 2, 0]);
  assert.equal(await page.evaluate(() => window.flights.length), 2);
});

test('a hollow locator is visible at takeoff, tracks the flight and releases its handlers', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null, [[1, 0, 'white']]));
  await upload(page, await png(page, 2, 1, 'black'), [1024, 1024, 0, 0]);
  await tile(page, 1024, 1024);
  await page.evaluate(() => {
    const events = new EventTarget();
    const canvas = document.querySelector('#map canvas');
    window.mmmap = {
      center: [0, 0],
      ox: 300,
      oy: 250,
      moving: false,
      calls: 0,
      on: (name, fn) => events.addEventListener(name, fn),
      off: (name, fn) => events.removeEventListener(name, fn),
      fire: (name) => events.dispatchEvent(new Event(name)),
      getCanvas: () => canvas,
      isMoving() {
        return this.moving;
      },
      flyTo({ center }) {
        const root = document.querySelector('marukyu-marble-ui').shadowRoot;
        this.atStart = root.querySelector('#bm-pixel-locator')?.dataset.kind;
        this.moving = true;
        this.center = center;
      },
      project({ lng, lat }) {
        this.calls++;
        return {
          x: this.ox + (lng - this.center[0]) * 200000,
          y: this.oy - (lat - this.center[1]) * 200000,
        };
      },
    };
  });
  const ring = page.locator('#bm-pixel-locator');
  for (const kind of ['missing', 'wrong']) {
    await page.locator('#bm-button-' + kind + '-pixels').click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('button[title^="Go to pixel"]').first().click();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => window.mmmap.atStart), kind);
    await ring.waitFor();
    assert.equal(await ring.getAttribute('data-kind'), kind);
    const geometry = () =>
      ring.evaluate((element) => {
        const { left, top, width, height } = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return [
          Math.round(left + width / 2),
          Math.round(top + height / 2),
          style.pointerEvents,
          style.backgroundColor,
        ];
      });
    const x = kind === 'missing' ? 300 : 325;
    assert.deepEqual(await geometry(), [x, 250, 'none', 'rgba(0, 0, 0, 0)']);
    await page.evaluate(() => {
      window.mmmap.ox = -100;
      window.mmmap.fire('move');
    });
    assert.equal((await geometry())[0], 0);
    await page.evaluate((next) => {
      window.mmmap.ox = next;
      window.mmmap.fire('move');
    }, x + 25);
    assert.equal((await geometry())[0], x + 25);
    await page.evaluate(() => {
      window.mmmap.moving = false;
      window.mmmap.fire('moveend');
    });
    assert.equal((await geometry())[0], x + 25);
    if (kind === 'missing') await page.keyboard.press('Escape');
    else await page.evaluate(() => window.mmmap.fire('click'));
    await ring.waitFor({ state: 'hidden' });
    assert.ok(
      await page.evaluate(() => {
        const { calls } = window.mmmap;
        window.mmmap.fire('move');
        return window.mmmap.calls === calls;
      })
    );
  }
});

test('OpenURL restores the locator once at the destination pixel center', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await upload(page, await png(page, 1, 1, 'black'), [1024, 1024, 7, 9]);
  await tile(page, 1024, 1024);
  await page.locator('#bm-button-settings-direct').click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByText('OpenURL', { exact: true }).click();
  await settings.getByText('Apply Settings').click();
  await settings.waitFor({ state: 'hidden' });
  const { lat, lng } = tileToLatLng(1024, 1024, 7.5, 9.5);
  const target = `https://wplace.live/?lat=${lat}&lng=${lng}&zoom=19.5`;
  await page.route(target, (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><body style="margin:0"><canvas width="900" height="600"></canvas></body>',
    })
  );
  await page.locator('#bm-button-missing-pixels').click();
  await Promise.all([
    page.waitForURL(target),
    page.getByRole('dialog').getByTitle('Go to pixel 7, 9').click(),
  ]);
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
  assert.equal(await ring.getAttribute('data-kind'), 'missing');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('mmPixelLocator')), null);
  await page.reload();
  await ready();
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  );
  assert.equal(await ring.count(), 0);
});
