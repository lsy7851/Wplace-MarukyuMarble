// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, mockTiles, tile, upload, downloadFile } from '../extension.mjs';
import { tab, openManager, openUsedColors } from '../workspace.mjs';

async function openArea(page, name = 'fixture') {
  const panel = await tab(page, 'Templates');
  await panel.getByRole('button', { name: 'Work area for ' + name }).click();
  return page.getByRole('dialog', { name: 'Work area', exact: true });
}

async function setArea(dialog, values) {
  for (const [i, name] of ['Left', 'Top', 'Width', 'Height'].entries()) {
    await dialog.getByRole('spinbutton', { name }).fill(String(values[i]));
  }
  await dialog.getByText('Use area', { exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
}

test('areas clip original dots and palette totals across four tiles, survive reload and keep the full backup', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, 'black'));
  await upload(page, await png(page, 4, 4, 'black', [[0, 0, 'white']]), [1023, 1023, 998, 998]);
  await setArea(await openArea(page), [1, 1, 2, 2]);
  await page.reload();
  await openUsedColors(page);
  const progress = page.locator('#bm-mini-tracker');
  await progress.getByText('Work area · 2 × 2 px').waitFor();
  assert.equal(await page.locator('#bm-color-list').getByText('White', { exact: true }).count(), 0);
  for (const tx of [1023, 1024]) {
    for (const ty of [1023, 1024]) await tile(page, tx, ty);
  }
  assert.match(await progress.innerText(), /4\s*\/\s*4 pixels painted/);
  const manager = await openManager(page);
  const file = await downloadFile(page, manager.getByTitle('Export this template as JSON'));
  const [backup] = Object.values(JSON.parse(file.buffer).templates);
  assert.deepEqual(backup.workArea, { x: 1, y: 1, width: 2, height: 2, enabled: true });
  assert.deepEqual(
    [backup.imageWidth, backup.imageHeight, Object.keys(backup.tiles).length],
    [4, 4, 4]
  );
  await page.keyboard.press('Escape');
  await manager.waitFor({ state: 'hidden' });
  const area = await openArea(page);
  await area.getByText('Show full template').click();
  await area.waitFor({ state: 'hidden' });
  await openUsedColors(page);
  await page.locator('#bm-color-list').getByText('White', { exact: true }).waitFor();
  assert.match(await progress.innerText(), /\/\s*16 pixels painted/);
  const saved = await openArea(page);
  assert.equal(await saved.getByRole('spinbutton', { name: 'Width' }).inputValue(), '2');
  await saved.getByText('Use area', { exact: true }).click();
  await saved.waitFor({ state: 'hidden' });
  await (await openArea(page)).getByText('Forget area').click();
  await saved.waitFor({ state: 'hidden' });
  assert.equal(
    await (await openArea(page)).getByRole('spinbutton', { name: 'Width' }).inputValue(),
    '4'
  );
});

test('choosing a work area never hides another template or paints a hidden section of the original', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await upload(page, await png(page, 4, 1, 'black'), [30, 40, 9, 7]);
  await upload(page, await png(page, 1, 1, 'white'), [30, 40, 13, 7], 'other.png');
  const dialog = await openArea(page);
  await dialog.getByRole('spinbutton', { name: 'Left' }).fill('-1');
  assert.ok(await dialog.getByText('Use area').isDisabled());
  await dialog.getByText('Cancel').click();
  await dialog.waitFor({ state: 'hidden' });
  const sample = async () =>
    (
      await tile(page, 30, 40, [
        [28, 22],
        [31, 22],
        [34, 22],
        [37, 22],
        [40, 22],
      ])
    ).samples;
  const black = [0, 0, 0, 255],
    white = [255, 255, 255, 255],
    blank = [0, 0, 0, 0];
  assert.deepEqual(await sample(), [black, black, black, black, white]);
  await setArea(await openArea(page), [1, 0, 2, 1]);
  assert.deepEqual(await sample(), [blank, black, black, blank, white]);
  await setArea(await openArea(page), [2, 0, 2, 1]);
  assert.deepEqual(await sample(), [blank, blank, black, black, white]);
});

