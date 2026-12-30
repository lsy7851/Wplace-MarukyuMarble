// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, mockTiles, tile, upload } from '../extension.mjs';
import { tab } from '../workspace.mjs';

async function openSync(page, mode = 'Browser sync') {
  const templates = await tab(page, 'Templates');
  await templates.locator('#bm-button-sync').click();
  const dialog = page.getByRole('dialog', { name: 'Sync templates' });
  await dialog.getByRole('button', { name: mode }).click();
  return dialog;
}
async function apply(dialog) {
  await dialog.getByRole('button', { name: 'Apply sync' }).click();
  await dialog.getByText('Sync complete').waitFor();
  await dialog.getByText('Done').click();
  await dialog.waitFor({ state: 'hidden' });
}

// Simulate another device with a fresh site DB but the same extension sync
// snapshot. The isolated test profile has no signed-in browser account.
async function anotherDevice(page) {
  const url = page.url();
  await page.goto('about:blank');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Storage.clearDataForOrigin', {
    origin: new URL(url).origin,
    storageTypes: 'indexeddb',
  });
  await cdp.detach();
  await page.goto(url);
  await page.locator('#bm-overlay').waitFor();
}

test('browser sync transfers original tiles after review and never duplicates an unchanged library', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await upload(page, await png(page, 3, 1, 'black'), [123, 124, 0, 0]);
  const templates = await tab(page, 'Templates');
  const areaButton = templates.getByRole('button', { name: 'Work area for fixture' });
  const area = page.getByRole('dialog', { name: 'Work area', exact: true });
  await areaButton.click();
  await area.getByLabel('Width').fill('2');
  await area.getByText('Use area').click();
  await area.waitFor({ state: 'hidden' });
  const first = await openSync(page);
  await first.getByText('Send', { exact: true }).waitFor();
  await apply(first);
  await anotherDevice(page);
  const second = await openSync(page);
  await second.getByText('Receive', { exact: true }).waitFor();
  assert.equal(await page.getByRole('checkbox', { name: 'fixture' }).count(), 0);
  await apply(second);
  assert.deepEqual(
    (
      await tile(page, 123, 124, [
        [1, 1],
        [4, 1],
        [7, 1],
      ])
    ).samples,
    [
      [0, 0, 0, 255],
      [0, 0, 0, 255],
      [0, 0, 0, 0],
    ]
  );
  const same = await openSync(page);
  await same.getByText('No differences found.').waitFor();
  await apply(same);
  assert.equal(await page.getByRole('checkbox', { name: 'fixture' }).count(), 1);
  await areaButton.click();
  await area.getByText('Show full template').click();
  await area.waitFor({ state: 'hidden' });
  assert.deepEqual((await tile(page, 123, 124, [[7, 1]])).samples, [[0, 0, 0, 255]]);
});

test('shared files are opt-in, detect stale writes, and restore a deleted template without affecting unrelated work', async (t) => {
  const page = await extension(t);
  await page.addInitScript(() => {
    const file = {
      name: 'synced.json',
      getFile: async () => new File([localStorage.mmTestSync || ''], 'synced.json'),
      requestPermission: async () => 'granted',
      createWritable: async () => {
        let pending;
        return {
          abort: async () => {
            pending = null;
          },
          write: async (text) => {
            pending = text;
          },
          close: async () => {
            localStorage.mmTestSync = pending;
          },
        };
      },
    };
    window.showSaveFilePicker = async () => file;
    window.showOpenFilePicker = async () => [file];
  });
  await page.reload();
  await upload(page, await png(page, 1, 1, 'black'), [1, 2, 0, 0]);
  const file = await openSync(page, 'Create sync file');
  await file.getByText('Send', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => localStorage.mmTestSync), undefined);
  await apply(file);
  const before = await page.evaluate(() => localStorage.mmTestSync);
  assert.equal(JSON.parse(before).templateCount, 1);
  await anotherDevice(page);
  await upload(page, await png(page, 2, 1, 'white'), [1, 2, 5, 6], 'second.png');
  const other = await openSync(page, 'Open sync file');
  await other.getByText('Receive', { exact: true }).waitFor();
  await other.getByText('Send', { exact: true }).waitFor();
  await page.evaluate(() => {
    localStorage.mmTestSync += ' ';
  });
  await other.getByText('Apply sync').click();
  await other
    .getByRole('alert')
    .filter({ hasText: /changed/ })
    .waitFor();
  assert.equal(await page.evaluate(() => localStorage.mmTestSync), before + ' ');
  await other.getByText('Review again').click();
  await apply(other);
  await page.evaluate((older) => {
    localStorage.mmTestSync = older;
  }, before);
  const restore = await openSync(page, 'Open sync file');
  const keep = restore.getByRole('checkbox');
  await keep.waitFor();
  assert.ok(await keep.isChecked());
  await keep.uncheck();
  await restore.getByText('Delete from this device').waitFor();
  await keep.check();
  await apply(restore);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.mmTestSync).templateCount), 2);
  assert.equal(
    await page.getByRole('group', { name: 'Active templates' }).getByRole('checkbox').count(),
    2
  );
});

test('a named subtraction follows a move across tile edges and syncs to a fresh site database', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await upload(page, await png(page, 4, 1, 'black'), [123, 124, 998, 0]);
  const panel = await tab(page, 'Templates');
  const open = panel.getByRole('button', { name: 'Work area for fixture' });
  await open.click();
  const area = page.getByRole('dialog', { name: 'Work area', exact: true });
  await area.getByText('Name and assignee').click();
  await area.getByLabel('Area name').fill('Art');
  await area.getByRole('button', { name: 'Add area' }).click();
  await area.getByLabel('Area name').fill('Leave blank');
  await area.getByLabel('Assignee (optional)').fill('Blue');
  await area.getByLabel('Subtract').check();
  await area.getByLabel('Width').fill('1');
  await area.getByLabel('Left').fill('1');
  await area.getByText('Use area').click();
  await area.waitFor({ state: 'hidden' });
  await panel.getByRole('button', { name: 'Options for fixture' }).click();
  await page.getByRole('dialog').getByText('Position', { exact: true }).click();
  await page.getByRole('button', { name: 'Move right' }).click();
  await page.locator('#mm-save-position').click();
  await page.locator('#mm-save-position').waitFor({ state: 'hidden' });
  await apply(await openSync(page));
  await anotherDevice(page);
  await apply(await openSync(page));
  const black = [0, 0, 0, 255],
    empty = [0, 0, 0, 0];
  assert.deepEqual(
    (
      await tile(page, 123, 124, [
        [2995, 1],
        [2998, 1],
      ])
    ).samples,
    [empty, black]
  );
  assert.deepEqual(
    (
      await tile(page, 124, 124, [
        [1, 1],
        [4, 1],
        [7, 1],
      ])
    ).samples,
    [empty, black, black]
  );
  await open.click();
  await area.getByRole('button', { name: /Leave blank/ }).click();
  await area.getByText('Name and assignee').click();
  assert.equal(await area.getByLabel('Assignee (optional)').inputValue(), 'Blue');
  assert.ok(await area.getByLabel('Subtract').isChecked());
});
