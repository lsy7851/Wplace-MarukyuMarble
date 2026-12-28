// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, mockTiles, png, tile, upload } from './extension.mjs';
import { installCanvasMap } from './canvas-map.mjs';
import { trackProgressWorker } from './progress-worker.mjs';

const coords = [1024, 1024, 0, 0];

async function fixture(t) {
  const page = await extension(t);
  await page.evaluate(trackProgressWorker);
  await page.evaluate(installCanvasMap);
  let board = await png(page, 1000, 1000, 'white');
  await mockTiles(page, () => board);
  return {
    page,
    setBoard: (next) => {
      board = next;
    },
    read: () => tile(page, 1024, 1024),
    progress: (value) => page.locator('#bm-mini-tracker').getByText(value).waitFor(),
  };
}

test('one worker counts original layers, first errors, transparency and cached board changes', async (t) => {
  const { page, read, setBoard, progress } = await fixture(t);
  await upload(
    page,
    await png(page, 5, 1, 'black', [
      [3, 0, '#deface'],
      [4, 0, 'white'],
    ]),
    coords
  );
  await upload(page, await png(page, 1, 1, 'white'), coords, 'top.png');
  await page.waitForFunction(() => window.mmmap.canvases().length === 1);
  assert.equal(await page.evaluate(() => window.progressWorker.started), 0);
  setBoard(
    await png(page, 1000, 1000, null, [
      [0, 0, 'white'],
      [1, 0, 'black'],
    ])
  );
  assert.equal((await read()).width, 1000);
  await progress('2 / 5 pixels');
  const [lower, upper] = await page.evaluate(() => window.progressWorker.results[0]);
  assert.deepEqual(lower.colorBreakdown['0,0,0'], {
    required: 3,
    painted: 1,
    wrong: 1,
    missing: 1,
    firstWrongPixel: [0, 0],
    firstMissingPixel: [2, 0],
  });
  assert.deepEqual(lower.colorBreakdown['255,255,255'].firstMissingPixel, [4, 0]);
  assert.equal(lower.required, 4);
  assert.equal(upper.painted, 1);
  await read();
  await page.locator('#bm-button-settings-direct').click();
  await page.locator('#bm-cache-stats').getByText('Session hits 1', { exact: false }).waitFor();
  setBoard(await png(page, 1000, 1000, 'black'));
  await read();
  await progress('3 / 5 pixels');
  const { started, sent, results } = await page.evaluate(() => window.progressWorker);
  assert.deepEqual([started, sent, results.length], [1, 2, 2]);
});

test('the worker releases samples on pan and cache disable without needing more board jobs', async (t) => {
  const { page, read, progress } = await fixture(t);
  await upload(page, await png(page, 1, 1, 'black'), coords);
  await page.waitForFunction(() => window.mmmap.canvases().length === 1);
  await read();
  await progress('0 / 1 pixels');
  const viewports = () => page.evaluate(() => window.progressWorker.viewports);
  assert.deepEqual(await viewports(), [['1024,1024']]);
  for (const zoom of [9, 14]) {
    await page.evaluate((zoom) => {
      window.mmmap.zoom = zoom;
      window.mmmap.fire('moveend');
    }, zoom);
    await page.waitForFunction(
      (zoom) => window.mmmap.canvases().length === Number(zoom === 14),
      zoom
    );
  }
  assert.deepEqual(await viewports(), [['1024,1024'], [], ['1024,1024']]);
  await page.locator('#bm-button-settings-direct').click();
  await page.locator('#bm-cache-toggle').getByText('OFF').click();
  await page.getByText('Apply Settings').click();
  await page.waitForFunction(() => window.progressWorker.viewports.at(-1).length === 0);
  assert.equal(await page.evaluate(() => window.progressWorker.sent), 1);
});

test('a delayed worker reply cannot replace a newer board or enter the cache', async (t) => {
  const { page, read, setBoard, progress } = await fixture(t);
  await upload(page, await png(page, 1, 1, 'black'), coords);
  await page.evaluate(() => {
    window.progressWorker.holdNext = true;
  });
  await read();
  await page.waitForFunction(() => !!window.progressWorker.release);
  setBoard(await png(page, 1000, 1000, 'black'));
  await read();
  await page.evaluate(() => window.progressWorker.release());
  await progress('1 / 1 pixels');
  await page.locator('#bm-button-settings-direct').click();
  assert.match(await page.locator('#bm-cache-stats').innerText(), /Session hits 0 · misses 1/);
  assert.equal(await page.evaluate(() => window.progressWorker.sent), 2);
});

test('visible observations survive more than 32 other board responses', async (t) => {
  const { page, read, progress } = await fixture(t);
  await upload(page, await png(page, 1, 1, 'white'), coords);
  await page.evaluate(() => {
    window.progressWorker.holdNext = true;
  });
  await read();
  await page.waitForFunction(() => !!window.progressWorker.release);
  await page.evaluate(async () => {
    // Simulate a large viewport without allocating 33 full-size WebGL surfaces.
    await Promise.all(
      Array.from({ length: 33 }, async (_, i) => {
        const res = await fetch(`https://backend.wplace.live/files/s0/tiles/${i}/1024.png`);
        await res.arrayBuffer();
      })
    );
    window.progressWorker.release();
  });
  await progress('1 / 1 pixels');
  assert.equal(await page.evaluate(() => window.progressWorker.sent), 1);
});

