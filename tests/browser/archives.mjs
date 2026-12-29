// SPDX-License-Identifier: MPL-2.0
import { tab, openManager, openImport } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, mockTiles, tile, upload, downloadFile, importFile } from '../extension.mjs';

async function sample(page, whoami = 'BlueMarble') {
  const black = (await png(page, 3, 3, null, [[1, 1, 'black']])).toString('base64');
  const white = (await png(page, 3, 3, null, [[1, 1, 'white']])).toString('base64');
  return {
    whoami,
    schemaVersion: '1.0.0',
    templates: {
      '7 $Z': {
        name: '바다',
        coords: '3, 4, 999, 0',
        enabled: true,
        disabledColors: ['255,255,255'],
        enhancedColors: ['0,0,0'],
        pixelCount: 2,
        tiles: { '0003,0004,999,000': black, '0004,0004,000,000': white },
      },
    },
  };
}

test('a Blue Marble file round trips through the actual browser download with its coordinates, flags and tiles', async (t) => {
  const page = await extension(t);
  const original = await sample(page);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await importFile(page, original);
  await page.reload();
  await openManager(page);
  await page.getByRole('dialog', { name: 'Manage Templates' }).getByText('바다', { exact: true }).waitFor();
  const file = await downloadFile(page, page.getByTitle('Export this template as JSON'));
  assert.equal(file.name, '바다.json');
  const archive = JSON.parse(file.buffer.toString());
  assert.equal(archive.whoami, 'BlueMarble');
  assert.equal(archive.schemaVersion, '1.0.0');
  assert.equal(archive.formatVersion, 2);
  assert.equal(archive.templateCount, 1);
  assert.equal(archive.totalPixels, 2);
  const entry = archive.templates['7 $Z'];
  for (const [key, value] of Object.entries(original.templates['7 $Z']))
    assert.deepEqual(entry[key], value, key);
  assert.deepEqual(entry.coords.split(', ').map(Number), [3, 4, 999, 0]);
  assert.deepEqual([entry.imageWidth, entry.imageHeight], [2, 1]);
  assert.match(entry.thumbnail, /^data:image\/png;base64,/);
  page.once('dialog', (d) => d.accept());
  await page.getByTitle('Delete this template').click();
  await page.getByRole('dialog', { name: 'Manage Templates' }).waitFor({ state: 'hidden' });
  await importFile(page, archive);
  assert.deepEqual((await tile(page, 3, 4, [[2998, 1]])).samples, [[0, 0, 0, 255]]);
  assert.deepEqual((await tile(page, 4, 4, [[1, 1]])).samples, [[0, 0, 0, 0]]);
  await tab(page, 'Work');
  await page.locator('#bm-button-color-filter').click();
  const panel = page.locator('#bm-color-filter-overlay');
  assert.equal(
    await panel
      .getByRole('button', { name: 'Show White', exact: true })
      .getAttribute('aria-pressed'),
    'false'
  );
  assert.ok(await panel.locator('[id="enhanced-0,0,0"]').isChecked());
});

test('drag and drop handles legacy PNG URLs and merges conflicting sort keys without overwriting images', async (t) => {
  const page = await extension(t, { width: 320, height: 420 });
  await upload(page, await png(page, 1, 1, 'black'), [20, 30, 0, 0]);
  const data = await sample(page, 'SkirkMarble');
  const source = data.templates['7 $Z'];
  const pngUrl = 'data:image/png;base64,' + source.tiles['0003,0004,999,000'];
  data.templates = {
    '0 !': { name: 'Legacy', enabled: false, tiles: { '2,3,0,0': pngUrl } },
    '0 v': source,
  };
  await openImport(page);
  const panel = page.getByRole('dialog', { name: 'Import Templates' });
  await panel.locator('#bm-import-drop').evaluate((button, json) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(
      new File([JSON.stringify(json)], 'skirk.json', { type: 'application/json' })
    );
    button.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
  }, data);
  await panel.waitFor({ state: 'hidden' });
  const old = await sample(page, 'MarukyuMarble');
  old.templates['7 $Z'].coords = '3,4,999,0';
  old.templates['7 $Z'].name = 'Old fork';
  await importFile(page, old);
  await page.reload();
  await openManager(page);
  for (const name of ['fixture', 'Legacy', '바다', 'Old fork'])
    await page.getByRole('dialog', { name: 'Manage Templates' }).getByText(name, { exact: true }).waitFor();
  assert.equal(await page.getByText('Disabled', { exact: true }).count(), 1);
  const file = await downloadFile(page, page.getByTitle('Export this template as JSON').nth(1));
  const record = JSON.parse(file.buffer.toString()).templates['1 !'];
  assert.equal(record.coords, '2, 3, 0, 0');
  assert.equal(record.enabled, false);
  assert.deepEqual(Object.keys(record.tiles), ['0002,0003,000,000']);
});

