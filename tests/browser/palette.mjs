// SPDX-License-Identifier: MPL-2.0
import { paintPanel, panelStyles, seedCounts } from '../wplace-palettes.mjs';
import { openUsedColors } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, upload, tile, mockTiles } from '../extension.mjs';

test('the template picker selects a Wplace swatch once and never paints through the gesture', async (t) => {
  const page = await extension(t, {
    html: panelStyles + '<div id="native">' + paintPanel('pixel') + '</div>',
  });
  const host = page.locator('#native');
  const picker = host.getByRole('button', { name: 'Pick a template color' });
  assert.equal(await picker.count(), 0);
  await upload(page, await png(page, 2, 1, 'white', [[1, 0, 'black']]), [1024, 1024, 0, 0]);
  await page.evaluate(() => {
    const canvas = document.querySelector('#map canvas');
    window.selections = [];
    window.mapPresses = [];
    window.mmmap = {
      getCanvas: () => canvas,
      unproject: ([x]) => ({ lng: (((x - 550) / 24) * 360) / 2048000, lat: -0.00009 }),
    };
    for (const name of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      canvas.addEventListener(name, () => window.mapPresses.push(name));
    }
    for (const name of ['pointermove', 'mousemove']) {
      canvas.addEventListener(name, (event) => {
        if (event.buttons) window.mapPresses.push(name);
      });
    }
    document.querySelector('#native').addEventListener('click', (event) => {
      const swatch = event.target.closest('.grid button, .picker');
      if (swatch) window.selections.push(swatch.getAttribute('aria-label'));
    });
  });
  const select = async () => {
    await picker.click();
    await page.locator('#mm-picker-hint').waitFor();
    assert.equal(await picker.getAttribute('aria-pressed'), 'true');
    assert.equal(
      await page.locator('#map canvas').evaluate((el) => getComputedStyle(el).cursor),
      'crosshair'
    );
  };
  const chosen = () => page.evaluate(() => window.selections);
  await select();
  await page.mouse.move(562, 300);
  await page.mouse.down();
  await page.mouse.move(566, 300);
  await page.mouse.up();
  await page.locator('#mm-picker-hint').waitFor({ state: 'hidden' });
  assert.deepEqual(await chosen(), ['White']);
  assert.deepEqual(await page.evaluate(() => window.mapPresses), []);
  await select();
  await picker.evaluate((el) => el.remove());
  await host.locator('#mm-template-picker[aria-pressed="false"]').waitFor();
  assert.equal(await host.locator('#bm-button-move').count(), 1);
  assert.equal(await page.locator('#mm-picker-hint').count(), 0);
  await select();
  await page.mouse.click(620, 300);
  await page.getByText(/No visible template color/).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await picker.getAttribute('aria-pressed'), 'false');
  await select();
  await host.getByRole('button', { name: 'Color Picker' }).click();
  assert.equal(await picker.getAttribute('aria-pressed'), 'false');
  await select();
  await host.evaluate((el, html) => {
    el.innerHTML = html;
  }, paintPanel('legacy'));
  await host.locator('.fixture-legacy #mm-template-picker').waitFor();
  assert.equal(await picker.getAttribute('aria-pressed'), 'false');
  await select();
  await host.locator('#color-1').evaluate((el) => (el.dataset.locked = 'true'));
  await page.mouse.click(586, 300);
  await page.getByText(/color is unavailable/).waitFor();
  assert.deepEqual(await chosen(), ['White', 'Color Picker']);
  await host.locator('#color-1').evaluate((el) => delete el.dataset.locked);
  await page.mouse.click(586, 300);
  await page.locator('#mm-picker-hint').waitFor({ state: 'hidden' });
  assert.deepEqual(await chosen(), ['White', 'Color Picker', 'Black']);
  assert.deepEqual(await page.evaluate(() => window.mapPresses), []);
  await select();
  await picker.click();
  await page.mouse.click(566, 300);
  assert.deepEqual(await page.evaluate(() => window.mapPresses), [
    'pointerdown',
    'mousedown',
    'pointerup',
    'mouseup',
    'click',
  ]);
});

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
  await page.locator('#color-1 > span:not(.bm-left-badge)').click();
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
  const white = page.locator('.game-color-swatch > span:not(.bm-left-badge)');
  await openUsedColors(page);
  const highlight = page.getByRole('checkbox', { name: 'Enhance White' });
  await page.keyboard.down('x');
  await white.click();
  assert.ok(await highlight.isChecked());
  assert.equal(await active.getAttribute('aria-pressed'), 'true');
  assert.equal(await active.evaluate((el) => el.firstChild.textContent), 'Black');
  assert.deepEqual(await page.evaluate(() => window.inputs), []);

  const ordinary = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'];
  await page.locator('#expand').click();
  assert.deepEqual(await page.evaluate(() => window.inputs.splice(0)), ordinary);
  await page.keyboard.up('x');
  await white.click();
  assert.deepEqual(await page.evaluate(() => window.inputs), ordinary);
  assert.equal(await active.locator(':scope > span:not(.bm-left-badge)').innerText(), 'White');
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
  await badge.waitFor();
  assert.equal(await badge.innerText(), '2');
  const toggleBadges = async () => {
    await page.locator('#bm-button-settings-direct').click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await page.locator('#bm-show-left-on-color').click();
    await settings.getByText('Apply Settings').click();
    await settings.waitFor({ state: 'hidden' });
  };
  await toggleBadges();
  await badge.waitFor({ state: 'detached' });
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
  await page.reload();
  await move.waitFor();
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

