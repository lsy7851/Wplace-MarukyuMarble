// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, upload, mockTiles, tile, downloadFile } from '../extension.mjs';
import { tab } from '../workspace.mjs';

const position = [10, 20, 999, 0];
async function options(page) {
  const panel = await tab(page, 'Templates');
  await panel.getByRole('button', { name: 'Options for fixture' }).click();
  return page.getByRole('dialog', { name: 'Options for fixture' });
}
test('place a template over an edge, undo, filter by tags, and export the original pixels', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await upload(page, await png(page, 1, 1, 'black'), position);
  const dialog = await options(page);
  await dialog.getByLabel('Folder', { exact: true }).fill('Team');
  await dialog.getByLabel('Tags, separated by commas').fill('Sky, Cloud');
  await dialog.locator('#mm-save-template-options').click();
  await dialog.waitFor({ state: 'hidden' });
  await page.reload();
  const panel = await tab(page, 'Templates');
  await panel.locator('#mm-browse summary').click();
  await panel.getByLabel('Search templates').fill('#cloud');
  await panel.getByText('1 / 1').waitFor();
  const move = async (undo = false) => {
    await (await options(page)).getByText('Position', { exact: true }).click();
    if (undo) await page.locator('#mm-undo-position').click();
    else await page.getByRole('button', { name: 'Move right' }).click();
    await page.locator('#mm-save-position').click();
    await page.locator('#mm-save-position').waitFor({ state: 'hidden' });
  };
  await move();
  assert.deepEqual((await tile(page, 11, 20, [[1, 1]])).samples[0], [0, 0, 0, 255]);
  await move(true);
  assert.deepEqual((await tile(page, 10, 20, [[2998, 1]])).samples[0], [0, 0, 0, 255]);
  await (await options(page)).getByText('Share images').click();
  const { buffer } = await downloadFile(page, page.locator('#mm-share-images'));
  assert.equal(buffer.subarray(1, 4).toString(), 'PNG');
  assert.equal(buffer.readUInt32BE(16), 1);
  assert.equal(buffer.readUInt32BE(20), 1);
});

test('batch images stay unplaced, export to ZIP and import again without coordinates', async (t) => {
  const page = await extension(t);
  const panel = await tab(page, 'Templates');
  const uploadFiles = (files) => panel.locator('#bm-input-file-template').setInputFiles(files);
  await uploadFiles(
    await Promise.all(
      ['white', 'black'].map(async (color) => ({
        name: color + '.png',
        buffer: await png(page, 3, 2, color),
        mimeType: 'image/png',
      }))
    )
  );
  const save = page.locator('#mm-save-batch');
  await save.click();
  await save.waitFor({ state: 'hidden' });
  await tab(page, 'Templates');
  await panel.getByText('0 of 2 active').waitFor();
  await panel.locator('#mm-browse summary').click();
  await panel.getByText('Share matching images').click();
  const { name, buffer } = await downloadFile(page, page.locator('#mm-share-images'));
  assert.equal(buffer.subarray(0, 2).toString(), 'PK');
  await uploadFiles([{ name, buffer, mimeType: 'application/zip' }]);
  await save.click();
  await save.waitFor({ state: 'hidden' });
  await tab(page, 'Templates');
  await panel.getByText('0 of 4 active').waitFor();
});

test('touch palette and keyboard preferences apply to the chosen work profile only', async (t) => {
  const page = await extension(t, { width: 390, height: 844 });
  await upload(page, await png(page, 1, 1, 'black'), position);
  await page.locator('#bm-button-settings-direct').click();
  const options = page.locator('#mm-tool-settings');
  await options.locator('summary').click();
  await options.getByText('Show touch palette').click();
  await options.getByText('Disable all shortcuts').click();
  const toggle = options.getByLabel('Switch between Work and Correction');
  await toggle.selectOption('AltShift+KeyC');
  await options.getByRole('button', { name: 'Correction', exact: true }).click();
  await toggle.selectOption('AltShift+KeyW');
  await page.getByText('Apply Settings').click();
  await tab(page, 'Work');
  const palette = page.locator('#mm-touch-palette');
  await palette.waitFor();
  await page.keyboard.press('Alt+Shift+KeyC');
  await page.getByRole('tab', { name: 'Correction', selected: true }).waitFor();
  await palette.waitFor({ state: 'hidden' });
  await page.keyboard.press('Alt+Shift+KeyW');
  await page.getByRole('tab', { name: 'Work', selected: true }).waitFor();
  await palette.waitFor();
  await tab(page, 'Places');
  await page.getByRole('button', { name: 'Minimize Marukyu Marble' }).click();
  await page.keyboard.press('Alt+Shift+KeyC');
  await page.getByRole('tabpanel', { name: 'Correction' }).waitFor();
  await palette.waitFor({ state: 'hidden' });
  await page.locator('#bm-button-settings-direct').click();
  await options.locator('summary').click();
  assert.equal(await toggle.inputValue(), 'AltShift+KeyW');
  await page.keyboard.press('Escape');
  await options.waitFor({ state: 'hidden' });
  await tab(page, 'Work');
  await palette.waitFor();
});

test('per-template dot shape and transparency are independent from counts and image export', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await upload(page, await png(page, 1, 1, 'black'), [10, 10, 0, 0]);
  const box = await options(page);
  await box.getByLabel('Pixel shape').selectOption('square');
  await box.getByRole('slider').fill('50');
  await box.locator('#mm-save-template-options').click();
  await box.waitFor({ state: 'hidden' });
  const { samples } = await tile(page, 10, 10, [
    [0, 0],
    [1, 1],
    [2, 2],
    [3, 3],
  ]);
  assert.deepEqual(
    samples.map((p) => p[3]),
    [128, 128, 128, 0]
  );
  await tab(page, 'Work');
  await page.locator('#bm-mini-tracker').getByText('0 / 1 pixels').waitFor();
  await (await options(page)).getByText('Share images').click();
  const { buffer } = await downloadFile(page, page.locator('#mm-share-images'));
  const alpha = await page.evaluate(
    async (data) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(data)]));
      const ctx = new OffscreenCanvas(1, 1).getContext('2d');
      ctx.drawImage(image, 0, 0);
      image.close();
      return ctx.getImageData(0, 0, 1, 1).data[3];
    },
    [...buffer]
  );
  assert.equal(alpha, 255);
});
