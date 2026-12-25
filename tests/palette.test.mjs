// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, upload } from './extension.mjs';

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
  const menu = page.locator('#bm-color-list');
  const checked = () =>
    menu
      .locator('input:checked')
      .evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')));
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
