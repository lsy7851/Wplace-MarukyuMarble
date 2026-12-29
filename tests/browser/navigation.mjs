// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension } from '../extension.mjs';

async function enter(page, coords) {
  for (const [index, value] of coords.entries()) {
    await page.locator('#bm-contain-inputs input').nth(index).fill(String(value));
  }
}

test('FlyTo follows the entered coordinates, Detect copies only valid Wplace pixel responses', async (t) => {
  const page = await extension(t);
  await page.evaluate(() => {
    window.flights = [];
    window.mmmap = { flyTo: (options) => window.flights.push(options) };
  });
  await page.route('**/pixel/**', (route) =>
    route.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*' } })
  );
  await page.evaluate(async () => {
    await fetch('https://backend.wplace.live/s0/pixel/0/2047?x=999&y=0');
    await fetch('https://backend.wplace.live/s0/pixel/1/1?x=2.5&y=3');
    await fetch('https://backend.wplace.live/s0/pixel/1/1?x=2&y=1000');
  });
  await page.locator('#bm-button-coords').click();
  const getInputs = () =>
    page
      .locator('#bm-contain-inputs input')
      .evaluateAll((inputs) => inputs.map((input) => input.value));
  assert.deepEqual(await getInputs(), ['0', '2047', '999', '0']);
  await enter(page, [1024, 1024, 0, 0]);
  const fly = page.locator('#bm-button-flyto');
  await fly.click();
  await page.waitForFunction(() => window.flights.length === 1);
  assert.deepEqual(await page.evaluate(() => window.flights), [{ center: [0, 0], zoom: 16 }]);
  for (const invalid of ['', '0.5', '-1', '1000']) {
    await page.locator('#bm-input-px').fill(invalid);
    await fly.click();
    assert.match(await page.locator('#bm-output-status').inputValue(), /whole tile/);
  }
  assert.equal(await page.evaluate(() => window.flights.length), 1);
  await page.locator('#bm-button-coords').click();
  assert.deepEqual(await getInputs(), ['0', '2047', '999', '0']);
});

test('OpenURL uses the current tab, including zero latitude and longitude', async (t) => {
  const page = await extension(t);
  await page.locator('#bm-button-settings-direct').click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByText('OpenURL', { exact: true }).click();
  await settings.getByText('Apply Settings').click();
  await settings.waitFor({ state: 'hidden' });
  await enter(page, [1024, 1024, 0, 0]);
  const target = 'https://wplace.live/?lat=0&lng=0&zoom=13.62';
  await page.route(target, (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><title>Map</title>',
    })
  );
  await Promise.all([page.waitForURL(target), page.locator('#bm-button-flyto').click()]);
  assert.equal(page.context().pages().length, 1);
});

test('map readiness errors do not leave a listener consuming a later request', async (t) => {
  const page = await extension(t);
  await enter(page, [1024, 1024, 0, 0]);
  const fly = page.locator('#bm-button-flyto');
  await fly.click();
  const waitForStatus = (message) =>
    page.waitForFunction(
      (text) =>
        document
          .querySelector('marukyu-marble-ui')
          .shadowRoot.querySelector('#bm-output-status')
          .value.includes(text),
      message
    );
  await waitForStatus('Map not ready');
  await page.evaluate(() => {
    window.flights = [];
    window.mmmap = { flyTo: (opts) => window.flights.push(opts) };
  });
  await fly.click();
  await waitForStatus('Navigating to tile 1024,1024');
  assert.equal(await page.evaluate(() => window.flights.length), 1);
});
