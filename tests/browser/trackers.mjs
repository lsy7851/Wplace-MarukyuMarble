// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { extension, png, mockTiles, upload, tile } from '../extension.mjs';

test('top and mini trackers follow the same progress and independent visibility options', async (t) => {
  const page = await extension(t, { width: 320, height: 520 });
  const top = page.locator('#bm-top-progress-bar');
  const mini = page.locator('#bm-mini-tracker');
  const ring = page.locator('#bm-logo-progress circle[stroke-dasharray]');
  const minimize = page.getByRole('button', { name: 'Minimize Marukyu Marble' });
  const expand = page.getByRole('button', { name: 'Expand Marukyu Marble' });
  const logo = () =>
    page.locator('#bm-title-container svg').evaluate((svg) => ({
      markup: svg.outerHTML,
      width: svg.getBoundingClientRect().width,
      height: svg.getBoundingClientRect().height,
    }));
  async function settings(...ids) {
    await page.locator('#bm-button-settings-direct').click();
    const modal = page.getByRole('dialog', { name: 'Settings' });
    for (const id of ids) await modal.locator('#bm-' + id).click();
    await modal.getByText('Apply Settings').click();
    await modal.waitFor({ state: 'hidden' });
  }
  assert.equal(await top.count(), 0);
  const idleLogo = await logo();
  await minimize.click();
  assert.deepEqual(await logo(), idleLogo);
  assert.equal(await mini.count(), 0);
  assert.equal(await ring.count(), 0);
  assert.equal(await expand.getAttribute('title'), 'Expand Marukyu Marble');
  await expand.click();
  await settings('top-bar-enabled', 'collapse-min');
  assert.equal(await top.count(), 0);
  await mockTiles(page, await png(page, 1000, 1000, null, [[0, 0, 'black']]));
  await upload(page, await png(page, 3, 1, 'black'), [5, 6, 0, 0]);
  await tile(page, 5, 6);
  assert.equal(await top.getAttribute('aria-valuenow'), '33.33');
  assert.match(await top.innerText(), /1\s+\/\s+3\s+• 33.33%/);
  assert.match(await mini.innerText(), /1 \/ 3 pixels/);
  assert.equal(await ring.getAttribute('stroke-dasharray'), '33.33 100');
  assert.equal(await minimize.getAttribute('aria-description'), '33.33% · 2 left');
  const activeLogo = await logo();
  await page.waitForFunction(() => {
    const root = document.querySelector('marukyu-marble-ui').shadowRoot;
    const bar = root.querySelector('#bm-top-progress-bar').getBoundingClientRect();
    const panel = root.querySelector('#bm-overlay').getBoundingClientRect();
    return bar.bottom <= panel.top && panel.bottom <= innerHeight;
  });
  await minimize.click();
  assert.deepEqual(await logo(), activeLogo);
  assert.match(await mini.innerText(), /33.33%\s+2 left/);
  assert.equal(await mini.getByRole('progressbar').count(), 0);
  assert.equal(await ring.getAttribute('stroke-dasharray'), '33.33 100');
  assert.match(await expand.getAttribute('title'), /33\.33% · 2 left/);
  assert.ok((await page.locator('#bm-overlay').boundingBox()).width <= 72);
  await page.reload();
  await tile(page, 5, 6);
  assert.equal(await top.getAttribute('aria-valuenow'), '33.33');
  await settings('mini-tracker-enabled');
  assert.equal(await mini.count(), 0);
  assert.deepEqual(await logo(), idleLogo);
  assert.ok(await top.isVisible());
  await minimize.click();
  assert.equal(await ring.count(), 0);
  assert.ok(await top.isVisible());
  await expand.click();
  await settings('top-bar-enabled');
  assert.equal(await top.count(), 0);
});

test('the default minimized logo tracks changes from pending through zero to completion', async (t) => {
  const page = await extension(t);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let board;
  await mockTiles(page, () => board);
  await upload(page, await png(page, 4, 1, 'black'), [5, 6, 0, 0]);
  await page.getByRole('button', { name: 'Collapse panel' }).click();
  const expand = page.getByRole('button', { name: 'Expand Marukyu Marble', exact: true });
  const ring = expand.locator('#bm-logo-progress circle[stroke-dasharray]');
  assert.equal(await page.locator('#bm-mini-tracker').count(), 0);
  assert.equal(await expand.getAttribute('aria-description'), 'Waiting for map tiles');
  for (const painted of [0, 1, 4]) {
    const pixels = Array.from({ length: painted }, (_, x) => [x, 0, 'black']);
    board = await png(page, 1000, 1000, null, pixels);
    await tile(page, 5, 6);
    // Sample the actual stroke clockwise from the upper-right quadrant of the logo.
    const quadrants = await ring.evaluate((circle) => {
      const toCircle = circle.getCTM().inverse().multiply(circle.ownerSVGElement.getCTM());
      const offset = circle.r.baseVal.value / Math.SQRT2;
      return [
        [1, -1],
        [1, 1],
        [-1, 1],
        [-1, -1],
      ].map(([x, y]) =>
        circle.isPointInStroke(
          new DOMPoint(18 + x * offset, 18 + y * offset).matrixTransform(toCircle)
        )
      );
    });
    assert.deepEqual(
      quadrants,
      [0, 1, 2, 3].map((i) => i < painted)
    );
    assert.equal(
      await expand.getAttribute('aria-description'),
      `${painted * 25}% · ${4 - painted} left`
    );
  }
  await expand.press('Enter');
  await page.locator('#bm-mini-tracker').getByText('Complete', { exact: true }).waitFor();
  const minimize = page.getByRole('button', { name: 'Minimize Marukyu Marble' });
  assert.equal(await minimize.getAttribute('aria-description'), '100% · 0 left');
  assert.equal(
    await minimize.locator('circle[stroke-dasharray]').getAttribute('stroke-dasharray'),
    '100 100'
  );
});
