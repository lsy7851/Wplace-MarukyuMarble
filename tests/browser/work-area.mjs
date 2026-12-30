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
  const point = (n) => [box.x + ((n + 0.5) * box.width) / 8, box.y + ((n + 0.5) * box.height) / 8];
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
