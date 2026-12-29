// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension } from '../extension.mjs';

test('browser cases share only the Chromium session', async (t) => {
  let previous;
  const probe = 'https://fixture.invalid/page-only';
  await t.test('seed the extension, website and page', async (t) => {
    const page = await extension(t, { width: 375, html: '<div id="only-here"></div>' });
    previous = page;
    await page.route(probe, (route) =>
      route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        body: 'local fixture',
      })
    );
    assert.equal(
      await page.evaluate((url) => fetch(url).then((r) => r.text()), probe),
      'local fixture'
    );
    await page.evaluate(async () => {
      await chrome.storage.sync.set({ mmTestSync: 123 });
      await chrome.storage.local.set({ mmTestLocal: 456 });
      localStorage.setItem('previous', '1');
      sessionStorage.setItem('previous', '1');
      document.cookie = 'previous=1';
      await new Promise((resolve, reject) => {
        const request = indexedDB.open('previous');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          request.result.close();
          resolve();
        };
      });
    });
  });
  await t.test('reset state and block the now-unmocked request', async (t) => {
    const page = await extension(t);
    assert.equal(page.context(), previous.context());
    assert.ok(previous.isClosed());
    assert.equal(page.context().pages().length, 1);
    assert.equal(page.viewportSize().width, 1366);
    assert.equal(await page.locator('#only-here').count(), 0);
    const state = await page.evaluate(async () => ({
      sync: await chrome.storage.sync.get('mmTestSync'),
      local: await chrome.storage.local.get('mmTestLocal'),
      leaked: (await indexedDB.databases()).some(({ name }) => name === 'previous'),
      site: localStorage.getItem('previous'),
      session: sessionStorage.getItem('previous'),
      cookies: document.cookie,
    }));
    assert.deepEqual(state, {
      sync: {},
      local: {},
      leaked: false,
      site: null,
      session: null,
      cookies: '',
    });
    const failure = async () => {
      const failed = page.waitForEvent('requestfailed', (req) => req.url() === probe);
      await page.evaluate((url) => fetch(url).catch(() => null), probe);
      return (await failed).failure().errorText;
    };
    assert.match(await failure(), /ERR_BLOCKED_BY_CLIENT/);
    // Exercise the second barrier on a reserved .invalid name only. Chromium's
    // navigator.onLine can be true even when this context is offline.
    await page.route(probe, (route) => route.continue());
    assert.match(await failure(), /ERR_INTERNET_DISCONNECTED/);
  });
});
