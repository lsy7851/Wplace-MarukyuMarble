// SPDX-License-Identifier: MPL-2.0
import { openTools, openUsedColors } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, tile, mockTiles, upload, downloadFile } from '../extension.mjs';

function readImage(page, file) {
  return page.evaluate(async (encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const { width, height } = image;
    const ctx = new OffscreenCanvas(width, height).getContext('2d');
    ctx.drawImage(image, 0, 0);
    image.close();
    return { width, height, pixels: [...ctx.getImageData(0, 0, width, height).data] };
  }, file.buffer.toString('base64'));
}

test('captures fresh board pixels for the focused template across four tiles while overlays are paused', async (t) => {
  const page = await extension(t);
  const colors = {};
  for (const [key, color] of Object.entries({
    '10/20': '#ff0000',
    '11/20': '#00ff00',
    '10/21': '#0000ff',
    '11/21': null,
  })) {
    colors[key] = await png(page, 1000, 1000, color);
  }
  const requests = [];
  await mockTiles(page, (url) => {
    const key = url.match(/tiles\/(\d+\/\d+)\.png/)[1];
    if (url.includes('?raw=true')) requests.push(key);
    return colors[key] || colors['10/20'];
  });
  await upload(page, await png(page, 1, 1, 'black'), [1, 2, 0, 0], 'unrelated.png');
  await upload(page, await png(page, 2, 2, 'white'), [10, 20, 999, 999], 'corners.png');
  await tile(page, 10, 20);
  await page.locator('#bm-button-error-map').click();
  await openTools(page);
  await page.locator('#bm-button-pause-tiles').click();
  await openTools(page);
  const file = await downloadFile(page, page.locator('#bm-button-screenshot'));
  assert.match(file.name, /^wplace_template_area_0010,0020_.*\.png$/);
  assert.deepEqual(await readImage(page, file), {
    width: 2,
    height: 2,
    pixels: [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 0, 0],
  });
  assert.deepEqual(requests, ['10/20', '11/20', '10/21', '11/21']);
  assert.match(await page.locator('#bm-button-screenshot').innerText(), /corners/);
  assert.equal(await page.locator('#bm-overlay textarea').count(), 0);
});

test('legacy dimensions and exact pixel offsets are recovered without creating a new tile observation', async (t) => {
  const page = await extension(t);
  const server = await png(page, 1000, 1000, 'black', [[21, 30, 'white']]);
  await mockTiles(page, server);
  await upload(page, await png(page, 2, 1, 'black'), [3, 4, 20, 30]);
  await page.evaluate(async () => {
    const query = (request) =>
      new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const db = await query(indexedDB.open('marukyu-marble'));
    const store = db.transaction('templates', 'readwrite').objectStore('templates');
    const [record] = await query(store.getAll());
    delete record.imageWidth;
    delete record.imageHeight;
    await query(store.put(record));
    db.close();
  });
  await page.reload();
  await openUsedColors(page);
  await page.locator('#bm-color-list').getByText('Black', { exact: true }).waitFor();
  await page.evaluate(async () => {
    window.tileMessages = 0;
    window.addEventListener('message', (e) => {
      if (e.data?.type === 'TILE_RENDER_REQUEST') window.tileMessages++;
    });
    await fetch(new URL('https://backend.wplace.live/files/s2/tiles/0/0.png'));
    await fetch('https://example.org/tiles/0/0.png');
  });
  const urls = [];
  page.on('request', (r) => urls.push(r.url()));
  await openTools(page);
  const file = await downloadFile(page, page.locator('#bm-button-screenshot'));
  assert.deepEqual(await readImage(page, file), {
    width: 2,
    height: 1,
    pixels: [0, 0, 0, 255, 255, 255, 255, 255],
  });
  assert.equal(await page.evaluate(() => window.tileMessages), 1);
  assert.ok(urls.includes('https://backend.wplace.live/files/s2/tiles/3/4.png?raw=true'));
});

test('a missing server or failed tile displays an error and never downloads a partial PNG', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, 'black'));
  await upload(page, await png(page, 2, 1, 'black'), [1, 2, 999, 0]);
  const files = [];
  page.on('download', (file) => files.push(file.suggestedFilename()));
  await openTools(page);
  const capture = page.locator('#bm-button-screenshot');
  await capture.click();
  const error = page.locator('#bm-error-notice [role="alert"]');
  await error.filter({ hasText: 'Open the board' }).waitFor();
  await tile(page, 1, 2);
  await page.route('**/tiles/2/2.png?raw=true', (route) =>
    route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } })
  );
  await capture.click();
  await error.filter({ hasText: 'HTTP 503' }).waitFor();
  await page.getByRole('button', { name: 'Dismiss error' }).click();
  assert.equal(await error.count(), 0);
  assert.deepEqual(files, []);
  assert.equal(await capture.isEnabled(), true);
});
