// SPDX-License-Identifier: MPL-2.0
import { openTools, openUsedColors } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, mockTiles, png, tile, upload } from '../extension.mjs';
import { installCanvasMap } from '../canvas-map.mjs';
import { trackProgressWorker } from '../progress-worker.mjs';
import { trackTemplateDecodes } from '../worker-decodes.mjs';

const coords = [1024, 1024, 2, 3];

async function configured(t, extra = {}) {
  const page = await extension(t);
  await page.evaluate(
    (extra) =>
      chrome.storage.sync.set({
        mmErrorMapEnabled: true,
        mmEnhanceWrongColors: true,
        ...extra,
      }),
    extra
  );
  await page.reload();
  await page.locator('#bm-overlay').waitFor();
  await page.evaluate(trackProgressWorker);
  return page;
}

// Blend the visible overlay sources in MapLibre order over a local copy of
// the unmodified server tile, then compare against the legacy raster path.
async function composite(page, board, width, height) {
  return page.evaluate(
    async ({ encoded, width, height }) => {
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      const data = Uint8Array.from(atob(encoded), (ch) => ch.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([data], { type: 'image/png' }));
      ctx.drawImage(bitmap, 0, 0, 3000, 3000);
      bitmap.close();
      const map = window.mmmap;
      for (const { source } of map.getStyle().layers) {
        const raster = map.getSource(source);
        if (!raster?.canvas) continue;
        // Include cropped continuations. Convert the source's north-west
        // corner to subpixels relative to the fixture's (1024, 1024) origin.
        const [lng, lat] = raster.coordinates[0];
        const scale = 2048 * 3000;
        const x = Math.round((lng * scale) / 360);
        const y = Math.round(
          (-Math.asinh(Math.tan((lat * Math.PI) / 180)) * scale) / (2 * Math.PI)
        );
        ctx.drawImage(raster.canvas, x, y);
      }
      return [...ctx.getImageData(0, 0, width, height).data];
    },
    { encoded: board.toString('base64'), width, height }
  );
}

test('overlaps, hidden colors, wrong and missing crosshairs and error priorities match the raster', async (t) => {
  const page = await configured(t, {
    mmCrosshairColor: { rgb: [91, 193, 231], alpha: 128 },
    mmCrosshairEnhancedSize: true,
    mmCrosshairRadius: 12,
    mmCrosshairBorder: true,
    mmShowUnpaintedAsWrong: true,
  });
  const board = await png(page, 1000, 1000, null, [
    [3, 4, 'black'],
    [4, 4, 'white'],
    [5, 4, 'black'],
    [9, 4, 'white'],
  ]);
  await mockTiles(page, board);
  await upload(
    page,
    await png(page, 10, 3, null, [
      [1, 1, 'black'],
      [2, 1, 'black'],
      [3, 1, 'black'],
      [5, 1, 'black'],
      [6, 1, '#deface'],
      [7, 1, 'white'],
      [8, 1, 'rgba(0,0,0,0.7)'],
    ]),
    coords
  );
  await upload(
    page,
    await png(page, 7, 2, null, [
      [0, 0, 'white'],
      [2, 0, 'black'],
      [4, 0, 'rgba(0,0,0,0.5)'],
    ]),
    [1024, 1024, 5, 4],
    'upper.png'
  );
  await page.locator('#bm-button-color-filter').click();
  await page.locator('[id="enhanced-0,0,0"]').check();
  const white = page.getByRole('button', { name: 'Show White', exact: true });
  await white.locator('..').getByText('On hold due to overlap').waitFor();
  await white.click();
  const width = 39,
    height = 21;
  const points = Array.from({ length: width * height }, (_, i) => [
    i % width,
    Math.floor(i / width),
  ]);
  const legacy = await tile(page, 1024, 1024, points);
  assert.equal(legacy.width, 3000);
  const tracker = page.locator('#bm-mini-tracker');
  const progress = await tracker.innerText();
  await page.evaluate(installCanvasMap);
  await page.waitForFunction(() => window.mmmap.canvases().length > 0);
  const raw = await tile(page, 1024, 1024, [
    [4, 4],
    [7, 4],
  ]);
  assert.deepEqual(raw, {
    width: 1000,
    samples: [
      [255, 255, 255, 255],
      [0, 0, 0, 0],
    ],
  });
  await page.waitForFunction(() => window.progressWorker.results.length === 1);
  await page.waitForFunction(() =>
    window.mmmap.canvases().some(({ canvas }) => canvas.width < 3000 && canvas.height < 3000)
  );
  const observed = await composite(page, board, width, height);
  const expected = legacy.samples.flat();
  for (let i = 0; i < observed.length; i++) {
    // Transparent surfaces can round premultiplied colors once per layer.
    assert.ok(
      Math.abs(observed[i] - expected[i]) <= 2,
      `byte ${i}: ${observed[i]} vs ${expected[i]}`
    );
  }
  assert.equal(await tracker.innerText(), progress);
  assert.deepEqual(await page.evaluate(() => window.mmmap.refreshes), ['pixel-art-layer']);
});

