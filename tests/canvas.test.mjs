// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, importFile, mockTiles, png, tile, upload } from './extension.mjs';
import { installCanvasMap } from './canvas-map.mjs';

const coords = [1024, 1024, 0, 0];
const black = [0, 0, 0, 255];
const white = [255, 255, 255, 255];

async function setup(t) {
  const page = await extension(t);
  await page.evaluate(installCanvasMap);
  let board = await png(page, 1000, 1000, 'white');
  await mockTiles(page, () => board);
  return {
    page,
    changeBoard: (image) => {
      board = image;
    },
  };
}

function waitForCount(page, count) {
  return page.waitForFunction((n) => window.mmmap.canvases().length === n, count);
}

function progress(page, text) {
  return page.locator('#bm-mini-tracker').getByText(text, { exact: false }).waitFor();
}

function refreshes(page) {
  return page.evaluate(() => window.mmmap.refreshes);
}

test('static layers return the original response and count overlapping dots independently', async (t) => {
  const { page, changeBoard } = await setup(t);
  await tile(page, 1024, 1024);
  await upload(page, await png(page, 2, 1, 'black'), coords);
  await upload(page, await png(page, 1, 1, 'white'), coords, 'upper.png');
  await waitForCount(page, 1);
  await progress(page, '1 / 3 pixels');
  assert.deepEqual(await refreshes(page), []);
  const overlay = await page.evaluate(() => {
    const [source] = window.mmmap.canvases();
    const canvas = (window.originalCanvas = source.canvas);
    const ctx = canvas.getContext('2d');
    const sample = (x) => [...ctx.getImageData(x, 1, 1, 1).data];
    return [
      source.animate,
      canvas.width,
      canvas.height,
      canvas.isConnected,
      sample(0),
      sample(1),
      sample(4),
    ];
  });
  assert.deepEqual(overlay, [false, 3000, 3000, false, [0, 0, 0, 0], white, black]);

  changeBoard(await png(page, 1000, 1000, 'black'));
  const response = await page.evaluate(async () => {
    // Block the extension's clone. MapLibre must be able to read its own body.
    const read = Response.prototype.blob;
    let release;
    const blocked = new Promise((resolve) => {
      release = resolve;
    });
    Response.prototype.blob = async function () {
      await blocked;
      return read.call(this);
    };
    const url = 'https://backend.wplace.live/files/s0/tiles/1024/1024.png';
    try {
      const result = await Promise.race([
        fetch(url).then(async (response) => [
          response.url === url,
          (await response.arrayBuffer()).byteLength > 0,
        ]),
        new Promise((resolve) => setTimeout(() => resolve('blocked'), 1000)),
      ]);
      return result;
    } finally {
      Response.prototype.blob = read;
      release();
    }
  });
  assert.deepEqual(response, [true, true]);
  await progress(page, '2 / 3 pixels');
  assert.ok(await page.evaluate(() => window.mmmap.canvases()[0].canvas === window.originalCanvas));
  assert.deepEqual(await tile(page, 1024, 1024, [[1, 1]]), { width: 1000, samples: [black] });
});

test('hiding, showing and deleting templates use the latest board without reloading the raster', async (t) => {
  const { page, changeBoard } = await setup(t);
  await upload(page, await png(page, 1, 1, 'black'), coords);
  await waitForCount(page, 1);
  await tile(page, 1024, 1024);
  await page.locator('#bm-button-manage').click();
  const dialog = page.getByRole('dialog', { name: 'Manage Templates' });
  await dialog.getByText('Enabled', { exact: true }).click();
  await waitForCount(page, 0);
  changeBoard(await png(page, 1000, 1000, 'black'));
  await tile(page, 1024, 1024);
  await dialog.getByText('Disabled', { exact: true }).click();
  await waitForCount(page, 1);
  await progress(page, '1 / 1 pixels');
  page.once('dialog', (dialog) => dialog.accept());
  await dialog.getByText('Delete All').click();
  await waitForCount(page, 0);
  assert.deepEqual(await refreshes(page), []);
});

