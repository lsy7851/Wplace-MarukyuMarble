// SPDX-License-Identifier: MPL-2.0
import { openManager } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, mockTiles, upload, tile } from '../extension.mjs';

test('a template crossing a tile boundary survives a reload', async t => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await upload(page, await png(page, 2, 1, 'black'), [101, 201, 999, 0]);
  const black = [0, 0, 0, 255];
  const white = [255, 255, 255, 255];
  assert.deepEqual(await tile(page, 101, 201, [[2998, 1], [2997, 1]]), {
    width: 3000, samples: [black, white],
  });
  assert.equal((await tile(page, 103, 201)).width, 1000);
  await page.reload();
  await openManager(page);
  await page.getByRole('dialog', { name: 'Manage Templates' }).getByText('fixture', { exact: true }).waitFor();
  assert.deepEqual(await tile(page, 102, 201, [[1, 1], [4, 1]]), {
    width: 3000, samples: [black, white],
  });
});

test('the page has one map canvas and a single tile renderer', async t => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await page.evaluate(() => {
    window.tileReplies = 0;
    window.addEventListener('message', event => {
      if (event.data?.type === 'TILE_PROCESSED') window.tileReplies++;
    });
  });
  await tile(page, 101, 201);
  assert.equal(await page.evaluate(() => window.tileReplies), 1);
  assert.equal(await page.locator('#map canvas').count(), 1);
  assert.equal(await page.locator('marukyu-marble-ui').count(), 1);
});
