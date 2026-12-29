// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { openUsedColors } from '../workspace.mjs';
import assert from 'node:assert/strict';
import { extension, png, upload, tile, mockTiles } from '../extension.mjs';

const palette = `<div class="fixed bottom-0" id="paint-panel" style="position:fixed;right:0;bottom:0">
  <div class="rounded-box"><header><h2>Paint</h2></header>
    <div>
      <button id="color-0">Eraser</button>
      <button id="color-1"><span>Black</span></button>
      <button id="color-5">White</button>
      <button id="color-32">Medium Gray</button>
    </div>
  </div>
</div>`;

test('X-click exclusively enhances a native color and releases on keyup or blur', async (t) => {
  const page = await extension(t, { html: palette });
  await upload(
    page,
    await png(page, 3, 1, 'black', [
      [1, 0, 'white'],
      [2, 0, '#aaaaaa'],
    ]),
    [21, 32, 0, 0]
  );
  await page.evaluate(() => {
    window.selections = [];
    document.body.style.cursor = 'grab';
    document.querySelector('#paint-panel').addEventListener('click', (event) => {
      window.selections.push(event.target.closest('button').id);
    });
  });
  await openUsedColors(page);
  const menu = page.locator('#bm-color-list');
  const checked = () =>
    menu
      .locator('input:checked')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
  await page.keyboard.down('x');
  await page.locator('#color-1 span').click();
  assert.deepEqual(await checked(), ['Enhance Black']);
  await page.locator('#color-5').click();
  assert.deepEqual(await checked(), ['Enhance White']);
  await page.locator('#color-0').click();
  assert.deepEqual(await checked(), ['Enhance White']);
  await page.keyboard.up('x');
  assert.equal(await page.evaluate(() => document.body.style.cursor), 'grab');
  assert.deepEqual(await page.evaluate(() => window.selections), []);
  await page.locator('#color-1').click();
  await menu.getByRole('button', { name: 'Select Medium Gray in Wplace' }).click();
  await page.locator('#bm-color-search').focus();
  await page.keyboard.down('x');
  await page.locator('#color-5').click();
  await page.keyboard.up('x');
  await page.keyboard.down('x');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.locator('#color-1').click();
  await page.keyboard.up('x');
  assert.deepEqual(await page.evaluate(() => window.selections), [
    'color-1',
    'color-32',
    'color-5',
    'color-1',
  ]);
  await page.locator('#bm-color-search').fill('');
  assert.deepEqual(await checked(), ['Enhance White']);
});

test('X-click keeps the active paint color even when the host selects before click', async (t) => {
  const html = `<div class="game-paint-panel" style="position:fixed;right:12px;bottom:12px">
    <button class="game-color-swatch" aria-pressed="true" style="background:black">Black</button>
    <button class="game-color-swatch" aria-pressed="false" style="background:white"><span>White</span></button>
    <button id="expand">Expand palette</button>
  </div>`;
  const page = await extension(t, { html });
  await upload(page, await png(page, 2, 1, 'black', [[1, 0, 'white']]), [1, 2, 0, 0]);
  await page.evaluate(() => {
    const panel = document.querySelector('.game-paint-panel');
    window.inputs = [];
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      panel.addEventListener(type, (event) => {
        window.inputs.push(type);
        const swatch = event.target.closest('.game-color-swatch');
        if (!swatch) return;
        for (const button of panel.querySelectorAll('.game-color-swatch')) {
          button.setAttribute('aria-pressed', String(button === swatch));
        }
      });
    }
  });
  const active = page.locator('.game-color-swatch[aria-pressed="true"]');
  const white = page.locator('.game-color-swatch span');
  await openUsedColors(page);
  const highlight = page.getByRole('checkbox', { name: 'Enhance White' });
  await page.keyboard.down('x');
  await white.click();
  assert.ok(await highlight.isChecked());
  assert.equal(await active.innerText(), 'Black');
  assert.deepEqual(await page.evaluate(() => window.inputs), []);

  const ordinary = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'];
  await page.locator('#expand').click();
  assert.deepEqual(await page.evaluate(() => window.inputs.splice(0)), ordinary);
  await page.keyboard.up('x');
  await white.click();
  assert.deepEqual(await page.evaluate(() => window.inputs), ordinary);
  assert.equal(await active.innerText(), 'White');
  assert.ok(await highlight.isChecked());
});