test('dynamic overlays track new boards and replay after leaving the viewport', async (t) => {
  const page = await configured(t);
  let board = await png(page, 1000, 1000, 'white');
  await mockTiles(page, () => board);
  await page.evaluate(installCanvasMap);
  await upload(page, await png(page, 1, 1, 'black'), coords);
  const color = async (channel) =>
    page.waitForFunction(
      (channel) =>
        window.mmmap.canvases().some(({ canvas }) => {
          const data = canvas.getContext('2d').getImageData(6, 9, 1, 1).data;
          return data[channel] > 90 && data[3] > 100;
        }),
      channel
    );
  await tile(page, 1024, 1024);
  await color(0);
  const map = async (zoom) =>
    page.evaluate((zoom) => {
      window.mmmap.zoom = zoom;
      window.mmmap.fire('moveend');
    }, zoom);
  await map(9);
  await page.waitForFunction(() => !window.mmmap.canvases().length);
  await map(14);
  await color(0);
  board = await png(page, 1000, 1000, 'black');
  await tile(page, 1024, 1024);
  await color(1);
  await page.locator('#bm-mini-tracker').getByText('1 / 1 pixels').waitFor();
  assert.deepEqual(await page.evaluate(() => window.mmmap.refreshes), []);
});

test('cropped updates match a fresh decode through long crosshairs, missing markers and transparency', async (t) => {
  const settings = {
    mmCrosshairEnhancedSize: true,
    mmCrosshairRadius: 12,
    mmCrosshairColor: { rgb: [33, 199, 116], alpha: 143 },
    mmCrosshairBorder: true,
    mmShowUnpaintedAsWrong: true,
  };
  const page = await configured(t, settings);
  // Large enough to take the indexed-color path, with two black alphas.
  const template = await png(page, 65, 71, null, [
    [0, 0, 'black'],
    [8, 2, 'black'],
    [12, 2, 'black'],
    [17, 2, 'rgba(0,0,0,0.5)'],
    [64, 70, 'white'],
  ]);
  let board;
  await mockTiles(page, () => board);
  await page.evaluate(installCanvasMap);
  await upload(page, template, coords);
  await openUsedColors(page);
  await page.locator('#bm-color-list').getByRole('checkbox').first().check();
  await page.waitForFunction(() => window.mmmap.canvases().length === 1);
  const capture = async (index) => {
    await tile(page, 1024, 1024);
    await page.waitForFunction((i) => window.progressWorker.results.length > i, index);
    return page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      const ctx = window.mmmap.canvases()[0].canvas.getContext('2d');
      return {
        stats: window.progressWorker.results.at(-1),
        rgba: [...ctx.getImageData(0, 0, 204, 39).data, ...ctx.getImageData(0, 196, 204, 30).data],
      };
    });
  };
  const left = [10, 5, 'white'];
  const boards = [
    [left, [14, 5, 'white']],
    [left, [14, 5, 'black']],
    [left],
    [left, [13, 5, 'white']],
    [left, [13, 5, 'red']],
    [left, [66, 73, 'white']],
    [left, [66, 73, 'white'], [2, 3, 'black']],
    [],
  ];
  const images = [];
  const cached = [];
  for (const [i, pixels] of boards.entries()) {
    board = await png(page, 1000, 1000, null, pixels);
    images.push(board);
    cached.push(await capture(i));
  }
  const bytes = await page.evaluate(() => window.progressWorker.patchBytes);
  assert.ok(bytes[1] > 0 && bytes[1] < 65 * 71 * 36);
  assert.equal(bytes[4], 0, 'unchanged classifications do not require another texture upload');
  assert.equal(await page.evaluate(() => window.progressWorker.patchCounts[5]), 4);

  // Reload the same stored template without the worker cache and replay identical PNGs.
  await page.evaluate(() => chrome.storage.sync.set({ mmSmartCacheEnabled: false }));
  await page.reload();
  await page.locator('#bm-overlay').waitFor();
  await page.evaluate(trackProgressWorker);
  await page.evaluate(installCanvasMap);
  await page.waitForFunction(() => window.mmmap.canvases().length === 1);
  for (const [i, image] of images.entries()) {
    board = image;
    assert.deepEqual(cached[i], await capture(i), 'board ' + i);
  }
  assert.ok(await page.evaluate(() => window.progressWorker.patchBytes.every((n) => n > 0)));
});

