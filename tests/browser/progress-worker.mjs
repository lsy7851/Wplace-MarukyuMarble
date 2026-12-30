// SPDX-License-Identifier: MPL-2.0
import { openTools } from '../workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, mockTiles, png, tile, upload } from '../extension.mjs';
import { installCanvasMap } from '../canvas-map.mjs';
import { trackProgressWorker } from '../progress-worker.mjs';
import { trackTemplateDecodes } from '../worker-decodes.mjs';

const coords = [1024, 1024, 0, 0];

async function fixture(t, errors = false) {
  const page = await extension(t);
  if (errors) {
    await page.evaluate(() =>
      chrome.storage.sync.set({ mmErrorMapEnabled: true, mmEnhanceWrongColors: false })
    );
    await page.reload();
    await page.locator('#bm-overlay').waitFor();
  }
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
  // The combined tracker excludes the two targets that disagree at x=0.
  // Both original layers must still have independent statistics.
  await progress('1 / 3 pixels');
  await page.waitForFunction(() => window.progressWorker.results.length === 1);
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
  await progress('2 / 3 pixels');
  await page.waitForFunction(() => window.progressWorker.results.length === 2);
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
  await page.getByText('Save and close').click();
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

test('the worker reuses template pixels only when smart caching is enabled', async (t) => {
  const { page, read, setBoard, progress } = await fixture(t);
  const black = await png(page, 1000, 1000, 'black');
  const white = await png(page, 1000, 1000, 'white');
  await upload(page, await png(page, 1, 1, 'white'), coords);
  await read();
  await progress('1 / 1 pixels');
  const worker = await trackTemplateDecodes(page);
  setBoard(black);
  await read();
  await progress('0 / 1 pixels');
  assert.deepEqual(await worker.evaluate(() => self.widths), [1000]);
  assert.deepEqual(await worker.evaluate(() => self.indexedWidths), []);

  await page.locator('#bm-button-settings-direct').click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await page.locator('#bm-cache-toggle').getByText('OFF').click();
  await settings.getByText('Save and close').click();
  await settings.waitFor({ state: 'hidden' });
  setBoard(white);
  await read();
  await progress('1 / 1 pixels');
  setBoard(black);
  await read();
  await progress('0 / 1 pixels');
  assert.deepEqual(await worker.evaluate(() => self.widths), [1000, 1000, 1000]);
  assert.deepEqual(await worker.evaluate(() => self.indexedWidths), [1, 1]);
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
  await openTools(page);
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
  await upload(page, await png(page, 1, 1, 'white'), coords);
  await page.evaluate(() => {
    window.progressWorker.holdNext = true;
  });
  await read();
  await page.waitForFunction(() => !!window.progressWorker.release);
  // Playwright's simulated clock affects every page in the shared context.
  // Wait for the real 10s worker deadline on this page only.
  await page.locator('#bm-mini-tracker').getByText('1 / 1 pixels').waitFor({ timeout: 15000 });
  assert.equal(await page.evaluate(() => window.progressWorker.stopped), 1);
  setBoard(await png(page, 1000, 1000, 'black'));
  await read();
  await progress('0 / 1 pixels');
  assert.equal(await page.evaluate(() => window.progressWorker.started), 1);
});

test('a four-way template uses a helper only while distinct boards overlap', async (t) => {
  const { page, read, setBoard, progress } = await fixture(t, true);
  await upload(page, await png(page, 100, 200, 'black'), [1023, 1023, 950, 900]);
  await page.waitForFunction(() => window.mmmap.canvases().length === 4);
  setBoard(await png(page, 1000, 1000, 'black'));
  await page.evaluate(() => {
    window.progressWorker.holdNext = true;
  });
  await read();
  await page.waitForFunction(() => !!window.progressWorker.release);
  assert.equal(await page.evaluate(() => window.progressWorker.started), 1);

  // The other three replies must arrive while the first is still held.
  for (const [x, y] of [
    [1023, 1023],
    [1023, 1024],
    [1024, 1023],
  ]) {
    assert.equal((await tile(page, x, y)).width, 1000);
  }
  await page.waitForFunction(() => window.progressWorker.results.length === 3);
  assert.equal(await page.evaluate(() => window.progressWorker.started), 2);
  await page.evaluate(() => window.progressWorker.release());
  const [total, remaining, final] = await page.evaluate(() =>
    [20000, 19999, 19997].map((n) => n.toLocaleString())
  );
  await progress(`${total} / ${total} pixels`);
  await page.waitForFunction(() => window.progressWorker.stopped === 1, null, { timeout: 15000 });
  const trace = await page.evaluate(() => window.progressWorker);
  assert.deepEqual(
    trace.results.map(([stats]) => stats.painted),
    [5000, 5000, 5000, 5000]
  );
  assert.equal(trace.viewports.at(-1).length, 4);
  assert.deepEqual(trace.adoptions, [{ entries: 3, detached: true }]);

  // The primary can repair a former helper tile without decoding its art.
  const worker = await trackTemplateDecodes(page);
  setBoard(await png(page, 1000, 1000, 'black', [[950, 0, 'white']]));
  await tile(page, 1023, 1024);
  await progress(`${remaining} / ${total} pixels`);
  assert.equal(await page.evaluate(() => window.progressWorker.started), 2);
  assert.equal(await page.evaluate(() => window.progressWorker.patchBytes.at(-1)), 40);
  assert.deepEqual(await worker.evaluate(() => self.widths), [1000]);
  assert.deepEqual(await worker.evaluate(() => self.indexedWidths), []);

  // A second burst reassigns a warm coordinate to a new helper while the
  // primary's measurement is still pending. Both repairs stay incremental.
  await page.evaluate(() => {
    window.progressWorker.holdNext = true;
  });
  setBoard(
    await png(page, 1000, 1000, 'black', [
      [0, 0, 'white'],
      [950, 900, 'white'],
    ])
  );
  await read();
  await page.waitForFunction(() => !!window.progressWorker.release);
  await tile(page, 1023, 1023);
  await page.waitForFunction(() => window.progressWorker.results.length === 6);
  await page.evaluate(() => window.progressWorker.release());
  await progress(`${final} / ${total} pixels`);
  const burst = await page.evaluate(() => window.progressWorker);
  assert.equal(burst.started, 3);
  assert.deepEqual(burst.adoptions[1], { entries: 1, detached: true });
  assert.deepEqual(burst.patchBytes.slice(-2), [40, 40]);
});