test('drag selection works backwards and empty selections cannot overwrite a saved area', async (t) => {
  const page = await extension(t);
  await upload(page, await png(page, 8, 8, null, [[1, 1, 'black']]), [12, 12, 0, 0]);
  const dialog = await openArea(page);
  const preview = dialog.locator('#bm-area-preview');
  // Wait for the centered dialog to finish measuring before using absolute coordinates.
  await preview.hover();
  const box = await preview.boundingBox();
  // The image now fits a zoomable viewport with a 12px gutter for handles.
  const cell = (Math.min(box.width, box.height) - 24) / 8;
  const point = (n) => [
    box.x + box.width / 2 + (n - 3.5) * cell,
    box.y + box.height / 2 + (n - 3.5) * cell,
  ];
  await page.mouse.move(...point(5));
  await page.mouse.down();
  await page.mouse.move(...point(1));
  await page.mouse.up();
  assert.deepEqual(
    await dialog
      .getByRole('spinbutton')
      .evaluateAll((fields) => fields.map((f) => f.valueAsNumber)),
    [1, 1, 5, 5]
  );
  await dialog.getByText('Use area').click();
  await dialog.waitFor({ state: 'hidden' });
  await openArea(page);
  await dialog.getByRole('spinbutton', { name: 'Left' }).fill('2');
  await dialog.getByText('Use area').click();
  await dialog
    .getByRole('alert')
    .getByText(/no paintable pixels/)
    .or(dialog.getByText(/no paintable pixels/))
    .first()
    .waitFor();
  await dialog.getByText('Cancel').click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(
    await (await openArea(page)).getByRole('spinbutton', { name: 'Left' }).inputValue(),
    '1'
  );
});

test('named regions subtract holes without editing the original or leaking assignments', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await upload(page, await png(page, 6, 4, 'black'), [20, 20, 0, 0]);
  const area = await openArea(page);
  await area.getByText('Name and assignee').click();
  await area.getByLabel('Area name').fill('All');
  await area.getByRole('button', { name: 'Add area' }).click();
  await area.getByLabel('Area name').fill('Window');
  await area.getByLabel('Assignee (optional)').fill('team');
  await area.getByLabel('Subtract').check();
  await area.getByText('Share areas').click();
  const { buffer } = await downloadFile(page, area.getByText('Export areas'));
  const share = JSON.parse(buffer);
  assert.equal(share.regions[1].assignee, 'team');
  assert.ok(!share.tiles && !share.coords);
  await area.getByText('Use area').click();
  await area.waitFor({ state: 'hidden' });
  assert.deepEqual(
    (
      await tile(page, 20, 20, [
        [1, 1],
        [4, 4],
        [13, 4],
      ])
    ).samples,
    [
      [0, 0, 0, 255],
      [0, 0, 0, 0],
      [0, 0, 0, 255],
    ]
  );
  const saved = await openArea(page);
  await saved.getByRole('button', { name: /Window/ }).click();
  assert.equal(await saved.getByLabel('Subtract').isChecked(), true);
});

async function editorPoint(area, w, h) {
  const preview = area.locator('#bm-area-preview');
  await preview.hover();
  const b = await preview.boundingBox();
  const k = Math.min((b.width - 24) / w, (b.height - 24) / h);
  return (x, y) => [b.x + b.width / 2 + (x - w / 2) * k, b.y + b.height / 2 + (y - h / 2) * k];
}
async function drag(page, from, to) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 3 });
  await page.mouse.up();
}
function values(dialog) {
  return dialog.getByRole('spinbutton').evaluateAll((inputs) => inputs.map((n) => n.valueAsNumber));
}

