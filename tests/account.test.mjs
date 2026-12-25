// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension } from './extension.mjs';

const me = 'https://backend.wplace.live/s0/me';
const profile = { id: 0, name: '<b>Tester</b>', level: 1.75, pixelsPainted: 29, droplets: 12345 };
const headers = { 'access-control-allow-origin': '*' };

async function account(t) {
  const page = await extension(t);
  let next;
  await page.route(me, (route) => route.fulfill({ headers, ...next }));
  const send = async (record, status = 200) => {
    next = { json: record, status };
    const returned = await page.evaluate(async (url) => (await fetch(new Request(url))).json(), me);
    assert.deepEqual(returned, record);
  };
  return { page, send, charge: page.locator('#bm-user-fullcharge-content') };
}

test('Wplace profiles preserve names as text, localized stats and fractional recharge progress', async (t) => {
  const { page, send, charge } = await account(t);
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T12:00:10Z'));
  await send({ ...profile, charges: { count: 1.75, max: 3, cooldownMs: 2000 } });
  await page.getByText(/<b>Tester<\/b>/).waitFor();
  assert.match(await page.locator('#bm-user-droplets-content').innerText(), /12,345/);
  assert.match(await page.locator('#bm-user-nextlevel-content').innerText(), /1 pixel$/);
  assert.match(await charge.innerText(), /3s\s*\(1\/3\)/);
  await page.clock.runFor(1000);
  assert.match(await charge.innerText(), /2s\s*\(2\/3\)/);
  await page.clock.runFor(1000);
  assert.match(await charge.innerText(), /1s/);
  await page.clock.runFor(500);
  assert.match(await charge.innerText(), /FULL/);
});

test('zero charges, absent charges and refreshed accounts have distinct timer states', async (t) => {
  const { page, send, charge } = await account(t);
  await send({ ...profile, charges: 0, maxCharges: 121, cooldownMs: 30000 });
  await charge.filter({ hasText: /1h 0m 30s\s*\(0\/121\)/ }).waitFor();
  await send({ ...profile, charges: { count: 2, max: 2 }, pixelsPainted: 30 });
  await charge.filter({ hasText: 'FULL' }).waitFor();
  assert.match(await page.locator('#bm-user-nextlevel-content').innerText(), /0 pixels/);
  await send(profile);
  await charge.filter({ hasText: 'N/A' }).waitFor();
  await send({ ...profile, charges: { count: 0, max: 2 } });
  await charge.filter({ hasText: /1m 0s\s*\(0\/2\)/ }).waitFor();
  await send({ status: 401 });
  await page.locator('#bm-user-name').filter({ hasText: 'Guest' }).waitFor();
  assert.match(await charge.innerText(), /N\/A/);
});

test('logout wins over late profiles and unrelated /me responses are ignored', async (t) => {
  const { page, send, charge } = await account(t);
  await send({ ...profile, charges: { count: 1, max: 1 } });
  await charge.filter({ hasText: 'FULL' }).waitFor();
  const late = me + '?slow';
  let resume;
  const blocked = new Promise((resolve) => (resume = resolve));
  await page.route(late, async (route) => {
    await blocked;
    await route.fulfill({ headers, json: profile });
  });
  const started = page.waitForRequest(late);
  await page.evaluate((url) => {
    window.lateProfile = fetch(url);
  }, late);
  await started;
  await page.route(me, (route) => route.fulfill({ headers, status: 401, body: 'Signed out' }));
  await page.evaluate((url) => fetch(url).then((r) => r.text()), me);
  const guest = page.locator('#bm-user-name').filter({ hasText: 'Guest' });
  await guest.waitFor();
  resume();
  await page.evaluate(() => window.lateProfile.then((r) => r.json()));
  await page.route('https://example.org/me', (route) => route.fulfill({ headers, json: profile }));
  await page.evaluate(() => fetch('https://example.org/me').then((r) => r.json()));
  await page.waitForTimeout(100);
  assert.ok(await guest.isVisible());
  assert.match(await charge.innerText(), /N\/A/);
});