test('malformed archives do not commit partial templates and the dialog remains usable', async (t) => {
  const page = await extension(t);
  const data = await sample(page);
  data.templates['8 !'] = {
    name: 'Bad tile',
    coords: '1,2,3,4',
    tiles: { '0001,0002,003,004': 'YWJj' },
  };
  await openImport(page);
  const panel = page.getByRole('dialog', { name: 'Import Templates' });
  const file = panel.locator('#bm-import-file');
  const select = async (text) =>
    file.setInputFiles({
      name: 'bad.json',
      mimeType: 'application/json',
      buffer: Buffer.from(text),
    });
  await select('bad');
  await panel.getByText('Choose a valid JSON file.').waitFor();
  await select(JSON.stringify(data));
  await panel.getByText(/Bad tile.*PNG tile/).waitFor();
  await panel.getByRole('button', { name: 'Close' }).click();
  await page.reload();
  await openManager(page);
  await page.getByRole('dialog', { name: 'Manage Templates' }).waitFor();
  assert.equal(await page.getByTitle('Export this template as JSON').count(), 0);
  assert.equal(await page.getByRole('dialog', { name: 'Manage Templates' }).getByText('바다', { exact: true }).count(), 0);
});

test('missing interior tiles reject the entire file and local backup before saving', async (t) => {
  const page = await extension(t);
  await upload(page, await png(page, 1, 1, 'black'), [10, 11, 0, 0]);
  const data = await sample(page);
  const [left, right] = Object.values(data.templates['7 $Z'].tiles);
  // The endpoints still describe a 1,002-pixel row, but its 1,000-pixel middle is gone.
  data.templates['8 !'] = {
    name: 'Line',
    coords: [3, 4, 999, 0],
    pixelCount: 1002,
    tiles: { '3,4,999,0': left, '5,4,0,0': right },
  };
  const json = JSON.stringify(data);
  await page.evaluate((text) => localStorage.setItem('bmTemplates', text), json);
  await openImport(page);
  const dialog = page.getByRole('dialog', { name: 'Import Templates' });
  await dialog.locator('#bm-import-file').setInputFiles({
    name: 'line.json',
    mimeType: 'application/json',
    buffer: Buffer.from(json),
  });
  const error = dialog.getByRole('alert').filter({ hasText: /Line.*Missing image tile 0004,0004/ });
  await error.waitFor();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await openImport(page);
  page.once('dialog', (d) => d.accept());
  await dialog.getByRole('button', { name: 'Import local Skirk backup' }).click();
  await error.waitFor();
  await page.reload();
  assert.equal(await page.evaluate(() => localStorage.getItem('bmTemplates')), json);
  await openManager(page);
  await page.getByRole('dialog', { name: 'Manage Templates' }).getByText('fixture', { exact: true }).waitFor();
  assert.equal(await page.getByTitle('Export this template as JSON').count(), 1);
});

test('import checks exact tile geometry but accepts reordered, transparent legacy tiles', async (t) => {
  const page = await extension(t);
  const data = await sample(page, 'SkirkMarble');
  const record = data.templates['7 $Z'];
  const [left, right] = Object.values(record.tiles);
  const middle = (await png(page, 3000, 3, null)).toString('base64');
  const tiles = { '5,4,0,0': right, '3,4,999,0': left, '4,4,0,0': middle };
  record.pixelCount = 1002;
  await openImport(page);
  const dialog = page.getByRole('dialog', { name: 'Import Templates' });
  const select = async (chunks) => {
    record.tiles = chunks;
    await dialog.locator('#bm-import-file').setInputFiles({
      name: 'line.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    });
  };
  await select({ ...tiles, '4,4,0,0': left });
  await dialog
    .getByRole('alert')
    .filter({ hasText: /tile size/i })
    .waitFor();
  await select({ ...tiles, '4,4,1,0': right });
  await dialog
    .getByRole('alert')
    .filter({ hasText: /unexpected image tile/i })
    .waitFor();
  await select({ ...tiles, '0004,0004,000,000': middle });
  await dialog
    .getByRole('alert')
    .filter({ hasText: /duplicate/i })
    .waitFor();
  await select({ '3,4,999,0': left, '4,4,0,0': middle });
  await dialog
    .getByRole('alert')
    .filter({ hasText: /pixel count/i })
    .waitFor();
  await select(tiles);
  await dialog.waitFor({ state: 'hidden' });
  await page.reload();
  await openManager(page);
  const file = await downloadFile(page, page.getByTitle('Export this template as JSON'));
  const restored = JSON.parse(file.buffer.toString()).templates['7 $Z'];
  assert.deepEqual(
    [restored.imageWidth, restored.imageHeight, restored.pixelCount],
    [1002, 1, 1002]
  );
  assert.equal(restored.validPixelCount, 2);
  assert.equal(restored.tiles['0004,0004,000,000'], middle);
});

test('local Skirk backups are opt-in, additive and stay intact after single and chunked imports', async (t) => {
  const page = await extension(t);
  await upload(page, await png(page, 1, 1, 'black'), [10, 11, 0, 0]);
  const source = await sample(page);
  const json = JSON.stringify(source);
  const open = () => openImport(page);
  const dialog = page.getByRole('dialog', { name: 'Import Templates' });
  const copy = dialog.getByRole('button', { name: 'Import local Skirk backup' });
  await open();
  await dialog.waitFor();
  assert.equal(await copy.count(), 0);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.evaluate((text) => localStorage.setItem('bmTemplates', text), json);
  await open();
  page.once('dialog', (d) => d.dismiss());
  await copy.click();
  assert.ok(await dialog.isVisible());
  page.once('dialog', (d) => d.accept());
  await copy.click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => localStorage.getItem('bmTemplates')), json);
  source.templates['7 $Z'].name = 'Fragmented';
  const other = JSON.stringify(source);
  await page.evaluate((text) => {
    localStorage.removeItem('bmTemplates');
    localStorage.setItem('bmTemplates_chunkCount', '2');
    localStorage.setItem('bmTemplates_part_0', text.slice(0, 180));
    localStorage.setItem('bmTemplates_part_1', text.slice(180));
  }, other);
  await open();
  page.once('dialog', (d) => d.accept());
  await copy.click();
  await dialog.waitFor({ state: 'hidden' });
  await page.reload();
  assert.equal(
    await page.evaluate(() => localStorage.bmTemplates_part_0 + localStorage.bmTemplates_part_1),
    other
  );
  await openManager(page);
  for (const name of ['fixture', '바다', 'Fragmented'])
    await page.getByRole('dialog', { name: 'Manage Templates' }).getByText(name, { exact: true }).waitFor();
  assert.equal(await page.getByTitle('Delete this template').count(), 3);
});

