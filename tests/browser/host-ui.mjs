// SPDX-License-Identifier: MPL-2.0
import { openCoordinates } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension } from '../extension.mjs';
import { addHostStyles, hostButtonStyle, panelMetrics } from '../host-styles.mjs';

test('extension styles leave inherited Tailwind properties on page controls intact', async (t) => {
  const page = await extension(t);
  assert.equal(await page.evaluate(hostButtonStyle), 'dashed rgb(200, 5, 80)');
});

test('a Wplace subdomain keeps map and pixel controls clickable alongside the overlay', async (t) => {
  const page = await extension(t);
  const url = 'https://app.wplace.live/';
  await page.route(url, (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><style>
      #map { position: fixed; inset: 0; z-index: 2147483646; }
      .selected-pixel { position: absolute; right: 1em; bottom: 1em; }
    </style>
    <div id="map">
      <div class="selected-pixel"><button><span>1445, 590</span></button></div>
    </div>`,
    })
  );
  await page.route('https://backend.wplace.lol/s0/pixel/**', (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: {},
    })
  );
  await page.goto(url);
  await page.locator('#bm-overlay').waitFor();
  await page.evaluate(() => {
    const button = document.querySelector('.selected-pixel button');
    let y = 590;
    button.addEventListener('click', () => {
      button.querySelector('span').textContent = '1445, ' + y;
      fetch('https://backend.wplace.lol/s0/pixel/1037/704?x=445&y=' + y);
      y++;
    });
  });
  await page.locator('.selected-pixel button').click();
  const label = page.locator('#map > #bm-display-coords');
  await label.waitFor();
  assert.equal(await label.count(), 1);
  assert.equal(await label.evaluate((el) => getComputedStyle(el).userSelect), 'text');
  await openCoordinates(page);
  await page.locator('#bm-dest-button-coords').click();
  assert.equal(await page.locator('#bm-dest-input-py').inputValue(), '590');
  await page.getByRole('button', { name: 'Save selected pixel' }).click();
  const modal = page.getByRole('dialog', { name: 'Save selected pixel' });
  await modal.getByRole('button', { name: 'Close' }).click();
  await modal.waitFor({ state: 'hidden' });
  await page.locator('.selected-pixel button').click();
  await label.filter({ hasText: 'Px Y: 591' }).waitFor();
  assert.equal(await label.count(), 1);
});

test('host theme changes cannot clip coordinate inputs or hide panel controls', async (t) => {
  const page = await extension(t, { width: 320, height: 640 });
  await openCoordinates(page);
  const before = await page.evaluate(panelMetrics);
  await page.evaluate(addHostStyles);
  const body = page.locator('#bm-overlay-body');
  assert.equal(await body.evaluate((el) => el.scrollWidth - el.clientWidth), 0);
  assert.deepEqual(JSON.parse(await page.evaluate(panelMetrics)), JSON.parse(before));
  const field = page.locator('#bm-dest-input-py');
  await field.fill('999');
  await page.locator('#bm-button-settings-direct').click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('button', { name: 'Close' }).click();
  await settings.waitFor({ state: 'hidden' });
  assert.equal(await field.inputValue(), '999');
  const toggle = page.locator('#bm-title-container button');
  await toggle.click();
  await field.waitFor({ state: 'hidden' });
  await toggle.click();
  await field.waitFor();
});