test('palette positioning and optional remaining counts follow a recreated paint panel', async (t) => {
  const page = await extension(t, { html: palette });
  await mockTiles(
    page,
    await png(page, 1000, 1000, null, [
      [0, 0, 'black'],
      [2, 0, 'white'],
    ])
  );
  await upload(page, await png(page, 3, 1, 'black', [[2, 0, 'white']]), [1, 2, 0, 0]);
  const panel = page.locator('#paint-panel');
  const move = page.locator('#bm-button-move');
  assert.ok((await panel.boundingBox()).y > 500);
  await move.click();
  assert.equal((await panel.boundingBox()).y, 0);
  assert.match(await move.innerText(), /↓/);
  const badge = page.locator('#color-1 .bm-left-badge');
  assert.equal(await badge.count(), 0);
  const toggleBadges = async () => {
    await page.locator('#bm-button-settings-direct').click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await page.locator('#bm-show-left-on-color').click();
    await settings.getByText('Apply Settings').click();
    await settings.waitFor({ state: 'hidden' });
  };
  await toggleBadges();
  assert.equal(await badge.innerText(), '2');
  const styles = await page.locator('#mm-native-styles').textContent();
  assert.doesNotMatch(styles, /@property|@layer properties/);
  assert.equal(await badge.evaluate((el) => getComputedStyle(el).position), 'absolute');
  assert.equal(await badge.evaluate((el) => getComputedStyle(el).pointerEvents), 'none');
  assert.equal(await page.locator('#color-0 .bm-left-badge').count(), 0);
  assert.equal(await page.locator('#color-5 .bm-left-badge').innerText(), '1');
  await tile(page, 1, 2);
  assert.equal(await badge.innerText(), '1');
  assert.equal(await page.locator('#color-5 .bm-left-badge').count(), 0);
  await panel.evaluate((el, html) => {
    el.outerHTML = html;
  }, palette);
  await move.waitFor();
  assert.equal(await move.count(), 1);
  assert.equal(await badge.count(), 1);
  assert.equal((await panel.boundingBox()).y, 0);
  await move.click();
  assert.ok((await panel.boundingBox()).y > 500);
  await page.reload();
  await badge.waitFor();
  assert.equal(await badge.innerText(), '2');
  await toggleBadges();
  assert.equal(await page.locator('.bm-left-badge').count(), 0);
});

test('a floating Wplace paint panel works without bottom helper classes or indexed IDs', async (t) => {
  const html = `<style>.game-floating-panel {position:absolute; right:5px; bottom:10px} .game-color-swatch{width:40px;height:40px}</style>
    <button class="game-color-swatch" style="background:black" id="unrelated"></button>
    <div class="game-floating-panel game-paint-panel">
      <div class="game-panel-surface">
        <div class="paint-panel"><div class="paint-palette-scroll"><div class="paint-palette">
          <button class="game-color-swatch" style="background:#aaa" aria-label="Gray"></button>
          <button class="game-color-swatch" style="background:#000" aria-label="Ink"></button>
          <button class="game-color-swatch" style="background:transparent" aria-label="Unknown"></button>
        </div></div></div>
      </div>
    </div>`;
  const page = await extension(t, { html });
  await page.evaluate(() => chrome.storage.sync.set({ mmShowLeftOnColor: true }));
  await page.reload();
  await upload(page, await png(page, 3, 1, 'black', [[0, 0, '#aaa']]), [1, 2, 0, 0]);
  const panel = page.locator('.game-paint-panel');
  const move = panel.locator('#bm-button-move');
  const black = panel.getByLabel('Ink');
  const gray = panel.getByLabel('Gray');
  await black.locator('.bm-left-badge').filter({ hasText: '2' }).waitFor();
  assert.equal(await gray.locator('.bm-left-badge').innerText(), '1');
  assert.equal(await page.locator('.bm-left-badge').count(), 2);
  assert.equal(await black.evaluate((el) => getComputedStyle(el).position), 'relative');
  await page.evaluate(() => {
    window.selections = [];
    document
      .querySelector('.paint-palette')
      .addEventListener('click', (event) =>
        window.selections.push(event.target.getAttribute('aria-label'))
      );
  });
  await page.keyboard.down('x');
  await black.click();
  await page.keyboard.up('x');
  await openUsedColors(page);
  assert.ok(await page.getByRole('checkbox', { name: 'Enhance Black' }).isChecked());
  const pick = page.getByRole('button', { name: 'Select Medium Gray in Wplace' });
  await pick.click();
  await gray.evaluate((el) => el.setAttribute('aria-disabled', 'true'));
  await pick.click();
  assert.deepEqual(await page.evaluate(() => window.selections), ['Gray']);
  await gray.evaluate((el) => (el.style.background = 'white'));
  await gray.locator('.bm-left-badge').waitFor({ state: 'detached' });
  assert.equal(await black.locator('.bm-left-badge').innerText(), '2');
  await move.click();
  assert.equal((await panel.boundingBox()).y, 0);
  await move.click();
  assert.ok((await panel.boundingBox()).y > 500);
});