test('missing or unreadable Skirk backup parts do not overwrite the active library', async (t) => {
  const page = await extension(t);
  await upload(page, await png(page, 1, 1, 'black'), [0, 0, 0, 0]);
  await page.evaluate(() => {
    localStorage.setItem('bmTemplates_chunkCount', '2');
    localStorage.setItem('bmTemplates_part_0', '{}');
  });
  await openImport(page);
  const dialog = page.getByRole('dialog', { name: 'Import Templates' });
  const copy = dialog.getByRole('button', { name: 'Import local Skirk backup' });
  await copy.click();
  await dialog
    .getByRole('alert')
    .filter({ hasText: /Missing Skirk backup part 2/ })
    .waitFor();
  await page.evaluate(() => localStorage.setItem('bmTemplates_part_1', '!'));
  await copy.click();
  await dialog.getByText(/Could not read/).waitFor();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.reload();
  await openManager(page);
  await page.getByRole('dialog', { name: 'Manage Templates' }).getByText('fixture', { exact: true }).waitFor();
  assert.equal(await page.getByTitle('Delete this template').count(), 1);
});

test('unversioned files use Skirk-compatible dot tiles even without legacy version metadata', async (t) => {
  const page = await extension(t);
  const legacy = await sample(page, 'Skirk Marble');
  delete legacy.schemaVersion;
  await importFile(page, legacy);
  const manager = await openManager(page);
  const upgraded = JSON.parse((await downloadFile(page, manager.getByTitle('Export this template as JSON'))).buffer);
  assert.equal(upgraded.formatVersion, 2);
  assert.deepEqual(upgraded.templates['7 $Z'].tiles, legacy.templates['7 $Z'].tiles);
});

test('refuse unknown versions and invalid v2 work areas before importing anything', async (t) => {
  const page = await extension(t);
  const file = await sample(page);
  file.templates['7 $Z'].workArea = { x: 1, y: 0, width: 100, height: 1, enabled: true };
  await openImport(page);
  const dialog = page.getByRole('dialog', { name: 'Import Templates' });
  for (const formatVersion of [3, '2', null, 0, 2]) {
    await dialog.locator('#bm-import-file').setInputFiles({
      name: 'file.json',
      buffer: Buffer.from(JSON.stringify({ ...file, formatVersion })),
      mimeType: 'application/json',
    });
    await dialog.getByRole('alert').filter({
      hasText: formatVersion === 2 ? /Invalid template work area/ : /Unsupported template file version/,
    }).waitFor();
    await dialog.locator('#bm-import-drop:enabled').waitFor();
  }
  await page.keyboard.press('Escape');
  await dialog.waitFor({state: 'hidden'});
  assert.equal(await page.getByRole('group', { name: 'Active templates' }).count(), 0);
});

test('v2 restores work areas from the original pixels and ignores untrusted area palette totals', async (t) => {
  const page = await extension(t);
  const file = await sample(page);
  file.formatVersion = 2;
  const area = { x: 0, y: 0, width: 1, height: 1, enabled: true };
  file.templates['7 $Z'].workArea = { ...area, colorPalette: { '0,0,0': 12345 } };
  await importFile(page, file);
  await tab(page, 'Work');
  const progress = await page.locator('#bm-mini-tracker').innerText();
  assert.match(progress, /Work area/);
  assert.match(progress, /\/\s*1 pixels painted/);
  const manager = await openManager(page);
  const saved = JSON.parse((await downloadFile(page, manager.getByTitle('Export this template as JSON'))).buffer);
  assert.deepEqual(saved.templates['7 $Z'].workArea, area);
  assert.deepEqual(saved.templates['7 $Z'].tiles, file.templates['7 $Z'].tiles);
});
