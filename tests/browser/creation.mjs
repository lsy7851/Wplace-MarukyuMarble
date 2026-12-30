// SPDX-License-Identifier: MPL-2.0
import { tab } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, mockTiles, upload, tile } from '../extension.mjs';

async function records(page) {
  return page.evaluate(async () => {
    const read = (request) =>
      new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const db = await read(indexedDB.open('marukyu-marble'));
    const data = await read(
      db.transaction('templates').objectStore('templates').index('by-order').getAll()
    );
    db.close();
    return data;
  });
}

test('off-palette choices preview and save each result locally, including a worker tile boundary', async (t) => {
  const page = await extension(t, { width: 320, height: 568 });
  await page.evaluate(() => {
    window.converterCalls = [];
    window.open = (...args) => window.converterCalls.push(args);
  });
  const buffer = await png(page, 2, 1, 'red', [[1, 0, 'black']]);
  const picker = page.locator('#bm-import-colors');
  const input = page.locator('#bm-input-file-template');
  for (const [mode, palette] of [
    ['nearest', { '237,28,36': 1, '0,0,0': 1 }],
    ['transparent', { '0,0,0': 1 }],
    ['original', { '255,0,0': 1, '0,0,0': 1 }],
  ]) {
    await tab(page, 'Templates');
    await input.setInputFiles({ name: mode + '.png', buffer, mimeType: 'image/png' });
    await picker.waitFor();
    assert.match(await picker.locator('legend').innerText(), /Wplace palette · 1/);
    assert.equal(await picker.getByRole('radio').count(), 3);
    assert.ok(await picker.getByRole('radio', { name: 'Closest color' }).isChecked());
    assert.equal(await picker.locator('img[src^="data:image/png"]').count(), 3);
    assert.ok(await picker.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    if (mode === 'nearest') {
      assert.deepEqual(await page.evaluate(() => window.converterCalls), []);
      await picker.locator('#bm-button-convert').click();
      assert.deepEqual(await page.evaluate(() => window.converterCalls), [
        ['https://pepoafonso.github.io/color_converter_wplace/', '_blank', 'noopener noreferrer'],
      ]);
    } else {
      await picker.locator(`input[value="${mode}"]`).check();
    }
    if (mode === 'original') assert.match(await picker.getByRole('status').innerText(), /100%/);
    const thumbnail = await picker.locator('label:has(input:checked) img').getAttribute('src');
    for (const [i, n] of [7, 8, 999, 999].entries())
      await page.locator('#bm-contain-inputs input').nth(i).fill(String(n));
    await page.locator('#bm-button-create').click();
    await page.locator('#bm-button-create').waitFor({ state: 'hidden' });
    const saved = (await records(page)).at(-1);
    assert.equal(saved.displayName, mode);
    assert.equal(saved.thumbnail, thumbnail);
    assert.deepEqual(saved.colorPalette, palette);
    assert.equal(saved.transparentPixelCount, Number(mode === 'transparent'));
  }
});

test('changing or cancelling the image discards pending checks and resets color choices', async (t) => {
  const page = await extension(t);
  const buffer = await png(page, 1, 1, 'red');
  const supported = await png(page, 1, 1, 'black');
  await tab(page, 'Templates');
  await page.evaluate(() => {
    const decode = window.createImageBitmap.bind(window);
    window.createImageBitmap = async (source, ...args) => {
      const bitmap = await decode(source, ...args);
      if (source.name === 'slow.png') {
        window.slowBitmap = bitmap;
        await new Promise((resolve) => {
          window.resumeDecode = resolve;
        });
      }
      return bitmap;
    };
  });
  const input = page.locator('#bm-input-file-template');
  const create = page.locator('#bm-button-create');
  const picker = page.locator('#bm-import-colors');
  const choose = (name, image = buffer) =>
    input.setInputFiles({ name, buffer: image, mimeType: 'image/png' });
  await choose('slow.png');
  await page.waitForFunction(() => !!window.resumeDecode);
  assert.ok(await create.isDisabled());
  await choose('supported.png', supported);
  await page.locator('#bm-button-create:enabled').waitFor();
  await page.evaluate(() => window.resumeDecode());
  await page.waitForFunction(() => window.slowBitmap.width === 0);
  assert.equal(await picker.count(), 0);
  await choose('red.png');
  await picker.getByRole('radio', { name: 'Transparent' }).check();
  assert.match(await picker.getByRole('status').innerText(), /nothing to paint/);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.locator('#bm-button-upload').waitFor();
  await choose('red.png');
  await picker.waitFor();
  assert.ok(await picker.getByRole('radio', { name: 'Closest color' }).isChecked());
  assert.deepEqual(await records(page), []);
});

test('the four corners of a template land on the correct tiles and #deface is not paint', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await upload(
    page,
    await png(page, 2, 2, null, [
      [0, 0, 'black'],
      [1, 0, 'white'],
      [0, 1, '#deface'],
    ]),
    [1, 2, 999, 999]
  );
  const [template] = await records(page);
  assert.deepEqual(
    [
      template.imageWidth,
      template.imageHeight,
      template.pixelCount,
      template.validPixelCount,
      template.transparentPixelCount,
    ],
    [2, 2, 4, 3, 1]
  );
  assert.deepEqual(template.colorPalette, { '0,0,0': 1, '255,255,255': 1 });
  assert.match(template.thumbnail, /^data:image\/png;base64,/);
  assert.deepEqual(
    (
      await tile(page, 1, 2, [
        [2998, 2998],
        [2997, 2997],
      ])
    ).samples,
    [
      [0, 0, 0, 255],
      [0, 0, 0, 0],
    ]
  );
  assert.deepEqual((await tile(page, 2, 2, [[1, 2998]])).samples, [[255, 255, 255, 255]]);
  assert.deepEqual(
    (
      await tile(page, 1, 3, [
        [2997, 0],
        [2998, 0],
        [2998, 1],
      ])
    ).samples,
    [
      [0, 0, 0, 32],
      [0, 0, 0, 0],
      [0, 0, 0, 32],
    ]
  );
  assert.deepEqual((await tile(page, 2, 3, [[1, 1]])).samples, [[0, 0, 0, 0]]);
  assert.match(await page.locator('#bm-mini-tracker').innerText(), /0 \/ 2 pixels/);
});

