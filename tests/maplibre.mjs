// SPDX-License-Identifier: MPL-2.0
// Optional offline WebGL check. Use the host's MapLibre build, never bundle it
// into the extension or contact a real tile server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { extension, mockTiles, png, upload } from './extension.mjs';
import { applyRendering } from './canvas-map.mjs';

const dist = process.env.MAPLIBRE_DIST;
if (!dist) throw new Error('Set MAPLIBRE_DIST to the local MapLibre GL JS dist directory.');

async function installMap(page) {
  await page.addStyleTag({ path: resolve(dist, 'maplibre-gl.css') });
  await page.addScriptTag({ path: resolve(dist, 'maplibre-gl.js') });
  await page.evaluate(async () => {
    const element = document.querySelector('#map');
    element.replaceChildren();
    element.style.cssText = 'width:1200px;height:720px';
    window.mapErrors = [];
    window.boardStyle = {
      version: 8,
      transition: { duration: 0, delay: 0 },
      sources: {
        'pixel-art-layer': {
          type: 'raster',
          tiles: ['https://backend.wplace.live/files/s0/tiles/{x}/{y}.png'],
          tileSize: 550,
          minzoom: 11,
          maxzoom: 11,
        },
      },
      layers: [
        { id: 'background', type: 'background' },
        {
          id: 'pixel-art-layer',
          type: 'raster',
          source: 'pixel-art-layer',
          paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0 },
        },
        { id: 'hotspots-halo', type: 'background', paint: { 'background-opacity': 0 } },
        { id: 'pixel-hover', type: 'background', paint: { 'background-opacity': 0 } },
      ],
    };
    const map = new maplibregl.Map({
      container: element,
      center: [0, 0],
      // One device pixel per 3× template dot at pixelRatio 1.
      zoom: 11 + Math.log2(3000 / 512),
      pixelRatio: 1,
      style: window.boardStyle,
      canvasContextAttributes: { antialias: false, preserveDrawingBuffer: true },
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
    });
    map.on('error', (event) => window.mapErrors.push(event.error.message));
    window.overlay = () => map.getLayer('mm-template-dots')?.implementation;
    window.overlayIds = () =>
      (window.overlay()?.tileNames() ?? []).map((name) => 'mm-template-' + name.replace(',', '-'));
    await map.once('idle');
    if (window.mmmap !== map) throw new Error('The extension did not capture MapLibre');
  });
}

async function waitForLayers(page, count) {
  await page.waitForFunction((count) => {
    const ids = window.overlayIds();
    return ids.length === count && !!window.overlay() === !!count;
  }, count);
  await page.evaluate(async () => {
    const next = window.mmmap.once('render');
    window.mmmap.triggerRepaint();
    await next;
  });
}

function sampleSeam(page) {
  return page.evaluate(() => {
    const canvas = window.mmmap.getCanvas();
    const ctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    const ratio = canvas.width / canvas.clientWidth;
    const sample = (dx, dy) => {
      const x = Math.floor(canvas.width / 2 + dx * ratio);
      const y = Math.floor(canvas.height / 2 + dy * ratio);
      ctx.drawImage(canvas, x, y, 1, 1, 0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data];
    };
    return [
      sample(-1.5, -1.5),
      sample(1.5, -1.5),
      sample(-1.5, 1.5),
      sample(1.5, 1.5),
      sample(0, 0),
    ];
  });
}