test('pause freezes both layers and the board, raw captures bypass it, and resume refreshes', async (t) => {
  const { page, changeBoard } = await setup(t);
  await upload(page, await png(page, 1, 1, 'white'), coords);
  await waitForCount(page, 1);
  await tile(page, 1024, 1024);
  await progress(page, '1 / 1 pixels');
  const toggle = page.locator('#bm-button-pause-tiles');
  await toggle.click();
  changeBoard(await png(page, 1000, 1000, 'black'));
  await upload(page, await png(page, 1, 1, 'black'), [1023, 1024, 999, 0], 'second.png');
  assert.equal(await page.evaluate(() => window.mmmap.canvases().length), 1);
  assert.deepEqual(await tile(page, 1024, 1024, [[1, 1]]), { width: 1000, samples: [white] });
  const raw = await page.evaluate(async () => {
    const response = await fetch(
      'https://backend.wplace.live/files/s0/tiles/1024/1024.png?raw=true'
    );
    const image = await createImageBitmap(await response.blob());
    const ctx = new OffscreenCanvas(1, 1).getContext('2d');
    ctx.drawImage(image, 0, 0);
    image.close();
    return [...ctx.getImageData(0, 0, 1, 1).data];
  });
  assert.deepEqual(raw, black);
  await toggle.click();
  await waitForCount(page, 2);
  assert.deepEqual(await refreshes(page), ['pixel-art-layer']);
  assert.deepEqual(await tile(page, 1024, 1024, [[1, 1]]), { width: 1000, samples: [black] });
});

test('diagnostics and color filters switch to composited tiles and back without duplicate layers', async (t) => {
  const { page } = await setup(t);
  await upload(page, await png(page, 1, 1, 'black'), coords);
  await waitForCount(page, 1);
  const error = page.locator('#bm-button-error-map');
  await error.click();
  await waitForCount(page, 0);
  assert.equal((await tile(page, 1024, 1024)).width, 3000);
  await error.click();
  await waitForCount(page, 1);
  assert.equal((await tile(page, 1024, 1024)).width, 1000);
  await page.locator('#bm-button-color-filter').click();
  const show = page.getByRole('button', { name: 'Show Black', exact: true });
  await show.click();
  await waitForCount(page, 0);
  assert.deepEqual(await tile(page, 1024, 1024, [[1, 1]]), { width: 3000, samples: [white] });
  await show.click();
  await waitForCount(page, 1);
  assert.equal((await tile(page, 1024, 1024)).width, 1000);
  assert.deepEqual(await refreshes(page), Array(4).fill('pixel-art-layer'));
});

test('a failed layer install cleans up its source and switches to the raster renderer', async (t) => {
  const { page } = await setup(t);
  await page.evaluate(() => {
    window.mmmap.addLayer = () => {
      throw new Error('Unsupported layer');
    };
  });
  await upload(page, await png(page, 1, 1, 'black'), coords);
  await page.waitForFunction(() => window.mmmap.refreshes.length > 0);
  await waitForCount(page, 0);
  assert.deepEqual(await tile(page, 1024, 1024, [[1, 1]]), { width: 3000, samples: [black] });
  assert.deepEqual(await refreshes(page), ['pixel-art-layer']);
});

test('an older response cannot replace newer progress and diagnostics at the same coordinate', async (t) => {
  const { page, changeBoard } = await setup(t);
  await upload(page, await png(page, 2, 1, 'black'), [1024, 1024, 3, 0]);
  await waitForCount(page, 1);
  await page.evaluate(async () => {
    const read = Response.prototype.blob;
    Response.prototype.blob = async function () {
      Response.prototype.blob = read;
      await new Promise((resolve) => {
        window.finishFirst = resolve;
      });
      return read.call(this);
    };
    const response = await fetch('https://backend.wplace.live/files/s0/tiles/1024/1024.png');
    await response.arrayBuffer();
  });
  changeBoard(
    await png(page, 1000, 1000, null, [
      [3, 0, 'black'],
      [4, 0, 'white'],
    ])
  );
  await tile(page, 1024, 1024);
  await progress(page, '1 / 2 pixels');
  await page.evaluate(() => window.finishFirst());
  await page.locator('#bm-button-wrong-pixels').click();
  const wrong = page.getByRole('dialog', { name: 'Wrong Pixels' });
  assert.match(await wrong.innerText(), /Pixel 4, 0/);
  assert.match(await page.locator('#bm-mini-tracker').innerText(), /1 \/ 2 pixels/);
});