test('overlaps reuse regular dots while preserving noncentral checkerboard pixels', async (t) => {
  const page = await configured(t);
  let board = await png(page, 1000, 1000, 'white');
  await mockTiles(page, () => board);
  await page.evaluate(installCanvasMap);
  await upload(page, await png(page, 4, 2, 'black'), coords);
  await upload(page, await png(page, 7, 1, null, [[6, 0, '#deface']]), coords, 'marker.png');
  await page.waitForFunction(() => window.mmmap.canvases().length === 1);
  await tile(page, 1024, 1024);
  await page.waitForFunction(() => window.progressWorker.results.length === 1);
  const worker = await trackTemplateDecodes(page);
  board = await png(page, 1000, 1000, 'black');
  await tile(page, 1024, 1024);
  await page.waitForFunction(() => window.progressWorker.results[1]?.some((s) => s.painted === 8));
  assert.deepEqual(await worker.evaluate(() => self.widths), [1000, 21]);
  assert.deepEqual(await worker.evaluate(() => self.indexedWidths), []);
  const alphas = await page.evaluate(() => {
    const ctx = window.mmmap.canvases()[0].canvas.getContext('2d');
    return [...ctx.getImageData(24, 9, 3, 3).data].filter((_, i) => i % 4 === 3);
  });
  assert.deepEqual(alphas, [32, 0, 32, 0, 32, 0, 32, 0, 32]);
});

test('dropping a warm worker reply forces a full repair before the next partial update', async (t) => {
  const page = await configured(t);
  let board = await png(page, 1000, 1000, 'white');
  await mockTiles(page, () => board);
  await page.evaluate(installCanvasMap);
  await upload(page, await png(page, 20, 1, 'black'), coords);
  const read = () => tile(page, 1024, 1024);
  await read();
  await page.waitForFunction(() => window.progressWorker.results.length === 1);
  await page.evaluate(() => {
    window.progressWorker.holdNext = true;
  });
  board = await png(page, 1000, 1000, 'white', [[2, 3, 'black']]);
  await read();
  await page.waitForFunction(() => !!window.progressWorker.release);
  board = await png(page, 1000, 1000, 'white', [
    [2, 3, 'black'],
    [21, 3, 'black'],
  ]);
  await read();
  await page.evaluate(() => window.progressWorker.release());
  await page.locator('#bm-mini-tracker').getByText('2 / 20 pixels').waitFor();
  const green = await page.evaluate(() => {
    const ctx = window.mmmap.canvases()[0].canvas.getContext('2d');
    return [6, 63].map((x) => ctx.getImageData(x, 9, 1, 1).data[1]);
  });
  assert.ok(green.every((value) => value > 100));
});

test('blocking the worker preserves independent diagnostics and the original response', async (t) => {
  const page = await configured(t);
  await page.evaluate(installCanvasMap);
  await page.evaluate(() => {
    const policy = document.createElement('meta');
    policy.httpEquiv = 'Content-Security-Policy';
    policy.content = "worker-src 'none'";
    document.head.append(policy);
  });
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await upload(page, await png(page, 1, 1, 'black'), coords);
  assert.equal((await tile(page, 1024, 1024)).width, 1000);
  await page.waitForFunction(() =>
    window.mmmap
      .canvases()
      .some(({ canvas }) => canvas.getContext('2d').getImageData(6, 9, 1, 1).data[0] === 255)
  );
  assert.equal(await page.evaluate(() => window.progressWorker.results.length), 0);
});