test('MapLibre aligns four template corners and preserves the board, hover and layer order', async (t) => {
  const page = await extension(t);
  let requests = 0;
  const board = await png(page, 1000, 1000, 'white');
  await mockTiles(page, () => {
    requests++;
    return board;
  });
  await installMap(page);
  const originalRequests = requests;
  assert.equal(originalRequests, 4);
  const pixels = [
    [0, 0, 'red'],
    [1, 0, 'lime'],
    [0, 1, 'blue'],
    [1, 1, 'black'],
  ];
  await upload(page, await png(page, 2, 2, null, pixels), [1023, 1023, 999, 999]);
  await waitForLayers(page, 4);
  assert.equal(requests, originalRequests);
  const white = [255, 255, 255, 255];
  const expected = [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [0, 0, 0, 255], white];
  assert.deepEqual(await sampleSeam(page), expected);
  const order = await page.evaluate(() => window.mmmap.getLayersOrder());
  assert.deepEqual(order.slice(order.indexOf('pixel-art-layer'), -1), [
    'pixel-art-layer',
    'mm-template-dots',
    'hotspots-halo',
  ]);
  assert.equal(order.at(-1), 'pixel-hover');
  await page.evaluate(() => {
    window.mmmap.setPaintProperty('pixel-hover', 'background-color', '#ffee00');
    window.mmmap.setPaintProperty('pixel-hover', 'background-opacity', 1);
  });
  await waitForLayers(page, 4);
  assert.deepEqual(await sampleSeam(page), Array(5).fill([255, 238, 0, 255]));
  await page.evaluate(() => window.mmmap.setPaintProperty('pixel-hover', 'background-opacity', 0));
  await page.evaluate(() => window.mmmap.setPixelRatio(2));
  await waitForLayers(page, 4);
  assert.deepEqual(await sampleSeam(page), expected);
  await page.evaluate(() => window.mmmap.jumpTo({ center: [20, 30] }));
  await waitForLayers(page, 0);
  await page.evaluate(() => window.mmmap.jumpTo({ center: [0, 0] }));
  await waitForLayers(page, 4);
  assert.deepEqual(await sampleSeam(page), expected);
  await page.evaluate(async () => {
    const loaded = window.mmmap.once('style.load');
    window.mmmap.setStyle(window.boardStyle, { diff: false });
    await loaded;
  });
  await waitForLayers(page, 4);
  assert.deepEqual(await sampleSeam(page), expected);
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});