test('wrapped viewports, visibility, and map replacement release only the extension layers', async (t) => {
  const { page } = await setup(t);
  await page.evaluate(() => {
    window.mmmap.west = 179.995;
    window.mmmap.east = -179.995;
  });
  await upload(page, await png(page, 1, 1, 'black'), [0, 1024, 0, 0]);
  await waitForCount(page, 1);
  await page.evaluate(() => {
    window.previousCanvas = window.mmmap.canvases()[0].canvas;
    window.mmmap.zoom = 9;
    window.mmmap.fire('move');
  });
  await waitForCount(page, 0);
  assert.equal(await page.evaluate(() => window.previousCanvas.width), 0);
  await page.evaluate(() => {
    window.mmmap.zoom = 14;
    window.mmmap.fire('moveend');
  });
  await waitForCount(page, 1);
  await page.evaluate(() => {
    window.previousMap = window.mmmap;
    window.mmmap.getLayer('pixel-art-layer').layout = { visibility: 'none' };
    window.mmmap.fire('styledata');
  });
  await waitForCount(page, 0);
  await page.evaluate(() => {
    window.mmmap.getLayer('pixel-art-layer').layout.visibility = 'visible';
    window.mmmap.fire('styledata');
  });
  await waitForCount(page, 1);
  await page.evaluate(installCanvasMap);
  await page.waitForFunction(() => window.previousMap.canvases().length === 0);
  assert.deepEqual(
    await page.evaluate(() => window.previousMap.getStyle().layers.map(({ id }) => id)),
    ['pixel-art-layer', 'pixel-hover']
  );
  await page.evaluate(() => {
    window.mmmap.west = -180;
    window.mmmap.east = -179.99;
    window.mmmap.fire('moveend');
  });
  await waitForCount(page, 1);
  await page.evaluate(() => window.mmmap.fire('remove'));
  await waitForCount(page, 0);
});

test('a wide view falls back as a whole and returns to canvases when zoomed in', async (t) => {
  const { page } = await setup(t);
  const dot = (await png(page, 3, 3, null, [[1, 1, 'black']])).toString('base64');
  const templates = {};
  for (let i = 0; i < 9; i++) {
    const x = 1024 + i;
    templates[`${i + 1} !`] = {
      name: `dot ${i}`,
      coords: [x, 1024, 0, 0],
      tiles: { [`${x},1024,0,0`]: dot },
    };
  }
  await page.evaluate(() => {
    window.mmmap.east = 2;
    window.mmmap.zoom = 11;
    window.mmmap.fire('moveend');
  });
  await importFile(page, { whoami: 'SkirkMarble', templates });
  await page.waitForFunction(() => window.mmmap.refreshes.length > 0);
  await waitForCount(page, 0);
  for (const x of [1024, 1032]) {
    assert.deepEqual(await tile(page, x, 1024, [[1, 1]]), { width: 3000, samples: [black] });
  }
  await page.evaluate(() => {
    window.mmmap.east = 0.01;
    window.mmmap.zoom = 14;
    window.mmmap.fire('moveend');
  });
  await waitForCount(page, 1);
  assert.deepEqual(await tile(page, 1024, 1024, [[1, 1]]), { width: 1000, samples: [white] });
  assert.deepEqual(await refreshes(page), ['pixel-art-layer', 'pixel-art-layer']);
});
