// SPDX-License-Identifier: MPL-2.0
import { openCoordinates } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension } from '../extension.mjs';

const panel =
  '<div class="game-panel-surface"><div class="selected-pixel"><div><button><span>1445, 590</span></button></div></div></div>';
const headers = { 'access-control-allow-origin': '*' };
const pixel = (page, url) =>
  page.evaluate(
    (path) => fetch('https://backend.wplace.live/s0/pixel/' + path).then((r) => r.text()),
    url
  );

test('the native Wplace panel receives one matching coordinate label and owns its lifetime', async (t) => {
  const page = await extension(t, { html: '<span>1445, 590</span>' });
  const label = page.locator('#bm-display-coords');
  await page.route('**/pixel/**', (route) => route.fulfill({ headers, json: {} }));
  await pixel(page, '1037/704?x=445&y=590');
  await openCoordinates(page);
  await page.locator('#bm-dest-button-coords').click();
  assert.equal(await label.count(), 0);
  await page.evaluate((html) => document.body.insertAdjacentHTML('beforeend', html), panel);
  await label.waitFor();
  assert.equal(await label.textContent(), '(Tl X: 1037, Tl Y: 704, Px X: 445, Px Y: 590)');
  assert.equal(await page.locator('.game-panel-surface > #bm-display-coords').count(), 1);
  await page.locator('.game-panel-surface').evaluate((node, html) => {
    node.outerHTML = html;
  }, panel);
  await label.waitFor();
  await page.locator('.selected-pixel button span').evaluate((span) => {
    span.firstChild.data = '0,0';
  });
  await label.waitFor({ state: 'detached' });
  await pixel(page, '4/8?x=0&y=0');
  await label.waitFor();
  assert.equal(await label.textContent(), '(Tl X: 4, Tl Y: 8, Px X: 0, Px Y: 0)');
  assert.equal(await page.locator('#bm-dest-input-tx').inputValue(), '1037');
  await page.locator('.selected-pixel').evaluate((node) => node.remove());
  await label.waitFor({ state: 'detached' });
});
test('out-of-order pixel responses cannot replace the last selected tile', async (t) => {
  const page = await extension(t, { html: panel });
  let release;
  const pending = new Promise((resolve) => (release = resolve));
  await page.route('**/pixel/**', async (route) => {
    if (route.request().url().includes('1033/')) await pending;
    await route.fulfill({ headers, json: {} });
  });
  const started = page.waitForRequest('**/pixel/1033/**');
  const slow = pixel(page, '1033/704?x=445&y=590');
  await started;
  await pixel(page, '1037/704?x=445&y=590');
  await page.locator('#bm-display-coords').waitFor();
  release();
  await slow;
  await openCoordinates(page);
  await page.locator('#bm-dest-button-coords').click();
  assert.equal(await page.locator('#bm-dest-input-tx').inputValue(), '1037');
  assert.match(await page.locator('#bm-display-coords').textContent(), /Tl X: 1037/);
});

test('coordinate details survive updated copy controls and ignore hidden or stale pixels', async (t) => {
  const page = await extension(t, {
    html: `
    <div class="selected-pixel" hidden><button>1445, 590</button></div>
    <div class="rounded-box">
      <div class="selected-pixel"><button>1445, <b>590</b></button></div>
    </div>`,
  });
  await page.route('**/pixel/**', (route) => route.fulfill({ headers, json: {} }));
  await pixel(page, '1037/704?x=445&y=590');
  const label = page.locator('.rounded-box > #bm-display-coords');
  await label.waitFor();
  await page.locator('.rounded-box').evaluate((el) => {
    el.innerHTML =
      '<div class="selected-pixel"><a role="button" aria-label="Copy 1445, 590">Copy</a></div>';
  });
  await label.waitFor();
  assert.equal(await page.locator('#bm-display-coords').count(), 1);
  await page
    .locator('.selected-pixel a')
    .evaluate((el) => el.setAttribute('aria-label', '1446, 590'));
  await label.waitFor({ state: 'detached' });
  assert.equal(await page.locator('#bm-display-coords').count(), 0);
});