test('confirming a duplicate reuses its order while cancellation or failure keeps the previous image', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await upload(page, await png(page, 2, 1, 'black'), [10, 11, 0, 0]);
  await upload(page, await png(page, 1, 1, 'white'), [5, 6, 0, 0], 'other.png');
  const before = await records(page);
  const buffer = await png(page, 2, 1, 'white');
  await tab(page, 'Templates');
  await page
    .locator('#bm-input-file-template')
    .setInputFiles({ name: 'fixture.png', buffer, mimeType: 'image/png' });
  for (const [i, n] of [15, 16, 999, 0].entries())
    await page.locator('#bm-contain-inputs input').nth(i).fill(String(n));
  const click = async (accept) => {
    page.once('dialog', (d) => (accept ? d.accept() : d.dismiss()));
    await page.locator('#bm-button-create').click();
    await page.locator('#bm-button-create[aria-busy="false"]').waitFor({ state: 'attached' });
  };
  await click(false);
  assert.deepEqual(await records(page), before);
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args) {
      if (this.name === 'template-tiles') {
        IDBObjectStore.prototype.add = add;
        throw new Error('replacement failure');
      }
      return add.apply(this, args);
    };
  });
  await click(true);
  assert.match(await page.locator('#bm-error-notice [role="alert"]').innerText(), /replacement failure/);
  assert.deepEqual(await records(page), before);
  assert.deepEqual((await tile(page, 10, 11, [[1, 1]])).samples, [[0, 0, 0, 255]]);
  await click(true);
  const after = await records(page);
  assert.equal(after.length, 2);
  assert.equal(after[0].sortID, before[0].sortID);
  assert.deepEqual(after[1], before[1]);
  assert.deepEqual(after[0].coords, [15, 16, 999, 0]);
  await page.reload();
  assert.equal((await tile(page, 10, 11)).width, 1000);
  assert.deepEqual((await tile(page, 16, 16, [[1, 1]])).samples, [[255, 255, 255, 255]]);
});

test('fractional coordinates and images beyond the map edge do not create broken tiles', async (t) => {
  const page = await extension(t);
  const buffer = await png(page, 2, 1, 'black');
  await tab(page, 'Templates');
  await page
    .locator('#bm-input-file-template')
    .setInputFiles({ name: 'bounds.png', buffer, mimeType: 'image/png' });
  for (const [i, n] of [2047, 2047, 0.5, 999].entries())
    await page.locator('#bm-contain-inputs input').nth(i).fill(String(n));
  await page.locator('#bm-button-create').click();
  assert.match(await page.locator('#bm-error-notice [role="alert"]').innerText(), /whole tile/);
  await page.getByRole('button', { name: 'Dismiss error' }).click();
  assert.equal(await page.locator('#bm-error-notice').count(), 0);
  await page.locator('#bm-input-px').fill('999');
  await page.locator('#bm-button-create').click();
  await page.locator('#bm-button-create[aria-busy="false"]').waitFor({ state: 'attached' });
  assert.match(await page.locator('#bm-error-notice [role="alert"]').innerText(), /edge of the map/);
  assert.deepEqual(await records(page), []);
});

