// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, mockTiles, tile, upload } from '../extension.mjs';
import { tab } from '../workspace.mjs';
import { installCanvasMap } from '../canvas-map.mjs';

async function mapped(t) {
  const page = await extension(t);
  await page.evaluate(installCanvasMap);
  await page.evaluate(() => {
    const k = (2048000 / 360) * 24;
    Object.assign(window.mmmap, {
      getCanvas: () => document.querySelector('#map canvas'),
      getCenter: () => ({ lat: 0, lng: 0 }),
      project: ({ lat, lng }) => ({ x: 520 + lng * k, y: 300 - lat * k }),
      unproject: ([x, y]) => ({ lat: (300 - y) / k, lng: (x - 520) / k }),
      flights: [],
      flyTo(options) {
        this.flights.push(options);
      },
    });
  });
  return page;
}
const pos = [1024, 1024, 0, 0];
const read = (page) => tile(page, 1024, 1024);
const count = (page, value) => page.locator('#mm-review-count').getByText(value).waitFor();

// Pointer-transparent decorations can obscure the panel without affecting
// hit testing. Compare the logo and title, excluding corners and hover buttons.
async function headerPixels(page) {
  const { x, y, width, height } = await page.locator('#bm-contain-header').boundingBox();
  return page.screenshot({
    clip: { x: x + 12, y: y + 4, width: Math.min(width - 24, 200), height: height - 8 },
    animations: 'disabled',
  });
}

async function projectBehindHeader(page) {
  await page.evaluate(() => {
    const project = window.mmmap.project;
    window.mmmap.project = (point) => {
      const p = project(point);
      return { x: p.x - 420, y: p.y - 280 };
    };
    window.mmmap.fire('move');
  });
}

test('group outlines and shading stay behind the expanded and minimized workspace', async (t) => {
  const page = await mapped(t);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await upload(page, await png(page, 2, 1, 'black'), pos);
  await read(page);
  const panel = await tab(page, 'Correction');
  await count(page, '1 region · 2 pixels');
  await panel.getByText('Correction settings').click();
  const dim = panel.getByLabel('Dim surrounding artwork');
  const setDim = async (value) => {
    await dim.setChecked(value);
    await page.waitForFunction((on) => {
      const root = document.querySelector('marukyu-marble-ui').shadowRoot;
      const ctx = root.querySelector('#mm-review-outline').getContext('2d');
      const alpha = ctx.getImageData(751, 201, 1, 1).data[3];
      return on ? alpha > 100 : alpha === 0;
    }, value);
  };
  const header = async () => {
    await page.mouse.move(800, 400);
    return headerPixels(page);
  };
  await setDim(false);
  const collapse = () => page.getByRole('button', { name: 'Minimize Marukyu Marble' }).click();
  const expand = () => page.getByRole('button', { name: 'Expand Marukyu Marble' }).click();
  await collapse();
  const logo = await header();
  await expand();
  const plain = await header();
  const map = () => page.screenshot({ clip: { x: 750, y: 200, width: 12, height: 12 } });
  const unshaded = await map();
  await setDim(true);
  assert.ok(!(await map()).equals(unshaded), 'surrounding artwork still dims');
  assert.ok((await header()).equals(plain), 'shading must not darken the workspace');

  // Move the target behind the logo without moving the floating panel.
  await projectBehindHeader(page);
  await panel.getByRole('button', { name: 'Show region' }).click();
  assert.equal(await page.locator('#bm-pixel-locator').count(), 0);
  assert.ok((await header()).equals(plain), 'a group underneath the title stays hidden');
  await collapse();
  assert.ok((await header()).equals(logo), 'the minimized logo stays clear too');
  await expand();
  await page.locator('#bm-button-settings-direct').click();
  await page
    .getByRole('dialog', { name: 'Settings' })
    .getByText('Close', { exact: true })
    .click();
});