test('map framing respects the canvas offset, pans locally and hands the exact rectangle to the editor', async (t) => {
  const page = await extension(t);
  await upload(page, await png(page, 128, 80, 'black'), [1024, 1024, 0, 0]);
  await page.evaluate(() => {
    const canvas = document.querySelector('#map canvas');
    canvas.style.cssText = 'position:fixed;left:520px;top:100px;width:440px;height:320px';
    const k = 360 / 2048000;
    window.mmmap = {
      getCanvas: () => canvas,
      unproject: ([x, y]) => ({ lng: (x / 10 + 70) * k, lat: -(y / 10 + 6) * k }),
      flyTo() {
        throw Error('framing should never navigate');
      },
      getBearing: () => 0,
      getPitch: () => 0,
    };
  });
  const dialog = await openArea(page);
  await dialog.getByText('44 × 32 px').waitFor();
  await dialog.getByRole('button', { name: 'Blocks', exact: true }).click();
  await dialog.getByText('1,408 pixels selected').waitFor();
  await dialog.getByRole('button', { name: 'Undo', exact: true }).click();
  await dialog.getByText('44 × 32 px').waitFor();
  await dialog.getByRole('button', { name: '1:1' }).click();
  await dialog.getByText('32 × 32 px').waitFor();
  const surface = dialog.locator('canvas');
  await surface.press('ArrowLeft');
  await dialog.getByText('X 75 · Y 6').waitFor();
  const b = await surface.boundingBox();
  const center = [b.x + b.width / 2, b.y + b.height / 2];
  await drag(page, center, [center[0] - ((b.height - 48) * 3) / 32, center[1]]);
  await dialog.getByText('Refine edges').click();
  assert.deepEqual(await values(dialog), [78, 6, 32, 32]);
  await dialog.getByLabel('Edge to adjust').selectOption('e');
  await dialog.getByRole('button', { name: 'Increase edge coordinate by one' }).click();
  assert.deepEqual(await values(dialog), [78, 6, 33, 32]);
  await dialog.getByRole('button', { name: 'Undo', exact: true }).click();
  assert.deepEqual(await values(dialog), [78, 6, 32, 32]);
  await surface.press('Control+Shift+z');
  assert.deepEqual(await values(dialog), [78, 6, 33, 32]);
  await dialog.getByText('Use area').click();
  await dialog.waitFor({ state: 'hidden' });
  const saved = await openArea(page);
  assert.deepEqual(await values(saved), [78, 6, 33, 32]);
  await page.evaluate(() => (window.mmmap.getBearing = () => 30));
  await saved.getByText('Current view').click();
  await saved
    .getByRole('alert')
    .getByText(/straighten/)
    .or(saved.getByText(/straighten/))
    .first()
    .waitFor();
  assert.deepEqual(await values(saved), [78, 6, 33, 32]);
});

test('resize, move, pan and zoom share one canvas and preserve the original pixels beyond the thumbnail', async (t) => {
  const page = await extension(t);
  // A 1px white line would disappear when generating the 128px thumbnail.
  await upload(
    page,
    await png(
      page,
      512,
      256,
      'black',
      Array.from({ length: 256 }, (_, y) => [99, y, 'white'])
    ),
    [12, 20, 820, 830]
  );
  const dialog = await openArea(page);
  const point = await editorPoint(dialog, 512, 256);
  await drag(page, point(90.5, 80.5), point(109.5, 119.5));
  assert.deepEqual(await values(dialog), [90, 80, 20, 40]);
  await dialog.getByRole('button', { name: 'Zoom to selection' }).click();
  const surface = dialog.locator('canvas');
  const b = await surface.boundingBox();
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  const scale = (b.height - 56) / 40;
  await page.waitForFunction(
    () => {
      const canvas = document
        .querySelector('marukyu-marble-ui')
        .shadowRoot.querySelector('#bm-area-preview');
      const ctx = canvas.getContext('2d');
      const read = (offset) =>
        ctx.getImageData(
          Math.floor(canvas.width / 2) + offset,
          Math.floor(canvas.height / 2) + 2,
          1,
          1
        ).data[0];
      return read(-4) > 200 && read(4) < 30;
    },
    null,
    { timeout: 4000 }
  );
  await drag(page, [x, y], [x + scale * 4, y + scale * 2]);
  assert.deepEqual(await values(dialog), [94, 82, 20, 40]);
  await drag(page, [x + 14 * scale, y + 22 * scale], [x + 17 * scale, y + 21 * scale]);
  assert.deepEqual(await values(dialog), [94, 82, 23, 39]);
  await dialog.getByRole('button', { name: 'Pan image' }).click();
  await drag(page, [x, y], [x - 61, y - 42]);
  await page.mouse.wheel(0, -86);
  await dialog.getByRole('button', { name: 'Fit template' }).click();
  assert.deepEqual(await values(dialog), [94, 82, 23, 39]);
  await surface.press('Control+z');
  assert.deepEqual(await values(dialog), [94, 82, 20, 40]);
});

