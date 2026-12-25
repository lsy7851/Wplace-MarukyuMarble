// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, mockTiles, upload, tile } from './extension.mjs';

test('the error map marks correct and incorrect pixels without changing progress', async (t) => {
  const page = await extension(t);
  await mockTiles(
    page,
    await png(page, 1000, 1000, null, [
      [0, 0, 'black'],
      [1, 0, 'white'],
      [3, 0, 'black'],
    ])
  );
  await upload(
    page,
    await png(page, 4, 1, null, [
      [0, 0, 'black'],
      [1, 0, 'black'],
      [2, 0, 'black'],
    ]),
    [11, 12, 0, 0]
  );
  await page.locator('#bm-button-error-map').click();
  const points = [
    [0, 0],
    [3, 0],
    [6, 0],
    [9, 0],
  ];
  const {
    samples: [correct, wrong, missing, transparent],
  } = await tile(page, 11, 12, points);
  assert.ok(correct[1] > 70 && correct[0] === 0);
  assert.ok(wrong[0] === 255 && wrong[1] < 55);
  assert.deepEqual(missing, [0, 0, 0, 0]);
  assert.deepEqual(transparent, [0, 0, 0, 255]);
  assert.match(await page.locator('#bm-mini-tracker').innerText(), /1 \/ 3 pixels/);
  await page.locator('#bm-button-error-map').click();
  assert.deepEqual((await tile(page, 11, 12, points)).samples.slice(0, 2), [
    [0, 0, 0, 255],
    [255, 255, 255, 255],
  ]);
});