test('the placement preview passes under the workspace and its drag controls stay accessible', async (t) => {
  const page = await mapped(t);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await upload(page, await png(page, 18, 3, 'black'), pos);
  await projectBehindHeader(page);
  const templates = await tab(page, 'Templates');
  await templates.getByRole('button', { name: 'Options for fixture' }).click();
  await page
    .getByRole('dialog', { name: 'Options for fixture' })
    .getByText('Position', { exact: true })
    .click();
  const position = page.getByRole('dialog', { name: 'Position fixture' });
  await position.waitFor();
  const before = await headerPixels(page);
  const exposed = () => page.screenshot({ clip: { x: 470, y: 35, width: 10, height: 10 } });
  const outside = await exposed();
  await position.getByRole('button', { name: 'Drag on map' }).click();
  assert.ok(!(await exposed()).equals(outside), 'the preview remains visible over the map');
  assert.ok((await headerPixels(page)).equals(before), 'the preview must not cover the title');
  await position.getByRole('button', { name: 'Finish dragging' }).click();
  await position.getByRole('button', { name: 'Cancel' }).click();
  await position.waitFor({ state: 'hidden' });
});

test('corrections split after repainting, screen navigation reuses the view and history is local', async (t) => {
  const page = await mapped(t);
  let seen = 0;
  let board = await png(page, 1000, 1000, 'white');
  await mockTiles(page, () => {
    seen++;
    return board;
  });
  await upload(page, await png(page, 5, 1, 'black'), pos);
  await read(page);
  await tab(page, 'Correction');
  await count(page, '1 region · 5 pixels');
  await page.locator('#mm-review-outline').waitFor();
  assert.equal(await page.locator('#bm-pane-Work #mm-review').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Manage colors' }).count(), 0);
  await page.locator('#mm-review-screen').click();
  await page.locator('#mm-review-screen').getByText('Screen 1/1 · 5 pixels').waitFor();
  assert.equal(await page.evaluate(() => window.mmmap.flights.length), 0);
  await page.getByRole('button', { name: 'Minimize Marukyu Marble' }).click();
  assert.ok(await page.locator('#mm-review-outline').isVisible());
  await page.getByRole('button', { name: 'Expand Marukyu Marble' }).click();
  await page.getByRole('tab', { name: 'Correction', selected: true }).waitFor();
  await page.locator('#mm-review-screen').getByText('Screen 1/1 · 5 pixels').waitFor();
  await page.locator('#mm-review-history summary').click();
  await page.locator('#mm-review-save').click();
  const comparison = page.locator('#mm-review-history output');
  await comparison.getByText('5 compared · 0 changed').waitFor();
  board = await png(page, 1000, 1000, 'white', [[2, 0, 'black']]);
  await read(page);
  await count(page, '2 regions · 4 pixels');
  await comparison.getByText('5 compared · 1 changed · 1 fixed · 0 lost').waitFor();
  await page.locator('#mm-next-group').click();
  await page.locator('#mm-review').getByText('2 / 2', { exact: true }).waitFor();
  const work = await tab(page, 'Work');
  assert.equal(await work.locator('#mm-pixel-inspection, #mm-check-draft').count(), 0);
  await work.getByRole('button', { name: 'Manage colors' }).waitFor();
  await page.locator('#mm-review-outline').waitFor({ state: 'detached' });
  assert.equal(await page.locator('#mm-review-toggle').count(), 0);
  const correction = await tab(page, 'Correction');
  await correction.getByText('2 / 2', { exact: true }).waitFor();
  await correction.getByText('Correction settings').click();
  await page.locator('#mm-practice').click();
  await page.locator('#mm-practice-grid').waitFor();
  await page.getByLabel('Input device').selectOption('touch');
  await page.getByLabel('Cell size').selectOption('40');
  await page.getByRole('button', { name: 'Use 40 px' }).click();
  await page.locator('#mm-practice').getByText('40 px').waitFor();
  assert.equal(seen, 2);
});

test('returning to Correction resumes the second page unless the board has changed', async (t) => {
  const page = await mapped(t);
  const gaps = Array.from({ length: 81 }, (_, i) => [i * 2 + 1, 0, 'black']);
  let board = await png(page, 1000, 1000, 'white', gaps);
  await mockTiles(page, () => board);
  await upload(page, await png(page, 163, 1, 'black'), pos);
  await read(page);
  const correction = await tab(page, 'Correction');
  const position = (text) => correction.getByText(text, { exact: true }).waitFor();
  await position('1 / 82');
  const browse = correction.getByRole('button', { name: 'Region list' });
  const dialog = page.getByRole('dialog', { name: 'Wrong-color regions' });
  await browse.click();
  assert.equal(await dialog.getByRole('button', { name: /Black/ }).count(), 80);
  assert.match(
    await dialog.getByRole('button', { name: /Black/ }).first().innerText(),
    /1 pixel\b/
  );
  await dialog.getByRole('button', { name: 'Next page' }).click();
  await dialog.getByText('81–82 / 82').waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await position('1 / 82');
  await browse.click();
  await dialog.getByRole('button', { name: 'Next page' }).click();
  await dialog.getByText('#82', { exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await position('82 / 82');
  await correction.getByRole('button', { name: 'Next region' }).click();
  await position('1 / 82');
  await correction.getByRole('button', { name: 'Previous region' }).click();
  await position('80 / 82');
  await correction.getByRole('button', { name: 'Next region' }).click();
  await position('81 / 82');
  await tab(page, 'Work');
  await tab(page, 'Correction');
  await position('81 / 82');
  await tab(page, 'Work');
  board = await png(page, 1000, 1000, 'black', [[162, 0, 'white']]);
  await read(page);
  await tab(page, 'Correction');
  await position('1 / 1');
  await count(page, '1 region · 1 pixel');
});

test('changing the active templates clears the previous group and unavailable history filter', async (t) => {
  const page = await mapped(t);
  await mockTiles(page, await png(page, 1000, 1000, 'white', [[2, 0, 'black']]));
  await upload(page, await png(page, 5, 1, 'black'), pos, 'West.png');
  await upload(page, await png(page, 1, 1, 'black'), [1024, 1024, 10, 0], 'East.png');
  await read(page);
  const correction = await tab(page, 'Correction');
  await count(page, '3 regions · 5 pixels');
  await correction.locator('#mm-next-group').click();
  await correction.getByText('2 / 3', { exact: true }).waitFor();
  const templates = await tab(page, 'Templates');
  await page.locator('#mm-review-outline').waitFor({ state: 'detached' });
  await templates.getByRole('checkbox', { name: 'East' }).uncheck();
  await templates.getByText('1 of 2 active').waitFor();
  await tab(page, 'Correction');
  await correction.getByText('1 / 2', { exact: true }).waitFor();
  await correction.locator('#mm-review-history summary').click();
  await correction.locator('#mm-review-save').click();
  const lost = correction.getByRole('button', { name: /^Lost/ });
  await lost.click();
  await count(page, '0 regions · 0 pixels');
  await tab(page, 'Places');
  await tab(page, 'Correction');
  await count(page, '2 regions · 4 pixels');
  assert.equal(await lost.count(), 0);
  assert.equal(await correction.locator('#mm-review-wrong').getAttribute('aria-pressed'), 'true');
});

test('equal targets count once, conflicts wait for a reference and never enter the wrong group', async (t) => {
  const page = await mapped(t);
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await upload(page, await png(page, 3, 1, 'black'), pos, 'A.png');
  await upload(page, await png(page, 2, 1, 'black', [[1, 0, 'white']]), pos, 'B.png');
  await read(page);
  await tab(page, 'Correction');
  await page.getByText('1 conflicts').waitFor();
  assert.equal(await page.locator('#mm-reference').count(), 1);
  await count(page, '2 regions · 2 pixels');
  await page.locator('#bm-mini-tracker').getByText('0 / 2 pixels').waitFor();
  await page.locator('#mm-reference').selectOption({ label: 'A' });
  await count(page, '1 region · 3 pixels');
  await page.locator('#mm-reference').selectOption({ label: 'B' });
  await count(page, '2 regions · 2 pixels');
  await page.locator('#bm-mini-tracker').getByText('1 / 3 pixels').waitFor();
  const work = await tab(page, 'Work');
  await work.locator('#mm-reference').waitFor();
  assert.equal(await work.locator('#mm-reference option:checked').innerText(), 'B');
});

test('a reference drawn on observed pixels starts hidden and issues no map requests', async (t) => {
  const page = await mapped(t);
  const board = await png(page, 1000, 1000, 'white');
  let requests = 0;
  await mockTiles(page, () => {
    requests++;
    return board;
  });
  await read(page);
  const panel = await tab(page, 'Templates');
  await page.locator('#mm-reference-open').click();
  await page.locator('#mm-reference-draw').click();
  await page.locator('#mm-reference-select').waitFor();
  const header = await headerPixels(page);
  await page.mouse.move(523, 303);
  await page.mouse.down();
  await page.mouse.move(110, 20, { steps: 3 });
  assert.ok(
    (await headerPixels(page)).equals(header),
    'the selection rectangle stays behind the panel'
  );
  await page.mouse.move(588, 345, { steps: 3 });
  await page.mouse.up();
  await page.locator('#mm-reference-save').click();
  await panel.getByText('Reference image', { exact: true }).waitFor();
  await panel.getByText('0 of 1 active').waitFor();
  assert.equal(requests, 1);
});

test('inspect the original tile and check an opaque preview without writing to it', async (t) => {
  const page = await mapped(t);
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await upload(page, await png(page, 2, 1, 'black'), pos);
  await read(page);
  await tab(page, 'Correction');
  await count(page, '1 region · 2 pixels');
  await page.route('**/pixel/**', (route) =>
    route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {} })
  );
  await page.evaluate(async () => {
    const map = window.mmmap;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1000;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 3, 1);
    ctx.fillStyle = 'black';
    ctx.fillRect(1, 0, 1, 1);
    const dx = 360 / 2048,
      dy = (-Math.atan(Math.sinh((2 * Math.PI) / 2048)) * 180) / Math.PI;
    map.addSource('fixture-draft', {
      type: 'canvas',
      getCanvas: () => canvas,
      coordinates: [
        [0, 0],
        [dx, 0],
        [dx, dy],
        [0, dy],
      ],
    });
    map.addLayer(
      { id: 'paint-preview-0.5-1024,1024', source: 'fixture-draft', type: 'raster' },
      'pixel-hover'
    );
    await fetch('https://backend.wplace.live/s0/pixel/1024/1024?x=0&y=0').then((r) => r.json());
  });
  const panel = page.locator('#mm-pixel-inspection');
  await panel.locator('summary').click();
  await panel
    .getByText(/White · 255,255,255/)
    .first()
    .waitFor();
  await panel
    .getByText(/Black · 0,0,0/)
    .first()
    .waitFor();
  await panel.locator('summary').click();
  const check = page.locator('#mm-draft-check');
  await check.locator('summary').click();
  await page.locator('#mm-check-draft').click();
  await check.getByText('Checked 3 pixels').waitFor();
  await check.getByText('Wrong color · 1', { exact: true }).waitFor();
  await check.getByText('Outside the selection · 1', { exact: true }).waitFor();
  assert.deepEqual(
    await page.evaluate(() => [
      ...window.mmmap
        .getSource('fixture-draft')
        .getCanvas()
        .getContext('2d')
        .getImageData(0, 0, 1, 1).data,
    ]),
    [255, 255, 255, 255]
  );
});

test('correction still works when a host denies new blob workers', async (t) => {
  const page = await mapped(t);
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await upload(page, await png(page, 2, 1, 'black'), pos);
  await read(page);
  await tab(page, 'Work');
  await page.evaluate(() => {
    const meta = document.createElement('meta');
    meta.httpEquiv = 'Content-Security-Policy';
    meta.content = "worker-src 'none'";
    document.head.appendChild(meta);
  });
  await tab(page, 'Correction');
  await count(page, '1 region · 2 pixels');
});