// At this zoom (0,0) is a board pixel corner. The dot covers its center,
// so the corner reveals both the changing board and the diagnostic color.
async function waitForCorner(page, color) {
  await page.waitForFunction((color) => {
    const canvas = window.mmmap.getCanvas();
    const gl = canvas.getContext('webgl2');
    const p = new Uint8Array(4);
    gl.readPixels(canvas.width / 2, canvas.height / 2 - 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
    if (color === 'wrong') return p[0] === 255 && p[1] < 60;
    if (color === 'correct') return p[0] === 0 && p[1] > 70;
    if (color === 'white') return p[0] === 255 && p[1] === 255;
    return p[0] === 0 && p[1] === 0 && p[2] === 0 && p[3] === 255;
  }, color);
}

test('diagnostics update existing WebGL textures and switch locally while the board is delayed', async (t) => {
  const page = await extension(t);
  const white = await png(page, 1000, 1000, 'white');
  const black = await png(page, 1000, 1000, 'black');
  let board = white,
    requests = 0,
    hold;
  await page.route('**/tiles/**', async (route) => {
    requests++;
    await hold;
    await route.fulfill({
      contentType: 'image/png',
      headers: { 'access-control-allow-origin': '*' },
      body: board,
    });
  });
  await installMap(page);
  await upload(page, await png(page, 1, 1, 'black'), [1024, 1024, 0, 0]);
  await waitForLayers(page, 1);
  const initial = await sampleSeam(page);
  const toggle = page.locator('#bm-button-error-map');
  await toggle.click();
  await waitForCorner(page, 'wrong');
  assert.equal(requests, 4);
  const refresh = () =>
    page.evaluate(() => {
      window.mmmap.refreshTiles('pixel-art-layer');
    });
  board = black;
  await refresh();
  await waitForCorner(page, 'correct');
  await page.locator('#bm-mini-tracker').getByText('1 / 1 pixels').waitFor();
  assert.equal(requests, 8);
  board = white;
  let release;
  hold = new Promise((resolve) => {
    release = resolve;
  });
  try {
    const fetching = page.waitForRequest('**/tiles/**');
    await refresh();
    await fetching;
    await toggle.click();
    await waitForLayers(page, 1);
    await waitForCorner(page, 'black');
    assert.equal(requests, 12);
  } finally {
    release();
  }
  await waitForCorner(page, 'white');
  await page.locator('#bm-mini-tracker').getByText('0 / 1 pixels').waitFor();
  assert.deepEqual(await sampleSeam(page), initial);
  assert.equal(requests, 12);
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});

test('mixed rendering preserves seam pixels and reloads only the affected board coordinates', async (t) => {
  const page = await extension(t);
  const board = await png(page, 1000, 1000, 'white');
  const requests = [];
  let hold;
  await page.route('**/tiles/**', async (route) => {
    const coord = route.request().url().split('/tiles/')[1];
    requests.push(coord);
    if (coord === '1024/1024.png') await hold;
    await route.fulfill({
      contentType: 'image/png',
      headers: { 'access-control-allow-origin': '*' },
      body: board,
    });
  });
  await installMap(page);
  const all = ['1023/1023.png', '1023/1024.png', '1024/1023.png', '1024/1024.png'];
  const right = all.slice(2);
  const takeRequests = () => requests.splice(0).sort();
  const settled = async (count) => {
    await page.waitForFunction(() => window.mmmap.isSourceLoaded('pixel-art-layer'));
    await waitForLayers(page, count);
  };
  const dots = await png(page, 2, 2, 'black', [
    [0, 0, 'red'],
    [1, 0, 'lime'],
    [0, 1, 'blue'],
  ]);
  await upload(page, dots, [1023, 1023, 999, 999]);
  await settled(4);
  const original = await sampleSeam(page);
  assert.deepEqual(takeRequests(), all);
  await applyRendering(page, 'auto', 2);
  await settled(2);
  assert.deepEqual(await sampleSeam(page), original);
  assert.deepEqual(takeRequests(), right);
  await page.evaluate(() => {
    window.retained = window.overlay();
  });
  let release;
  hold = new Promise((resolve) => {
    release = resolve;
  });
  try {
    await applyRendering(page, 'independent');
    await waitForLayers(page, 3);
    assert.deepEqual(await sampleSeam(page), original);
    assert.ok(await page.evaluate(() => window.retained === window.overlay()));
  } finally {
    release();
  }
  await settled(4);
  assert.deepEqual(await sampleSeam(page), original);
  assert.deepEqual(takeRequests(), right);
  await applyRendering(page, 'composite');
  await settled(0);
  assert.deepEqual(await sampleSeam(page), original);
  assert.deepEqual(takeRequests(), all);
  await applyRendering(page, 'auto');
  await settled(2);
  assert.deepEqual(await sampleSeam(page), original);
  assert.deepEqual(takeRequests(), all.slice(0, 2));
  await page.locator('#bm-button-manage').click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('dialog', { name: 'Manage Templates' }).getByText('Delete All').click();
  await settled(0);
  assert.deepEqual(await sampleSeam(page), Array(5).fill([255, 255, 255, 255]));
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});

test('panning a cached board back into view changes just the new overflow tile', async (t) => {
  const page = await extension(t);
  const board = await png(page, 1000, 1000, 'white');
  const requests = [];
  await mockTiles(page, (url) => {
    requests.push(url.split('/tiles/')[1]);
    return board;
  });
  await installMap(page);
  await applyRendering(page, 'auto', 1);
  requests.length = 0;
  await upload(page, await png(page, 2, 1, 'black'), [1023, 1024, 999, 0]);
  const settled = async (x) => {
    await page.waitForFunction(
      (x) =>
        window.mmmap.isSourceLoaded('pixel-art-layer') &&
        window.overlayIds().includes(`mm-template-${x}-1024`),
      x
    );
    await waitForLayers(page, 1);
  };
  await settled(1023);
  const seam = await sampleSeam(page);
  assert.deepEqual(seam.slice(2, 4), Array(2).fill([0, 0, 0, 255]));
  assert.deepEqual(requests.splice(0), ['1024/1024.png']);
  // Move far enough for just the left tile to disappear. The right tile
  // becomes independent and should keep its canvas on the return trip.
  await page.evaluate(() => {
    window.mmmap.jumpTo({ center: [0.05, 0] });
  });
  await settled(1024);
  assert.deepEqual(requests.splice(0), ['1024/1024.png']);
  await page.evaluate(async () => {
    const idle = window.mmmap.once('idle');
    window.mmmap.jumpTo({ center: [0, 0] });
    await idle;
  });
  await settled(1024);
  assert.deepEqual(await sampleSeam(page), seam);
  assert.deepEqual(requests, ['1023/1024.png']);
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});

test('non-center subpixels keep a canvas while an adjacent tile uses the shader', async (t) => {
  const page = await extension(t);
  const board = await png(page, 1000, 1000, 'white');
  await mockTiles(page, () => board);
  await installMap(page);
  const image = await png(page, 2, 1, 'red', [[1, 0, '#deface']]);
  await upload(page, image, [1023, 1024, 999, 0]);
  await waitForLayers(page, 1);
  await page.waitForFunction(
    () =>
      window.mmmap.getSource('mm-template-1024-1024') &&
      window.mmmap.isSourceLoaded('mm-template-1024-1024')
  );
  await waitForLayers(page, 1);
  assert.deepEqual(await page.evaluate(() => window.overlay().tileNames()), ['1023,1024']);
  const pixels = await sampleSeam(page);
  assert.deepEqual(pixels[2], [255, 0, 0, 255]);
  assert.deepEqual(pixels[3], [223, 223, 223, 255]);
  assert.deepEqual(pixels[4], [223, 223, 223, 255]);
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});

test('restoring a lost WebGL context repopulates the template and diagnostic textures', async (t) => {
  const page = await extension(t);
  const board = await png(page, 1000, 1000, 'white');
  await mockTiles(page, () => board);
  await installMap(page);
  await upload(page, await png(page, 2, 2, 'black'), [1024, 1024, 0, 0]);
  await page.locator('#bm-button-error-map').click();
  await waitForLayers(page, 1);
  await waitForCorner(page, 'wrong');
  const expected = await sampleSeam(page);
  const supported = await page.evaluate(async () => {
    const map = window.mmmap;
    const loss = map.getCanvas().getContext('webgl2').getExtension('WEBGL_lose_context');
    if (!loss) return false;
    const lost = map.once('webglcontextlost');
    loss.loseContext();
    await lost;
    await new Promise((resolve) => setTimeout(resolve, 50));
    const restored = map.once('webglcontextrestored');
    loss.restoreContext();
    await restored;
    return true;
  });
  if (!supported) return t.skip('WEBGL_lose_context unavailable');
  await waitForLayers(page, 1);
  await waitForCorner(page, 'wrong');
  assert.deepEqual(await sampleSeam(page), expected);
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});

async function trackTextureUploads(page) {
  await page.evaluate(() => {
    const gl = window.mmmap.getCanvas().getContext('webgl2');
    const full = gl.texImage2D.bind(gl);
    const partial = gl.texSubImage2D.bind(gl);
    const trace = (window.uploads = { starts: 0, active: 0, art: [], flags: [], edits: [] });
    window.Worker = class extends window.Worker {
      constructor(url, options) {
        super(url, options);
        if (options?.name !== 'marukyu-textures') return;
        trace.starts++;
        trace.active++;
        this.terminate = () => {
          trace.active--;
          super.terminate();
        };
      }
    };
    gl.texImage2D = (...args) => {
      const [, , format, width, height, , , , pixels] = args;
      if (width === 33 && height === 33 && ArrayBuffer.isView(pixels)) {
        if (format === gl.R8UI) trace.flags.push(pixels.byteLength);
        else trace.art.push([format === gl.R8 ? 'R8' : 'RGBA', pixels.byteLength]);
      }
      return full(...args);
    };
    gl.texSubImage2D = (...args) => {
      if (args[6] === gl.RED_INTEGER) trace.edits.push([...args.slice(2, 6), args[8].byteLength]);
      return partial(...args);
    };
  });
}

test('a one-pixel board correction updates a single mask byte and keeps the 1x texture', async (t) => {
  const page = await extension(t);
  let board = await png(page, 1000, 1000, 'white');
  await mockTiles(page, () => board);
  await installMap(page);
  await trackTextureUploads(page);
  await page.locator('#bm-button-error-map').click();
  await upload(page, await png(page, 33, 33, 'black'), [1024, 1024, 0, 0]);
  await waitForLayers(page, 1);
  await waitForCorner(page, 'wrong');
  board = await png(page, 1000, 1000, 'white', [[0, 0, 'black']]);
  await page.evaluate(() =>
    window.mmmap.refreshTiles('pixel-art-layer', [{ x: 1024, y: 1024, z: 11 }])
  );
  await waitForCorner(page, 'correct');
  const state = await page.evaluate(() => window.uploads);
  assert.equal(state.active, 0);
  assert.ok(state.starts > 0);
  assert.deepEqual(state.art, [['R8', 33 * 33 * 1]]);
  assert.deepEqual(state.flags, [33 * 33]);
  assert.deepEqual(state.edits, [[0, 0, 1, 1, 1]]);
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});

test('an image with 257 distinct colors uses RGBA without changing the dot layer', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await installMap(page);
  await trackTextureUploads(page);
  const dots = Array.from({ length: 257 }, (_, i) => [
    i % 33,
    Math.floor(i / 33),
    'rgb(' + (i & 255) + ',' + (i >> 8) + ',71)',
  ]);
  const image = await png(page, 33, 33, 'rgb(0,0,71)', dots);
  await upload(page, image, [1024, 1024, 0, 0]);
  await waitForLayers(page, 1);
  assert.deepEqual(await page.evaluate(() => window.uploads.art), [['RGBA', 33 * 33 * 4]]);
  assert.deepEqual((await sampleSeam(page))[3], [0, 0, 71, 255]);
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});