test('counts and first destinations are exact beyond the fast palette lookup limit', async (t) => {
  const { page, read, setBoard, progress } = await fixture(t);
  const source = [];
  const board = [];
  for (let i = 0; i < 144; i++) {
    const color = `rgb(${i},9,18)`;
    source.push([i, 0, color], [i, 1, color], [i, 34, color]);
    board.push([i + 13, 23, color], [i + 13, 24, 'white']);
  }
  source.push([144, 0, '#deface'], [144, 1, 'rgba(0,0,0,0.2)']);
  await upload(page, await png(page, 145, 35, null, source), [1024, 1024, 13, 23]);
  setBoard(await png(page, 1000, 1000, null, board));
  await read();
  await progress('144 / 432 pixels');
  const stats = await page.evaluate(() => window.progressWorker.results[0][0]);
  assert.equal(Object.keys(stats.colorBreakdown).length, 144);
  assert.deepEqual([stats.painted, stats.wrong, stats.missing], [144, 144, 144]);
  for (let i = 0; i < 144; i++) {
    assert.deepEqual(stats.colorBreakdown[`${i},9,18`], {
      required: 3,
      painted: 1,
      wrong: 1,
      missing: 1,
      firstWrongPixel: [i + 13, 24],
      firstMissingPixel: [i + 13, 57],
    });
  }
});

test('the worker reuses template pixels only when smart caching is enabled', async (t) => {
  const { page, read, setBoard, progress } = await fixture(t);
  const black = await png(page, 1000, 1000, 'black');
  const white = await png(page, 1000, 1000, 'white');
  await upload(page, await png(page, 1, 1, 'white'), coords);
  await read();
  await progress('1 / 1 pixels');
  const [worker] = page.workers();
  await worker.evaluate(() => {
    const decode = self.createImageBitmap.bind(self);
    self.widths = [];
    self.createImageBitmap = async (...args) => {
      const image = await decode(...args);
      self.widths.push(image.width);
      return image;
    };
  });
  setBoard(black);
  await read();
  await progress('0 / 1 pixels');
  assert.deepEqual(await worker.evaluate(() => self.widths), [1000]);

  await page.locator('#bm-button-settings-direct').click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await page.locator('#bm-cache-toggle').getByText('OFF').click();
  await settings.getByText('Apply Settings').click();
  await settings.waitFor({ state: 'hidden' });
  setBoard(white);
  await read();
  await progress('1 / 1 pixels');
  setBoard(black);
  await read();
  await progress('0 / 1 pixels');
  assert.deepEqual(await worker.evaluate(() => self.widths), [1000, 1000, 3, 1000, 3]);
});

test('editing the library cancels a pending count and pause or map removal releases the worker', async (t) => {
  const { page, read, setBoard, progress } = await fixture(t);
  const dot = await png(page, 1, 1, 'black');
  setBoard(await png(page, 1000, 1000, 'black'));
  await upload(page, dot, coords);
  await page.evaluate(() => {
    window.progressWorker.holdNext = true;
  });
  await read();
  await page.waitForFunction(() => !!window.progressWorker.release);
  await upload(page, dot, [1024, 1024, 1, 0], 'second.png');
  await progress('2 / 2 pixels');
  await page.evaluate(() => window.progressWorker.release());
  assert.equal(await page.evaluate(() => window.progressWorker.stopped), 1);
  const pause = page.locator('#bm-button-pause-tiles');
  await pause.click();
  assert.equal(await page.evaluate(() => window.progressWorker.stopped), 2);
  setBoard(await png(page, 1000, 1000, 'white'));
  await read();
  assert.match(await page.locator('#bm-mini-tracker').innerText(), /2 \/ 2 pixels/);
  await pause.click();
  await read();
  await progress('0 / 2 pixels');
  await page.evaluate(() => window.mmmap.fire('remove'));
  const { started, stopped } = await page.evaluate(() => window.progressWorker);
  assert.deepEqual([started, stopped], [3, 3]);
});

test('a page that blocks workers still updates the tracker without altering the board', async (t) => {
  const { page, read, setBoard, progress } = await fixture(t);
  await upload(page, await png(page, 1, 1, 'black'), coords);
  await page.evaluate(() => {
    window.blocked = 0;
    document.addEventListener('securitypolicyviolation', (event) => {
      if (event.effectiveDirective === 'worker-src') window.blocked++;
    });
    const policy = document.createElement('meta');
    policy.httpEquiv = 'Content-Security-Policy';
    policy.content = "worker-src 'none'";
    document.head.append(policy);
  });
  setBoard(await png(page, 1000, 1000, 'black'));
  assert.equal((await read()).width, 1000);
  await progress('1 / 1 pixels');
  await page.waitForFunction(() => window.blocked > 0);
  const violations = await page.evaluate(() => window.blocked);
  setBoard(await png(page, 1000, 1000, 'white'));
  await read();
  await progress('0 / 1 pixels');
  assert.equal(await page.evaluate(() => window.blocked), violations);
  assert.equal(await page.evaluate(() => window.progressWorker.results.length), 0);
});

test('a stalled worker times out and subsequent boards continue updating', async (t) => {
  const { page, read, setBoard, progress } = await fixture(t);
  await page.clock.install();
  await upload(page, await png(page, 1, 1, 'white'), coords);
  await page.evaluate(() => {
    window.progressWorker.holdNext = true;
  });
  await read();
  await page.waitForFunction(() => !!window.progressWorker.release);
  await page.clock.fastForward(11_000);
  await progress('1 / 1 pixels');
  assert.equal(await page.evaluate(() => window.progressWorker.stopped), 1);
  setBoard(await png(page, 1000, 1000, 'black'));
  await read();
  await progress('0 / 1 pixels');
  assert.equal(await page.evaluate(() => window.progressWorker.started), 1);
});