test('a late result cannot revive old marks and pause freezes all visible effects', async (t) => {
  const page = await configured(t);
  await page.evaluate(installCanvasMap);
  await upload(page, await png(page, 3, 1, 'black'), coords);
  await openUsedColors(page);
  await page.locator('#bm-color-list').getByRole('checkbox').check();
  let board = await png(page, 1000, 1000, null, [
    [2, 3, 'white'],
    [3, 3, 'black'],
  ]);
  await mockTiles(page, () => board);
  const read = () => tile(page, 1024, 1024);
  await page.evaluate(() => {
    window.progressWorker.holdNext = true;
  });
  await read();
  await page.waitForFunction(() => !!window.progressWorker.release);
  board = await png(page, 1000, 1000, null, [
    [2, 3, 'black'],
    [3, 3, 'white'],
  ]);
  await read();
  await page.evaluate(() => window.progressWorker.release());
  await page.waitForFunction(() =>
    window.mmmap
      .canvases()
      .some(({ canvas }) => canvas.getContext('2d').getImageData(6, 9, 1, 1).data[1] > 70)
  );
  const capture = () =>
    page.evaluate(() =>
      window.mmmap.canvases().map(({ canvas, animate }) => {
        const ctx = canvas.getContext('2d');
        return [animate, ...ctx.getImageData(6, 9, 9, 3).data];
      })
    );
  const snapshot = await capture();
  assert.equal(snapshot.length, 1);
  assert.ok(snapshot.every((row) => row[0] === false));
  await openTools(page);
  const pause = page.locator('#bm-button-pause-tiles');
  await pause.click();
  board = await png(page, 1000, 1000, 'black');
  await read();
  assert.deepEqual(await capture(), snapshot);
  await pause.click();
  await read();
  await page.locator('#bm-mini-tracker').getByText('3 / 3 pixels').waitFor();
  await page.waitForFunction(() =>
    window.mmmap
      .canvases()
      .some(({ canvas }) => canvas.getContext('2d').getImageData(9, 9, 1, 1).data[1] > 70)
  );
  assert.notDeepEqual(await capture(), snapshot);
  await page.evaluate(() => window.mmmap.fire('remove'));
  assert.equal(await page.evaluate(() => window.mmmap.canvases().length), 0);
});

test('offscreen tiles count without transferring patches and replay on first visibility', async (t) => {
  const page = await configured(t);
  await page.evaluate(installCanvasMap);
  await page.evaluate(() => {
    window.mmmap.zoom = 9;
    window.mmmap.fire('moveend');
  });
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await upload(page, await png(page, 1, 1, 'black'), coords);
  await tile(page, 1024, 1024);
  await page.locator('#bm-mini-tracker').getByText('0 / 1 pixels').waitFor();
  await page.waitForFunction(() => window.progressWorker.patchCounts.length > 0);
  assert.deepEqual(await page.evaluate(() => window.progressWorker.patchCounts), [0]);
  await page.evaluate(() => {
    window.mmmap.zoom = 14;
    window.mmmap.fire('moveend');
  });
  await page.waitForFunction(() => window.progressWorker.patchCounts[1] > 0);
  await page.waitForFunction(() =>
    window.mmmap
      .canvases()
      .some(({ canvas }) => canvas.getContext('2d').getImageData(6, 9, 1, 1).data[0] === 255)
  );
  assert.deepEqual(await page.evaluate(() => window.mmmap.refreshes), []);
});

