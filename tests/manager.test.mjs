// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, upload, downloadFile, importFile } from './extension.mjs';

test('managing a template supports preview, rename cancellation, keyboard save and navigation', async (t) => {
  const page = await extension(t);
  await upload(page, await png(page, 2, 2, null, [[0, 0, 'black']]), [1024, 1024, 0, 0]);
  await page.locator('#bm-button-manage').click();
  const panel = page.getByRole('dialog', { name: 'Manage Templates' });
  const preview = panel.getByAltText('fixture preview');
  await preview.evaluate((img) => img.decode());
  assert.equal(await preview.evaluate((img) => img.naturalWidth), 2);
  assert.match(await panel.innerText(), /2 × 2 · 4 pixels \(1 valid\)/);
  const input = panel.getByRole('textbox', { name: 'Template name' });
  await page.setViewportSize({ width: 568, height: 258 });
  const controls = panel.getByTitle('Export this template as JSON');
  const footer = panel.getByText('Export All');
  await page.waitForFunction(() => {
    const root = document.querySelector('marukyu-marble-ui').shadowRoot;
    return root.querySelector('[role=dialog]').getBoundingClientRect().bottom <= window.innerHeight;
  });
  const action = await controls.boundingBox();
  assert.ok(action.y + action.height <= (await footer.boundingBox()).y);
  await panel.getByTitle('Rename fixture').click();
  await input.fill('cancelled');
  await input.press('Escape');
  assert.ok(await panel.isVisible());
  await panel.getByText('fixture', { exact: true }).click();
  assert.equal(await input.inputValue(), 'fixture');
  await input.fill('  바다  ');
  await input.press('Enter');
  await panel.getByText('바다', { exact: true }).waitFor();
  await page.reload();
  await page.evaluate(() => {
    window.flights = [];
    window.mmmap = { flyTo: (options) => window.flights.push(options) };
  });
  await page.locator('#bm-button-manage').click();
  await panel.getByAltText('바다 preview').waitFor();
  await panel.getByTitle('Fly to template coordinates').click();
  await panel.waitFor({ state: 'hidden' });
  const flights = await page.evaluate(() => window.flights);
  assert.equal(flights.length, 1);
  assert.equal(flights[0].zoom, 13.62);
  assert.deepEqual(flights[0].center, [0, 0]);
  assert.deepEqual(
    await page
      .locator('#bm-contain-inputs input')
      .evaluateAll((inputs) => inputs.map((input) => input.value)),
    ['1024', '1024', '0', '0']
  );
});

test('a small screen can export, clear and restore a library with mixed visibility', async (t) => {
  const page = await extension(t, { width: 320, height: 420 });
  await upload(
    page,
    await png(page, 1, 1, 'black'),
    [1, 2, 0, 0],
    'long-long-long-template-name.png'
  );
  await upload(page, await png(page, 2, 1, 'white'), [1, 2, 999, 0], 'second.png');
  await page.locator('#bm-button-manage').click();
  const panel = page.getByRole('dialog', { name: 'Manage Templates' });
  await panel.getByText('Enabled', { exact: true }).last().click();
  await panel.getByText('Disabled', { exact: true }).waitFor();
  assert.ok(await panel.evaluate((element) => element.scrollWidth <= element.clientWidth));
  const file = await downloadFile(page, panel.getByText('Export All'));
  const archive = JSON.parse(file.buffer.toString());
  assert.equal(archive.templateCount, 2);
  assert.equal(archive.totalPixels, 3);
  assert.deepEqual(
    Object.values(archive.templates).map((record) => record.enabled),
    [true, false]
  );
  assert.equal(Object.keys(archive.templates['1 !'].tiles).length, 2);
  await page.evaluate(() => chrome.storage.sync.set({ mmExcludedColors: ['0,0,0'] }));
  page.once('dialog', (d) => d.dismiss());
  await panel.getByText('Delete All').click();
  assert.equal(await panel.getByRole('article').count(), 2);
  page.once('dialog', (d) => d.accept());
  await panel.getByText('Delete All').click();
  await panel.waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => chrome.storage.sync.get('mmExcludedColors')), {
    mmExcludedColors: ['0,0,0'],
  });
  await importFile(page, archive);
  await page.reload();
  await page.locator('#bm-button-manage').click();
  await panel.getByText('Disabled', { exact: true }).waitFor();
  assert.equal(await panel.getByRole('article').count(), 2);
  const article = panel.getByRole('article').last();
  assert.match(await article.innerText(), /second/);
  assert.equal(await article.getByText('Disabled', { exact: true }).count(), 1);
});