test('reopening a small saved area zooms to its edges without changing the coordinates', async (t) => {
  const page = await extension(t);
  await upload(page, await png(page, 256, 160, 'black'), [10, 20, 0, 0]);
  const saved = [200, 120, 3, 2];
  await setArea(await openArea(page), saved);
  const editor = await openArea(page);
  const zoomOut = editor.getByRole('button', { name: 'Zoom out', exact: true });
  await editor.locator('[title="Zoom out"]:enabled').waitFor();
  assert.deepEqual(await values(editor), saved);
  await editor.getByRole('button', { name: 'Fit template' }).click();
  assert.ok(await zoomOut.isDisabled());
  assert.deepEqual(await values(editor), saved);
  await editor.getByRole('button', { name: 'Zoom to selection' }).click();
  assert.ok(await zoomOut.isEnabled());
  await editor.getByText('Cancel').click();
});

test('disconnected blocks stay one editable assignment and show the same mask after saving', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await upload(page, await png(page, 32, 16, 'black'), [10, 10, 0, 0]);
  const area = await openArea(page);
  await area.getByRole('button', { name: 'Blocks', exact: true }).click();
  assert.equal(await area.getByText('Use area').isEnabled(), false);
  const p = await editorPoint(area, 32, 16);
  await drag(page, p(2, 4), p(26, 4));
  await area.getByText('256 pixels selected').waitFor();
  await area.getByText('Erase blocks').click();
  await page.mouse.click(...p(12, 4));
  await area.getByText('192 pixels selected').waitFor();
  await area.getByRole('button', { name: 'Preview selected areas' }).click();
  await area.getByText('Back to editing').waitFor();
  await page.waitForFunction(
    () => {
      const c = document
        .querySelector('marukyu-marble-ui')
        .shadowRoot.querySelector('#bm-area-preview');
      const k = Math.min((c.width - 24) / 32, (c.height - 24) / 16);
      const sample = (x) =>
        c.getContext('2d').getImageData(c.width / 2 + (x - 16) * k, c.height / 2 - 4 * k, 1, 1)
          .data[3];
      return sample(4) === 255 && sample(12) === 0 && sample(20) === 255;
    },
    null,
    { timeout: 4000 }
  );
  await area.getByText('Back to editing').click();
  await area.getByText('Name and assignee').click();
  await area.getByLabel('Area name').fill('Cove');
  await area.getByLabel('Assignee (optional)').fill('Blue');
  await area.getByText('Use area').click();
  await area.waitFor({ state: 'hidden' });
  const { samples } = await tile(page, 10, 10, [
    [13, 13],
    [37, 13],
    [61, 13],
    [85, 13],
    [13, 37],
  ]);
  assert.deepEqual(
    samples.map((pixel) => pixel[3]),
    [255, 0, 255, 255, 0]
  );
  await page.reload();
  const restored = await openArea(page);
  await restored.getByText('192 pixels selected').waitFor();
  await restored.getByText('Name and assignee').click();
  assert.equal(await restored.getByLabel('Area name').inputValue(), 'Cove');
  assert.equal(await restored.getByLabel('Assignee (optional)').inputValue(), 'Blue');
  await restored.getByLabel('Block size').selectOption('4');
  const point = await editorPoint(restored, 32, 16);
  await page.mouse.click(...point(9, 2));
  await restored.getByText('208 pixels selected').waitFor();
  await restored.getByRole('button', { name: 'Undo', exact: true }).click();
  await restored.getByText('192 pixels selected').waitFor();
});