test('only a changed board tile uploads a new texture when diagnostics are enabled', async (t) => {
  const page = await configured(t);
  const white = await png(page, 1000, 1000, 'white');
  let right = white;
  await mockTiles(page, (url) => (url.endsWith('/1024/1024.png') ? right : white));
  await page.evaluate(installCanvasMap);
  await upload(page, await png(page, 2, 1, 'black'), [1023, 1024, 999, 0]);
  await page.waitForFunction(() => window.mmmap.canvases().length === 2);
  await page.evaluate(() => {
    window.paints = [0, 0];
    window.surfaces = [1023, 1024].map((x, i) => {
      const source = window.mmmap.getSource(`mm-template-${x}-1024`);
      source.pause = () => window.paints[i]++;
      return source.canvas;
    });
  });
  const reload = async () => {
    for (const x of [1023, 1024]) assert.equal((await tile(page, x, 1024)).width, 1000);
  };
  await reload();
  await page.waitForFunction(() => window.paints.every((n) => n === 1));
  right = await png(page, 1000, 1000, 'white', [[0, 0, 'black']]);
  await reload();
  await page.locator('#bm-mini-tracker').getByText('1 / 2 pixels').waitFor();
  await reload();
  await page.locator('#bm-button-settings-direct').click();
  await page.locator('#bm-cache-stats').getByText('Session hits 3', { exact: false }).waitFor();
  const state = await page.evaluate(() => {
    const [left, right] = window.surfaces;
    const corner = (canvas, x) => canvas.getContext('2d').getImageData(x, 0, 1, 1).data;
    return {
      uploads: window.paints,
      jobs: window.progressWorker.sent,
      retained: window.mmmap.canvases().every(({ canvas }) => window.surfaces.includes(canvas)),
      wrong: corner(left, 2997)[0] === 255,
      correct: corner(right, 0)[1] > 100,
    };
  });
  assert.deepEqual(state, { uploads: [1, 2], jobs: 3, retained: true, wrong: true, correct: true });
});

test('scattered template repairs match complete overlays across 32-pixel boundaries', async (t) => {
  const page = await configured(t, {
    mmCrosshairEnhancedSize: true,
    mmCrosshairRadius: 32,
    mmCrosshairBorder: true,
  });
  await page.evaluate(installCanvasMap);
  let board;
  await mockTiles(page, () => board);
  const first = await png(page, 83, 74, null, [
    [0, 0, 'black'],
    [48, 2, 'black'],
    [49, 2, 'black'],
    [55, 2, 'black'],
    [82, 73, 'black'],
  ]);
  await upload(page, first, [1024, 1024, 15, 30]);
  await upload(page, await png(page, 36, 21, 'black'), [1024, 1024, 99, 63], 'neighbor.png');
  const images = [];
  for (const pixels of [
    [
      [63, 32, 'white'],
      [64, 32, 'white'],
    ],
    [
      [63, 32, 'black'],
      [64, 32, 'white'],
    ],
    [
      [63, 32, 'black'],
      [64, 32, 'white'],
      [777, 777, 'white'],
    ],
    [
      [63, 32, 'white'],
      [100, 65, 'black'],
    ],
  ])
    images.push(await png(page, 1000, 1000, null, pixels));

  async function replay() {
    await page.waitForFunction(() => window.mmmap.canvases().length === 1);
    const frames = [];
    for (const [i, image] of images.entries()) {
      board = image;
      await tile(page, 1024, 1024);
      await page.waitForFunction((i) => window.progressWorker.results.length > i, i);
      frames.push(
        await page.evaluate(async () => {
          await new Promise(requestAnimationFrame);
          const ctx = window.mmmap.canvases()[0].canvas.getContext('2d');
          const pixels = ctx.getImageData(0, 0, 420, 330).data;
          const hash = await crypto.subtle.digest('SHA-256', pixels);
          return { pixels: [...new Uint8Array(hash)], stats: window.progressWorker.results.at(-1) };
        })
      );
    }
    return frames;
  }
  const cached = await replay();
  const lengths = await page.evaluate(() => window.progressWorker.patchBytes);
  assert.ok(lengths[1] > 0 && lengths[1] < lengths[0]);
  assert.equal(lengths[2], 0);
  assert.notDeepEqual(cached[0].pixels, cached[1].pixels);
  assert.deepEqual(cached[1], cached[2]);
  await page.evaluate(() => chrome.storage.sync.set({ mmSmartCacheEnabled: false }));
  await page.reload();
  await page.locator('#bm-overlay').waitFor();
  await page.evaluate(trackProgressWorker);
  await page.evaluate(installCanvasMap);
  assert.deepEqual(await replay(), cached);
  assert.ok(await page.evaluate(() => window.progressWorker.patchBytes.every((n) => n > 0)));
});
