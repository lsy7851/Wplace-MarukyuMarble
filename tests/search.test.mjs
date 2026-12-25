// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension } from './extension.mjs';

const point = (name, coordinates = [0, 37.5]) => ({
  geometry: { type: 'Point', coordinates },
  properties: { name, city: 'City', district: 'District', state: 'State', country: 'Country' },
});
async function setup(t, response) {
  const page = await extension(t);
  const requests = [];
  await page.route('https://photon.komoot.io/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    assert.equal(url.searchParams.get('limit'), '5');
    assert.equal(req.headers().referer, undefined);
    const query = url.searchParams.get('q');
    requests.push(query);
    const data = await response(query, requests.length);
    await route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      status: data.status ?? 200,
      json: { features: data.features ?? [] },
    });
  });
  await page.locator('#bm-search').click();
  const dialog = page.getByRole('dialog', { name: /Location Search/ });
  const input = dialog.getByPlaceholder('Search for a place...');
  await input.waitFor();
  return { page, requests, input, dialog };
}

test('place search coalesces Enter, orders GeoJSON coordinates, and shares favorite state', async (t) => {
  const { page, requests, input, dialog } = await setup(t, () => ({
    features: [
      null,
      point('invalid', [null, 30]),
      point('out of range', [130, -91]),
      point('서울'),
      ...Array.from({ length: 7 }, (_, i) => point('Place ' + i, [i + 1, 0])),
    ],
  }));
  await input.fill('  서울 & river ');
  await input.press('Enter');
  await input.press('Enter');
  const result = dialog.getByTitle('Go to 서울');
  await result.waitFor();
  assert.match(await result.innerText(), /State, Country/);
  assert.equal(await dialog.locator('[title^="Go to "]').count(), 5);
  await dialog.getByTitle('Add to favorites').first().click();
  await dialog.getByTitle('Remove from favorites').waitFor();
  await dialog.getByTitle('Clear search').click();
  await dialog.getByTitle('Go to 서울').waitFor();
  await input.fill('서울 & river');
  await dialog.getByTitle('Remove from favorites').click();
  await dialog.getByTitle('Remove from favorites').waitFor({ state: 'hidden' });
  await page.waitForTimeout(800);
  assert.deepEqual(requests, ['서울 & river']);
  await page.evaluate(() => {
    window.flights = [];
    window.mmmap = { flyTo: (opts) => window.flights.push(opts) };
  });
  await result.click();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => window.flights), [{ center: [0, 37.5], zoom: 16 }]);
});

test('place search skips IME fragments and permits retry after a provider error', async (t) => {
  const { page, requests, input, dialog } = await setup(t, (_, n) =>
    n === 1 ? { status: 503 } : { features: [] }
  );
  await input.fill('서');
  await input.evaluate((el) => {
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    el.value = '서우';
    el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
    el.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', isComposing: true })
    );
  });
  await page.waitForTimeout(820);
  assert.deepEqual(requests, []);
  await input.evaluate((el) => {
    el.value = '서울';
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
  });
  await dialog.getByText(/Press Enter to retry/).waitFor();
  await input.press('Enter');
  await dialog.getByText('No results found').waitFor();
  assert.deepEqual(requests, ['서울', '서울']);
});

test('clearing or closing search cancels both pending input and late results', async (t) => {
  let release;
  const pending = new Promise((resolve) => (release = resolve));
  const { page, requests, input, dialog } = await setup(t, async () => {
    await pending;
    return { features: [point('Old')] };
  });
  const started = page.waitForRequest('https://photon.komoot.io/api/**');
  await input.fill('Old');
  await input.press('Enter');
  await started;
  await dialog.getByTitle('Clear search').click();
  release();
  await input.fill('New');
  await input.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.locator('#bm-search').click();
  await input.waitFor();
  await page.waitForTimeout(1400);
  assert.equal(await input.inputValue(), '');
  assert.equal(await dialog.locator('[title^="Go to "]').count(), 0);
  assert.deepEqual(requests, ['Old']);
});