test('Pixel and Legacy palettes keep 32/64 swatches readable through expansion, moves and redraws', async (t) => {
  const page = await extension(t, {
    width: 1180,
    height: 785,
    html: panelStyles + '<div id="native">' + paintPanel('pixel', false) + '</div>',
  });
  await seedCounts(page);
  const host = page.locator('#native');
  const move = host.locator('#bm-button-move');
  const detail = page.locator('#mm-palette-detail');
  const black = host.getByRole('button', { name: 'Black', exact: true });
  const checkPalette = async (count) => {
    await page.waitForFunction(
      (count) => document.querySelectorAll('#native .bm-left-badge').length === count,
      count
    );
    assert.equal(await move.count(), 1);
    assert.equal(
      await host
        .locator('.picker .bm-left-badge, [aria-label="Transparent"] .bm-left-badge')
        .count(),
      0
    );
    assert.equal(await black.locator('.bm-left-badge').innerText(), '1.2M');
    assert.equal(
      await host
        .getByRole('button', { name: 'Gray', exact: true })
        .locator('.bm-left-badge')
        .innerText(),
      '3814'
    );
    const invalid = await host.locator('.bm-left-badge > span').evaluateAll((spans) =>
      spans
        .filter((span) => {
          const button = span.closest('button');
          const box = button.getBoundingClientRect();
          const label = span.getBoundingClientRect();
          return (
            label.width === 0 ||
            label.left < box.left ||
            label.right > box.right ||
            label.top < box.top ||
            label.bottom > box.bottom ||
            document.elementFromPoint(label.x + label.width / 2, label.y + label.height / 2) !==
              button
          );
        })
        .map((span) => span.textContent)
    );
    assert.deepEqual(invalid, []);
  };
  await checkPalette(31);
  await black.hover();
  await detail.waitFor();
  assert.equal((await detail.innerText()).replace(/\D/g, ''), '1178222');
  assert.ok(
    await detail.evaluate((el) => {
      const panel = el.getRootNode().querySelector('#bm-overlay');
      return panel && Number(getComputedStyle(el).zIndex) < Number(getComputedStyle(panel).zIndex);
    }),
    'the full count stays below the workspace when they overlap'
  );
  await move.hover();
  await detail.waitFor({ state: 'detached' });
  await black.focus();
  await detail.waitFor();
  await move.click();
  await page.getByRole('button', { name: 'Move palette down' }).waitFor();
  await detail.waitFor({ state: 'detached' });
  await host.evaluate((node, html) => (node.innerHTML = html), paintPanel('pixel'));
  await checkPalette(63);
  assert.equal((await host.locator('section').boundingBox()).y, 0);
  await black.evaluate((button) => button.replaceChildren());
  await move.evaluate((el) => el.remove());
  await black.locator('.bm-left-badge').waitFor();
  await move.waitFor();
  await checkPalette(63);
  await move.click();
  await host.evaluate((node, html) => {
    node.firstElementChild.hidden = true;
    node.insertAdjacentHTML('beforeend', html);
  }, paintPanel('legacy'));
  await host.locator('.fixture-legacy #bm-button-move').waitFor();
  await checkPalette(63);
  // A collapsed toolbar can stay mounted when the theme changes.
  await host.evaluate((node) => {
    const pixel = node.querySelector('.fixture-pixel');
    pixel.querySelector('.grid').hidden = true;
    pixel.hidden = false;
    node.querySelector('.fixture-legacy').hidden = true;
  });
  await move.waitFor({ state: 'detached' });
  await host.locator('.fixture-legacy').evaluate((el) => (el.hidden = false));
  await host.locator('.fixture-legacy #bm-button-move').waitFor();
  await checkPalette(63);
  await page.setViewportSize({ width: 390, height: 780 });
  await checkPalette(63);
  await host.evaluate((node, html) => (node.innerHTML = html), paintPanel('legacy', false));
  await checkPalette(31);
  await host.evaluate((node) => node.replaceChildren());
  await move.waitFor({ state: 'detached' });
  assert.equal(await page.locator('.bm-left-badge, #mm-palette-detail').count(), 0);
});

test('nested swatches and named toggles stay in sync without hijacking unrelated controls', async (t) => {
  const page = await extension(t, {
    html: `
    <button id="color-5" style="position:fixed;right:0;top:0">Unrelated</button>
    <div class="game-paint-panel" style="position:fixed;right:0;bottom:0">
      <header><h2>Paint pixel</h2></header>
      <button aria-pressed="false" aria-label="Black" style="background:transparent;width:36px;height:36px"></button>
      <button class="game-color-swatch" aria-label="color" style="background:transparent">
        <i style="display:block;width:36px;height:36px;background:white"></i>
      </button>
      <button class="game-color-swatch" aria-label="Transparent" style="background:black"></button>
    </div>`,
  });
  await upload(page, await png(page, 3, 1, 'black', [[0, 0, 'white']]), [1, 2, 0, 0]);
  const first = page.locator('[aria-pressed] .bm-left-badge');
  const second = page.locator('button[aria-label="color"] .bm-left-badge');
  await first.filter({ hasText: '2' }).waitFor();
  assert.equal(await second.innerText(), '1');
  await page.locator('.game-color-swatch i').evaluate((el) => (el.style.background = 'black'));
  await second.filter({ hasText: '2' }).waitFor();
  await page
    .getByLabel('Black', { exact: true })
    .evaluate((el) => el.setAttribute('aria-label', 'White'));
  await first.filter({ hasText: '1' }).waitFor();
  assert.equal(await page.locator('.bm-left-badge').count(), 2);
  await page.keyboard.down('x');
  await page.locator('.game-color-swatch i').click();
  await page.keyboard.up('x');
  await openUsedColors(page);
  assert.ok(await page.getByRole('checkbox', { name: 'Enhance Black' }).isChecked());
});