test('all accepted raster types decode into locally generated PNG thumbnails', async (t) => {
  const page = await extension(t);
  const [jpeg, webp] = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 1;
    c.getContext('2d').fillRect(0, 0, 2, 1);
    return ['image/jpeg', 'image/webp'].map((type) => c.toDataURL(type).split(',')[1]);
  });
  const bmp = Buffer.alloc(58);
  bmp.write('BM');
  for (const [offset, n] of [
    [2, 58],
    [10, 54],
    [14, 40],
    [18, 1],
    [22, 1],
    [34, 4],
  ])
    bmp.writeUInt32LE(n, offset);
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(24, 28);
  const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64');
  for (const [format, buffer] of Object.entries({
    bmp,
    gif,
    jpeg: Buffer.from(jpeg, 'base64'),
    webp: Buffer.from(webp, 'base64'),
    png: await png(page, 1, 1, 'white'),
  })) {
    const name = format + '.' + format;
    await tab(page, 'Templates');
    await page
      .locator('#bm-input-file-template')
      .setInputFiles({ name, buffer, mimeType: 'image/' + format });
    for (const input of await page.locator('#bm-contain-inputs input').all()) await input.fill('0');
    await page.locator('#bm-button-create').click();
    await page.locator('#bm-button-create[aria-busy="false"]').waitFor({ state: 'attached' });
    assert.match((await records(page)).at(-1)?.thumbnail ?? '', /^data:image\/png;base64,/, format);
  }
  assert.deepEqual(
    (await records(page)).map((t) => t.displayName),
    ['bmp', 'gif', 'jpeg', 'webp', 'png']
  );
});

test('generation workers store indexed tiles and PNG fallbacks but cache only lossless WebGL tiles', async (t) => {
  const page = await extension(t);
  await page.evaluate(() => chrome.storage.sync.set({ mmTemplateRenderer: 'webgl' }));
  await page.reload();
  await page.locator('#bm-overlay').waitFor();
  await page.evaluate(() => {
    const trace = (window.generation = { started: 0, stopped: 0, encoded: 0 });
    window.Worker = class extends window.Worker {
      constructor(url, options) {
        super(url, options);
        if (options?.name !== 'marukyu-generation') return;
        trace.started++;
        this.addEventListener('message', ({ data }) => {
          if (data?.blob instanceof Blob) trace.encoded++;
        });
        this.terminate = () => {
          trace.stopped++;
          super.terminate();
        };
      }
    };
  });
  const file = await png(page, 1000, 1000, null, [
    [499, 499, 'black'],
    [500, 499, '#deface'],
    [499, 500, 'rgba(255,0,0,0.5)'],
    [500, 500, 'white'],
  ]);
  await upload(page, file, [1, 2, 500, 500]);
  const { started, stopped, encoded } = await page.evaluate(() => window.generation);
  assert.ok(started >= 1 && started <= 2);
  assert.equal(stopped, started);
  assert.equal(encoded, 4);
  const [art] = await records(page);
  assert.equal(art.validPixelCount, 4);
  assert.equal(art.transparentPixelCount, 999996);
  assert.deepEqual(Object.entries(art.colorPalette), [
    ['0,0,0', 1],
    ['255,0,0', 1],
    ['255,255,255', 1],
  ]);
  const stored = await page.evaluate(async () => {
    const query = (r) => new Promise((resolve, reject) => {
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const db = await query(indexedDB.open('marukyu-marble'));
    const tx = db.transaction(['template-tiles', 'library-state']);
    const [tiles, keys] = await Promise.all([
      query(tx.objectStore('template-tiles').getAll()),
      query(tx.objectStore('library-state').getAllKeys()),
    ]);
    db.close();
    return {
      types: tiles.map(({ blob }) => blob.type),
      cached: keys.filter((k) => k[0] === 'indexed-textures').map((k) => k[2]),
    };
  });
  assert.deepEqual(stored.types, [
    'application/x-marukyu-indexed', 'image/png', 'image/png', 'application/x-marukyu-indexed',
  ]);
  assert.deepEqual(stored.cached, ['0001,0002,500,500', '0002,0003,000,000']);
});
