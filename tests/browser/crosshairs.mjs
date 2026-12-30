// SPDX-License-Identifier: MPL-2.0
import { openUsedColors } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, mockTiles, upload, tile } from '../extension.mjs';

test('custom crosshairs honor opacity, border and radius when applied to cached tiles', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await upload(page, await png(page, 21, 3, null, [[10, 1, 'black']]), [32, 33, 0, 0]);
  await openUsedColors(page);
  await page.locator('#bm-color-list').getByRole('checkbox').check();
  const points = [
    [31, 4],
    [32, 4],
    [30, 3],
    [19, 4],
    [18, 4],
  ];
  const sample = async () => (await tile(page, 32, 33, points)).samples;
  const empty = [0, 0, 0, 0];
  assert.deepEqual(await sample(), [[0, 0, 0, 255], [255, 0, 0, 255], empty, empty, empty]);
  await page.locator('#bm-button-settings-direct').click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByPlaceholder('R', { exact: true }).fill('0');
  await settings.getByPlaceholder('B', { exact: true }).fill('0');
  await settings.getByRole('slider', { name: 'Crosshair opacity' }).fill('128');
  await settings.locator('#bm-crosshair-border').check();
  const preview = settings.locator('#bm-crosshair-preview > div');
  assert.match(await preview.first().evaluate((el) => el.style.background), /0, 100, 255/);
  assert.match(await preview.nth(1).evaluate((el) => el.style.background), /0, 255, 0/);
  await settings.locator('#bm-crosshair-size').check();
  const radius = settings.getByRole('slider', { name: 'Crosshair radius' });
  assert.equal(await radius.inputValue(), '16');
  assert.equal(await radius.getAttribute('max'), '96');
  await radius.fill('12');
  await settings.getByText('Save and close').click();
  await settings.waitFor({ state: 'hidden' });
  const [center, arm, border, edge, beyond] = await sample();
  assert.deepEqual(center, [0, 0, 0, 255]);
  assert.deepEqual(arm, [0, 255, 0, 128]);
  assert.deepEqual(edge, arm);
  assert.deepEqual(beyond, empty);
  assert.equal(border[3], 200);
  assert.equal(border[2], 255);
  await page.reload();
  await openUsedColors(page);
  await page.locator('#bm-color-list').getByText('Black', { exact: true }).waitFor();
  assert.deepEqual(await sample(), [center, arm, border, edge, beyond]);
});

test('wrong-color highlighting skips correct pixels and remains independent of color enhancement', async (t) => {
  const page = await extension(t);
  await mockTiles(
    page,
    await png(page, 1000, 1000, null, [
      [0, 0, 'white'],
      [1, 0, 'black'],
    ])
  );
  await upload(page, await png(page, 3, 1, 'black'), [32, 33, 0, 0]);
  const sample = async () =>
    (
      await tile(page, 32, 33, [
        [2, 1],
        [5, 1],
        [8, 1],
      ])
    ).samples;
  const red = [255, 0, 0, 255];
  const black = [0, 0, 0, 255];
  await page.locator('#bm-button-color-filter').click();
  await page.getByText('Progress and crosshairs').click();
  await page.locator('#bm-enhance-wrong').check();
  await page.locator('#bm-enhance-wrong:enabled:checked').waitFor();
  assert.deepEqual(await sample(), [red, black, [0, 0, 0, 0]]);
  await page.locator('[id="enhanced-0,0,0"]').check();
  assert.deepEqual(await sample(), [red, black, red]);
  await page.locator('#bm-enhance-wrong').uncheck();
  await page.locator('#bm-enhance-wrong:enabled:not(:checked)').waitFor();
  assert.deepEqual(await sample(), [[255, 255, 255, 255], black, red]);
  await page.getByRole('button', { name: 'Show Black', exact: true }).click();
  assert.deepEqual(await sample(), [[255, 255, 255, 255], black, [0, 0, 0, 0]]);
});

test('ordinary extended arms can cross artwork without changing the template dot', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null, [[1, 0, 'white']]));
  await upload(page, await png(page, 34, 1, null, [[0, 0, 'black']]), [32, 33, 0, 0]);
  await openUsedColors(page);
  await page.locator('#bm-color-list').getByRole('checkbox').check();
  const sample = async () =>
    (
      await tile(page, 32, 33, [
        [1, 1],
        [4, 1],
        [97, 1],
        [98, 1],
      ])
    ).samples;
  const black = [0, 0, 0, 255];
  const red = [255, 0, 0, 255];
  const blank = [0, 0, 0, 0];
  for (const enabled of [false, true]) {
    await page.locator('#bm-button-settings-direct').click();
    const dialog = page.getByRole('dialog', { name: 'Settings' });
    await dialog.locator('#bm-crosshair-size').check();
    await dialog.getByRole('slider', { name: 'Crosshair radius' }).fill('96');
    await dialog.locator('#bm-crosshair-over-art').setChecked(enabled);
    await dialog.getByText('Save and close').click();
    await dialog.waitFor({ state: 'hidden' });
    assert.deepEqual(await sample(), [black, enabled ? red : [255, 255, 255, 255], red, blank]);
  }
  await page.reload();
  await openUsedColors(page);
  await page.locator('#bm-color-list').getByText('Black', { exact: true }).waitFor();
  assert.deepEqual(await sample(), [black, red, red, blank]);
});

test('composite-only hosts extend a one-pixel template into subsequent neighboring tiles', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await upload(page, await png(page, 1, 1, 'black'), [32, 33, 999, 999]);
  await openUsedColors(page);
  await page.locator('#bm-color-list').getByRole('checkbox').check();
  await page.locator('#bm-button-settings-direct').click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.locator('#bm-crosshair-size').check();
  await dialog.getByRole('slider', { name: 'Crosshair radius' }).fill('96');
  await dialog.getByText('Save and close').click();
  await dialog.waitFor({ state: 'hidden' });
  const red = [255, 0, 0, 255];
  const empty = [0, 0, 0, 0];
  assert.deepEqual(
    (
      await tile(page, 32, 33, [
        [2902, 2998],
        [2901, 2998],
      ])
    ).samples,
    [red, empty]
  );
  assert.deepEqual(
    (
      await tile(page, 33, 33, [
        [94, 2998],
        [95, 2998],
      ])
    ).samples,
    [red, empty]
  );
  assert.deepEqual(
    (
      await tile(page, 32, 34, [
        [2998, 94],
        [2998, 95],
      ])
    ).samples,
    [red, empty]
  );
});