test('polygon, freehand and touch-sized controls remain accessible in a narrow editor', async (t) => {
  const page = await extension(t);
  await upload(page, await png(page, 32, 16, 'black'), [10, 10, 0, 0]);
  await page.setViewportSize({ width: 320, height: 620 });
  const area = await openArea(page);
  const picker = area.getByRole('combobox', { name: 'Selection tool', exact: true });
  await picker.selectOption('polygon');
  const p = await editorPoint(area, 32, 16);
  for (const [x, y] of [
    [2, 2],
    [24, 2],
    [24, 12],
  ])
    await page.mouse.click(...p(x, y));
  await area.getByText('Undo point').click();
  assert.equal(await area.getByText('Use area').isDisabled(), true);
  await page.mouse.click(...p(20, 12));
  await area.getByText(/Close shape/).click();
  await area.getByText('3 vertices').waitFor();
  await picker.selectOption('lasso');
  await page.mouse.move(...p(1, 1));
  await page.mouse.down();
  for (const [x, y] of [
    [14, 1],
    [14, 14],
    [1, 14],
  ])
    await page.mouse.move(...p(x, y));
  await page.mouse.up();
  await area.getByText('4 vertices').waitFor();
  await area.getByRole('button', { name: 'Undo', exact: true }).click();
  await area.getByText('3 vertices').waitFor();
  for (const mode of ['blocks', 'rectangle', 'lasso', 'polygon']) {
    await picker.selectOption(mode);
    assert.ok(
      await area.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth + 1 &&
          el.querySelector('.mm-scrollbar').scrollWidth <=
            el.querySelector('.mm-scrollbar').clientWidth + 1
      ),
      mode
    );
  }
});

test('touch gestures keep pinch separate from editing and a tap in the gutter does not paint an edge block', async (t) => {
  const page = await extension(t, { width: 390, height: 790 });
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    await page.reload();
    await upload(page, await png(page, 128, 80, 'black'), [10, 20, 0, 0]);
    const area = await openArea(page);
    const surface = area.locator('#bm-area-preview');
    const p = await editorPoint(area, 128, 80);
    const a = p(18, 14),
      b = p(32, 30),
      c = p(60, 50);
    const send = (type, ...pts) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: pts.map(([x, y], id) => ({ x, y, id })),
      });
    await send('touchStart', a);
    await send('touchMove', b);
    await send('touchStart', b, c);
    await send('touchMove', a, p(96, 60));
    await send('touchEnd');
    assert.deepEqual(await values(area), [0, 0, 128, 80]);
    assert.ok(await area.getByRole('button', { name: 'Zoom out', exact: true }).isEnabled());
    await area.getByRole('button', { name: 'Fit template' }).click();
    await area
      .getByRole('combobox', { name: 'Selection tool', exact: true })
      .selectOption('blocks');
    const brush = await editorPoint(area, 128, 80);
    const rect = await surface.boundingBox();
    await send('touchStart', [rect.x + 1, rect.y + 1]);
    await send('touchEnd');
    await area.getByText('Paint at least one block.').waitFor();
    assert.equal(await area.getByText('Use area').isEnabled(), false);
    await send('touchStart', brush(18, 26));
    await send('touchEnd');
    await area.getByText('64 pixels selected').waitFor();
    await area.getByRole('button', { name: 'Undo', exact: true }).click();
    assert.equal(await area.getByText('Use area').isEnabled(), false);
  } finally {
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await cdp.detach();
  }
});
