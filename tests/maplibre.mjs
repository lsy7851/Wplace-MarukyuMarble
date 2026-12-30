// SPDX-License-Identifier: MPL-2.0
import { openManager, openTools, openUsedColors, tab } from './workspace.mjs';
// Optional offline WebGL check. Use the host's MapLibre build, never bundle it
// into the extension or contact a real tile server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { extension, mockTiles, png, upload } from './extension.mjs';
import { applyRendering } from './canvas-map.mjs';
import { trackProgressWorker } from './progress-worker.mjs';
import { tileToLatLng } from '../src/utils/coordinates.js';
import { paintPanel } from './wplace-palettes.mjs';

const dist = process.env.MAPLIBRE_DIST;
if (!dist) throw new Error('Set MAPLIBRE_DIST to the local MapLibre GL JS dist directory.');

function testBoth(name, run) {
  for (const renderer of ['canvas', 'webgl']) {
    test(`${name} (${renderer})`, (t) => run(t, renderer));
  }
}

async function selectRenderer(page, renderer) {
  await page.locator('#bm-button-settings-direct').click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByLabel('Independent renderer').selectOption(renderer);
  await dialog.getByText('Apply Settings').click();
  await dialog.waitFor({ state: 'hidden' });
}

async function installMap(page, renderer = 'webgl') {
  // Exercise the default on a clean profile and opt into WebGL through the UI.
  if (renderer === 'webgl') await selectRenderer(page, renderer);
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
    window.canvasIds = (style = map.getStyle()) =>
      Object.keys(style.sources).filter((id) => id.startsWith('mm-template-'));
    window.overlayIds = () =>
      window.overlay()?.tileNames().map((name) => 'mm-template-' + name.replace(',', '-')) ??
      window.canvasIds();
    await map.once('idle');
    if (window.mmmap !== map) throw new Error('The extension did not capture MapLibre');
  });
}

async function waitForLayers(page, count, renderer = 'webgl', waitForBoard = false) {
  await page.waitForFunction(
    ({ count, renderer, waitForBoard }) => {
      // Context restoration can fire before MapLibre has rebuilt the style.
      const style = window.mmmap.getStyle();
      if (!style) return false;
      if (waitForBoard && !window.mmmap.isSourceLoaded('pixel-art-layer')) return false;
      const shader = window.overlay();
      const ids = window.canvasIds(style);
      if (!count) return !shader && !ids.length;
      if (renderer === 'webgl') return shader?.tileNames().length === count;
      return !shader && ids.length === count && ids.every((id) => window.mmmap.isSourceLoaded(id));
    },
    { count, renderer, waitForBoard }
  );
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

testBoth('MapLibre aligns four template corners and preserves the board, hover and layer order', async (t, renderer) => {
  const page = await extension(t);
  let requests = 0;
  const board = await png(page, 1000, 1000, 'white');
  await mockTiles(page, () => {
    requests++;
    return board;
  });
  await installMap(page, renderer);
  const originalRequests = requests;
  assert.equal(originalRequests, 4);
  const pixels = [
    [0, 0, 'red'],
    [1, 0, 'lime'],
    [0, 1, 'blue'],
    [1, 1, 'black'],
  ];
  await upload(page, await png(page, 2, 2, null, pixels), [1023, 1023, 999, 999]);
  await waitForLayers(page, 4, renderer);
  assert.equal(requests, originalRequests);
  const white = [255, 255, 255, 255];
  const expected = [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [0, 0, 0, 255], white];
  assert.deepEqual(await sampleSeam(page), expected);
  await page.getByRole('button', { name: 'Temporarily hide active templates' }).click();
  await waitForLayers(page, 0, renderer);
  assert.deepEqual(await sampleSeam(page), Array(5).fill(white));
  await page.getByRole('button', { name: 'Show active templates' }).click();
  await waitForLayers(page, 4, renderer);
  assert.deepEqual(await sampleSeam(page), expected);
  assert.equal(requests, originalRequests);
  const order = await page.evaluate(() => window.mmmap.getLayersOrder());
  const overlays = order.slice(order.indexOf('pixel-art-layer') + 1, order.indexOf('hotspots-halo'));
  if (renderer === 'webgl') assert.deepEqual(overlays, ['mm-template-dots']);
  else assert.deepEqual(overlays.sort(), await page.evaluate(() => window.canvasIds().sort()));
  assert.equal(order.at(-1), 'pixel-hover');
  await page.evaluate(() => {
    window.mmmap.setPaintProperty('pixel-hover', 'background-color', '#ffee00');
    window.mmmap.setPaintProperty('pixel-hover', 'background-opacity', 1);
  });
  await waitForLayers(page, 4, renderer);
  assert.deepEqual(await sampleSeam(page), Array(5).fill([255, 238, 0, 255]));
  await page.evaluate(() => window.mmmap.setPaintProperty('pixel-hover', 'background-opacity', 0));
  await page.evaluate(() => window.mmmap.setPixelRatio(2));
  await waitForLayers(page, 4, renderer);
  assert.deepEqual(await sampleSeam(page), expected);
  await page.evaluate(() => window.mmmap.jumpTo({ center: [20, 30] }));
  await waitForLayers(page, 0, renderer);
  await page.evaluate(() => window.mmmap.jumpTo({ center: [0, 0] }));
  await waitForLayers(page, 4, renderer);
  assert.deepEqual(await sampleSeam(page), expected);
  await page.evaluate(async () => {
    const loaded = window.mmmap.once('style.load');
    window.mmmap.setStyle(window.boardStyle, { diff: false });
    await loaded;
  });
  await waitForLayers(page, 4, renderer);
  assert.deepEqual(await sampleSeam(page), expected);
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});

test('View all fits both active template extents using the MapLibre camera', async (t) => {
  const page = await extension(t);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await installMap(page, 'canvas');
  const image = await png(page, 45, 35, 'black');
  await upload(page, image, [1024, 1024, 0, 0], 'West.png');
  await upload(page, image, [1024, 1024, 600, 300], 'East.png');
  await page.locator('#bm-mini-tracker').getByText('1 of 2 active in view').waitFor();
  await page.getByRole('button', { name: 'View all' }).click();
  await page.locator('#bm-mini-tracker').getByText('Combined progress').waitFor();
  const corners = [tileToLatLng(1024, 1024, 0, 0), tileToLatLng(1024, 1024, 645, 335)];
  await page.waitForFunction((points) => {
    const map = window.mmmap;
    return !map.isMoving() && points.every(point => map.getBounds().contains(point));
  }, corners);
  const library = await tab(page, 'Templates');
  assert.equal(await library.getByRole('checkbox', { checked: true }).count(), 2);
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

testBoth('diagnostics update existing overlays and switch locally while the board is delayed', async (t, renderer) => {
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
  await installMap(page, renderer);
  await upload(page, await png(page, 1, 1, 'black'), [1024, 1024, 0, 0]);
  await waitForLayers(page, 1, renderer);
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
    await waitForLayers(page, 1, renderer);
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

testBoth('mixed rendering preserves seam pixels and reloads only the affected board coordinates', async (t, renderer) => {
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
  await installMap(page, renderer);
  const all = ['1023/1023.png', '1023/1024.png', '1024/1023.png', '1024/1024.png'];
  const right = all.slice(2);
  const takeRequests = () => requests.splice(0).sort();
  // Before the library transaction commits the previous raster is still
  // loaded. Require the new layer count and the loaded raster in one frame.
  const settled = (count) => waitForLayers(page, count, renderer, true);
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
  for (const next of [renderer === 'canvas' ? 'webgl' : 'canvas', renderer]) {
    await selectRenderer(page, next);
    await waitForLayers(page, 2, next);
    assert.deepEqual(await sampleSeam(page), original);
    assert.deepEqual(takeRequests(), []);
  }
  await page.evaluate(() => {
    window.retained = window.overlay() ?? window.canvasIds().map((id) => window.mmmap.getSource(id));
  });
  let release;
  hold = new Promise((resolve) => {
    release = resolve;
  });
  try {
    await applyRendering(page, 'independent');
    await waitForLayers(page, 3, renderer);
    assert.deepEqual(await sampleSeam(page), original);
    assert.ok(
      await page.evaluate(() =>
        Array.isArray(window.retained)
          ? window.retained.every((source) => window.mmmap.getSource(source.id) === source)
          : window.retained === window.overlay()
      )
    );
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
  await openManager(page);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('dialog', { name: 'Manage Templates' }).getByText('Delete All').click();
  await settled(0);
  assert.deepEqual(takeRequests(), all);
  assert.deepEqual(await sampleSeam(page), Array(5).fill([255, 255, 255, 255]));
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});

testBoth('panning a cached board back into view changes just the new overflow tile', async (t, renderer) => {
  const page = await extension(t);
  const board = await png(page, 1000, 1000, 'white');
  const requests = [];
  await mockTiles(page, (url) => {
    requests.push(url.split('/tiles/')[1]);
    return board;
  });
  await installMap(page, renderer);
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
    await waitForLayers(page, 1, renderer);
  };
  await settled(1023);
  const seam = await sampleSeam(page);
  assert.deepEqual(seam.slice(2, 4), Array(2).fill([0, 0, 0, 255]));
  assert.deepEqual(requests.splice(0), ['1024/1024.png']);
  // Move far enough for just the left tile to disappear. The right tile
  // becomes independent and should keep its overlay on the return trip.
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

testBoth('crosshair styling retains the layer and reapplies the border without fetching the board', async (t, renderer) => {
  const page = await extension(t);
  const board = await png(page, 1000, 1000, null, [[1, 0, 'white']]);
  let requests = 0;
  await mockTiles(page, () => {
    requests++;
    return board;
  });
  await installMap(page, renderer);
  await page.evaluate(trackProgressWorker);
  await upload(page, await png(page, 33, 33, 'black'), [1024, 1024, 0, 0]);
  await openUsedColors(page);
  await page.locator('#bm-color-list').getByRole('checkbox').check();
  await page.waitForFunction(() => window.progressWorker.patchCounts.some(Boolean));
  await waitForLayers(page, 1, renderer);
  const initial = requests;
  const sent = await page.evaluate(() => {
    window.originalLayer = window.overlay() ?? window.mmmap.getSource(window.canvasIds()[0]);
    return window.progressWorker.sent;
  });
  for (const enabled of [true, false]) {
    await page.locator('#bm-button-settings-direct').click();
    const dialog = page.getByRole('dialog', { name: 'Settings' });
    await dialog.locator('#bm-crosshair-border').setChecked(enabled);
    await dialog.locator('#bm-crosshair-size').check();
    await dialog.locator('#bm-crosshair-over-art').setChecked(enabled);
    await dialog.getByText('Apply Settings').click();
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction((enabled) => {
      const canvas = window.mmmap.getCanvas();
      const gl = canvas.getContext('webgl2');
      const p = new Uint8Array(4);
      gl.readPixels(canvas.width / 2, canvas.height / 2 - 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
      if (enabled ? p[2] <= 150 : p[2] !== 0) return false;
      gl.readPixels(canvas.width / 2 + 3, canvas.height / 2 - 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
      return p[0] === 255 && p[1] === (enabled ? 0 : 255) && p[2] === p[1];
    }, enabled);
    assert.ok(await page.evaluate(() =>
      window.originalLayer === (window.overlay() ?? window.mmmap.getSource(window.canvasIds()[0]))
    ));
    if (renderer === 'webgl') assert.equal(await page.evaluate(() => window.progressWorker.sent), sent);
    assert.equal(requests, initial);
  }
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});

test('renderer changes replay diagnostics locally and wait for resume while paused', async (t) => {
  const page = await extension(t);
  const board = await png(page, 1000, 1000, 'white');
  let requests = 0;
  await mockTiles(page, () => {
    requests++;
    return board;
  });
  await installMap(page, 'canvas');
  await trackTextureUploads(page);
  await page.locator('#bm-button-error-map').click();
  await upload(page, await png(page, 33, 33, 'black'), [1024, 1024, 0, 0]);
  await waitForLayers(page, 1, 'canvas');
  await waitForCorner(page, 'wrong');
  const expected = await sampleSeam(page);
  const initial = requests;
  assert.equal(await page.evaluate(() => window.uploads.starts), 0);
  for (const renderer of ['webgl', 'canvas']) {
    await selectRenderer(page, renderer);
    await waitForLayers(page, 1, renderer);
    await waitForCorner(page, 'wrong');
    assert.deepEqual(await sampleSeam(page), expected);
    assert.equal(await page.evaluate(() => window.canvasIds().length), renderer === 'canvas' ? 1 : 0);
    assert.equal(requests, initial);
  }
  await openTools(page);
  const pause = page.locator('#bm-button-pause-tiles');
  await pause.click();
  await selectRenderer(page, 'webgl');
  await waitForLayers(page, 1, 'canvas');
  assert.deepEqual(await sampleSeam(page), expected);
  assert.equal(requests, initial);
  await pause.click();
  await waitForLayers(page, 1, 'webgl');
  await waitForCorner(page, 'wrong');
  assert.deepEqual(await sampleSeam(page), expected);
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});

test('selecting WebGL recovers a map that rejected a Canvas 2D source', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await installMap(page, 'canvas');
  await applyRendering(page, 'independent');
  await page.evaluate(() => {
    const map = window.mmmap;
    const add = map.addSource.bind(map);
    map.addSource = (id, source) => {
      if (source.type === 'canvas') {
        window.rejected = true;
        throw new Error('Canvas sources disabled');
      }
      return add(id, source);
    };
  });
  await upload(page, await png(page, 1, 1, 'red'), [1024, 1024, 0, 0]);
  await page.waitForFunction(() => window.rejected);
  await selectRenderer(page, 'webgl');
  await waitForLayers(page, 1);
  assert.deepEqual((await sampleSeam(page))[3], [255, 0, 0, 255]);
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});

test('switching to Canvas 2D stops an in-flight texture worker', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await installMap(page);
  await page.evaluate(() => {
    window.Worker = class extends window.Worker {
      constructor(url, options) {
        super(url, options);
        if (options?.name !== 'marukyu-textures') return;
        this.postMessage = () => {
          window.pendingTexture = true;
        };
        this.terminate = () => {
          window.pendingTexture = false;
          super.terminate();
        };
      }
    };
  });
  await upload(page, await png(page, 1, 1, 'red'), [1024, 1024, 0, 0]);
  await page.waitForFunction(() => window.pendingTexture);
  await selectRenderer(page, 'canvas');
  await waitForLayers(page, 1, 'canvas');
  assert.equal(await page.evaluate(() => window.pendingTexture), false);
  assert.deepEqual((await sampleSeam(page))[3], [255, 0, 0, 255]);
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});

test('a rejected custom layer uses Canvas 2D without overwriting the WebGL preference', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await installMap(page);
  await page.evaluate(() => {
    const map = window.mmmap;
    const add = map.addLayer.bind(map);
    map.addLayer = (layer, before) => {
      if (layer.id === 'mm-template-dots') {
        window.rejected = true;
        throw new Error('Custom layers disabled');
      }
      return add(layer, before);
    };
  });
  await upload(page, await png(page, 1, 1, 'red'), [1024, 1024, 0, 0]);
  await waitForLayers(page, 1, 'canvas');
  assert.ok(await page.evaluate(() => window.rejected));
  assert.deepEqual((await sampleSeam(page))[3], [255, 0, 0, 255]);
  assert.deepEqual(await page.evaluate(() => chrome.storage.sync.get('mmTemplateRenderer')), {
    mmTemplateRenderer: 'webgl',
  });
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
  // The shader can recover before MapLibre replaces all four board rasters.
  await page.waitForFunction(() => {
    const map = window.mmmap;
    return map.getSource('pixel-art-layer') && map.isSourceLoaded('pixel-art-layer') && map.loaded();
  });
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
    const trace = (window.uploads = { starts: 0, active: 0, art: [], flags: [], edits: [], shared: [] });
    window.Worker = class extends window.Worker {
      constructor(url, options) {
        super(url, options);
        if (options?.name === 'marukyu-progress') {
          this.postMessage = (job, ...args) => {
            if (job.chunks) trace.shared.push(job.chunks[0].sample?.indices?.byteLength ?? 0);
            return super.postMessage(job, ...args);
          };
        }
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
  assert.deepEqual(state.shared, [33 * 33, 0]);
  assert.deepEqual(state.edits, [[0, 0, 1, 1, 1]]);
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});

test('WebGL rebuilds the optional indexed texture from the stored tile and deletes it with the template', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await installMap(page);
  await page.evaluate(() => {
    window.textureHits = [];
    window.cacheWrites = 0;
    window.rejectCache = true;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'library-state' && key?.[0] === 'indexed-textures') {
        window.cacheWrites++;
        if (window.rejectCache) throw new DOMException('Full', 'QuotaExceededError');
      }
      return put.apply(this, arguments);
    };
    window.Worker = class extends window.Worker {
      constructor(url, options) {
        super(url, options);
        if (options?.name === 'marukyu-textures') {
          this.addEventListener('message', (e) => window.textureHits.push(e.data?.cached));
        }
      }
    };
    window.readTextures = async (corrupt = false) => {
      const query = (r) => new Promise((resolve, reject) => {
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      const db = await query(indexedDB.open('marukyu-marble'));
      const store = db.transaction('library-state', 'readwrite').objectStore('library-state');
      const keys = (await query(store.getAllKeys())).filter((k) => k[0] === 'indexed-textures');
      if (corrupt) await query(store.put({ version: 99 }, keys[0]));
      db.close();
      return keys.length;
    };
  });
  await upload(page, await png(page, 512, 512, 'red'), [1024, 1024, 0, 0]);
  await waitForLayers(page, 1);
  assert.deepEqual((await sampleSeam(page))[3], [255, 0, 0, 255]);
  assert.equal(await page.evaluate(() => window.readTextures()), 0);
  assert.equal(await page.evaluate(() => window.cacheWrites), 2);
  await page.evaluate(() => { window.rejectCache = false; });
  await openManager(page);
  for (const corrupt of [false, true, false]) {
    await page.getByText('Disable All', { exact: true }).click();
    await waitForLayers(page, 0);
    if (corrupt) assert.equal(await page.evaluate(() => window.readTextures(true)), 1);
    await page.getByText('Enable All', { exact: true }).click();
    await waitForLayers(page, 1);
    assert.deepEqual((await sampleSeam(page))[3], [255, 0, 0, 255]);
    assert.equal(await page.evaluate(() => window.readTextures()), 1);
  }
  assert.deepEqual(await page.evaluate(() => window.textureHits), [false, false, false, true]);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByTitle('Delete this template').click();
  await waitForLayers(page, 0);
  assert.equal(await page.evaluate(() => window.readTextures()), 0);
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

test('two disjoint templates repair one shared WebGL mask in board coordinates', async (t) => {
  const page = await extension(t);
  let board = await png(page, 1000, 1000, 'white');
  await mockTiles(page, () => board);
  await installMap(page);
  await trackTextureUploads(page);
  await page.locator('#bm-button-error-map').click();
  await upload(page, await png(page, 45, 45, 'black'), [1024, 1024, 0, 0]);
  await upload(page, await png(page, 90, 60, 'black'), [1024, 1024, 55, 60], 'second.png');
  await waitForLayers(page, 1, 'webgl', true);
  await waitForCorner(page, 'wrong');
  await page.evaluate(() => {
    window.uploads.edits.length = 0;
  });
  board = await png(page, 1000, 1000, 'white', [
    [0, 0, 'black'],
    [80, 80, 'black'],
  ]);
  await page.evaluate(() =>
    window.mmmap.refreshTiles('pixel-art-layer', [{ x: 1024, y: 1024, z: 11 }])
  );
  await waitForCorner(page, 'correct');
  const edits = await page.evaluate(() => window.uploads.edits);
  assert.deepEqual(
    edits.sort((a, b) => a[0] - b[0]),
    [
      [0, 0, 32, 32, 1024],
      [64, 64, 32, 32, 1024],
    ]
  );
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});

for (const renderer of ['canvas', 'webgl', 'composite']) {
  test(`extended crosshairs continue across both tile axes without extra surfaces (${renderer})`, async (t) => {
    const page = await extension(t);
    const board = await png(page, 1000, 1000, null, [[999, 0, 'white']]);
    await mockTiles(page, board);
    if (renderer === 'composite') await applyRendering(page, 'composite');
    await installMap(page, renderer);
    await upload(page, await png(page, 1, 1, 'black'), [1024, 1024, 0, 0]);
    await openUsedColors(page);
    await page.locator('#bm-color-list').getByRole('checkbox').check();
    for (const above of [false, true]) {
      await page.locator('#bm-button-settings-direct').click();
      const dialog = page.getByRole('dialog', { name: 'Settings' });
      await dialog.locator('#bm-crosshair-size').check();
      await dialog.getByRole('slider', { name: 'Crosshair radius' }).fill('96');
      await dialog.locator('#bm-crosshair-over-art').setChecked(above);
      await dialog.getByText('Apply Settings').click();
      await dialog.waitFor({ state: 'hidden' });
      await page.waitForFunction((above) => {
        const map = window.mmmap;
        if (!map.getLayer('mm-template-crosshairs')) return false;
        const c = map.getCanvas();
        const gl = c.getContext('webgl2');
        const p = new Uint8Array(4);
        function red(x, y) {
          gl.readPixels(c.width / 2 + x, c.height / 2 - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
          return p[0] > 245 && p[1] < 10 && p[2] < 10;
        }
        return (
          red(-95, 1) &&
          red(1, -95) &&
          red(97, 1) &&
          red(1, 97) &&
          !red(-96, 1) &&
          !red(98, 1) &&
          !red(1, 1) &&
          red(-2, 1) === above
        );
      }, above);
      assert.equal(
        await page.evaluate(() => window.canvasIds().length),
        renderer === 'canvas' ? 1 : 0
      );
    }
    await page.locator('#bm-color-list').getByRole('checkbox').uncheck();
    await page.waitForFunction(() => !window.mmmap.getLayer('mm-template-crosshairs'));
    assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
    await page.evaluate(() => window.mmmap.remove());
  });
}

testBoth(
  'diagonal and circular crosshairs change shape both inside and outside the original chunk',
  async (t, renderer) => {
    const page = await extension(t);
    await mockTiles(page, await png(page, 1000, 1000, null));
    await installMap(page, renderer);
    await upload(page, await png(page, 10, 10, null, [[0, 0, 'black']]), [1024, 1024, 0, 0]);
    await openUsedColors(page);
    await page.locator('#bm-color-list').getByRole('checkbox').check();
    await waitForLayers(page, 1, renderer);
    for (const shape of ['X shape', 'Circle', 'Cross']) {
      await page.locator('#bm-button-settings-direct').click();
      const dialog = page.getByRole('dialog', { name: 'Settings' });
      await dialog
        .getByRole('group', { name: 'Crosshair shape' })
        .getByRole('button', { name: shape, exact: true })
        .click();
      await dialog.locator('#bm-crosshair-size').check();
      await dialog.getByRole('slider', { name: 'Crosshair radius' }).fill('12');
      await dialog.getByText('Apply Settings').click();
      await dialog.waitFor({ state: 'hidden' });
      await page.waitForFunction((shape) => {
        const c = window.mmmap.getCanvas(),
          gl = c.getContext('webgl2'),
          p = new Uint8Array(4);
        function red(x, y) {
          gl.readPixels(
            c.width / 2 + 1 + x,
            c.height / 2 - 2 - y,
            1,
            1,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            p
          );
          return p[0] > 245 && p[1] < 10 && p[2] < 10;
        }
        return (
          !red(0, 0) &&
          [-1, 1].every(
            (s) =>
              red(12 * s, 12 * s) === (shape === 'X shape') &&
              red(12 * s, 0) === (shape !== 'X shape') &&
              red(8 * s, 9 * s) === (shape === 'Circle') &&
              red(5 * s, 0) === (shape === 'Cross')
          )
        );
      }, shape);
    }
    assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
    await page.evaluate(() => window.mmmap.remove());
  }
);

test('a rejected crosshair layer keeps visible arms on cropped canvas sources', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null, [[999, 0, 'white']]));
  await installMap(page, 'canvas');
  await page.evaluate(() => {
    const map = window.mmmap;
    const addLayer = map.addLayer.bind(map);
    map.addLayer = (layer, before) => {
      if (layer.id === 'mm-template-crosshairs') throw new Error('No custom layers');
      return addLayer(layer, before);
    };
  });
  await upload(page, await png(page, 1, 1, 'black'), [1024, 1024, 0, 0]);
  await openUsedColors(page);
  await page.locator('#bm-color-list').getByRole('checkbox').check();
  await page.locator('#bm-button-settings-direct').click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.locator('#bm-crosshair-size').check();
  await dialog.locator('#bm-crosshair-over-art').check();
  await dialog.getByText('Apply Settings').click();
  await dialog.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => {
    const map = window.mmmap;
    const c = map.getCanvas(),
      gl = c.getContext('webgl2'),
      p = new Uint8Array(4);
    function red(x, y) {
      gl.readPixels(c.width / 2 + x, c.height / 2 - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
      return p[0] > 245 && p[1] < 10 && p[2] < 10;
    }
    return red(-14, 1) && red(1, -14) && red(17, 1) && red(1, 17) && !red(1, 1);
  });
  const sizes = await page.evaluate(() =>
    window
      .canvasIds()
      .filter((id) => id.startsWith('mm-template-marks-'))
      .map((id) => {
        const canvas = window.mmmap.getSource(id).getCanvas();
        return [canvas.width, canvas.height];
      })
  );
  assert.equal(sizes.length, 3);
  assert.ok(sizes.every(([w, h]) => w <= 18 && h <= 18));
  await page.locator('#bm-color-list').getByRole('checkbox').uncheck();
  await page.waitForFunction(() => window.canvasIds().length === 1);
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});

test('guided correction follows the expanded and raised palette while leaving the swatches clear', async (t) => {
  const page = await extension(t, { width: 1384, height: 819 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockTiles(page, await png(page, 1000, 1000, 'white'));
  await installMap(page, 'canvas');
  await page.evaluate(() => {
    document.querySelector('#map').style.cssText = 'width:100vw;height:100vh';
    window.mmmap.resize();
  });
  await upload(page, await png(page, 21, 68, 'black'), [1024, 1024, 50, 50]);
  await waitForLayers(page, 1, 'canvas');
  const tabPanel = await tab(page, 'Correction');
  const outline = page.locator('#mm-review-outline');
  await outline.waitFor();
  await tabPanel.getByText('Group settings').click();
  await tabPanel.getByLabel('Dim surrounding artwork').check();
  await tabPanel.locator('#mm-practice').click();
  await page.getByLabel('Cell size').selectOption('40');
  await page.getByRole('button', { name: 'Use 40 px' }).click();
  await tabPanel.locator('#mm-review-screen').click();
  const position = tabPanel.locator('#mm-review-screen');
  await position.getByText('Screen 1/4 · 357 pixels').waitFor();
  await tabPanel.getByRole('button', { name: 'Next screen' }).click();
  await position.getByText('Screen 2/4 · 357 pixels').waitFor();

  // The second screen's centre is the anchor, even when page numbers change.
  const anchor = tileToLatLng(1024, 1024, 60.5, 75.5);
  const inspect = async (pageText, above = false) => {
    await position.getByText(pageText).waitFor();
    await page.waitForFunction(
      ({ anchor, above }) => {
        const map = window.mmmap;
        const root = document.querySelector('marukyu-marble-ui').shadowRoot;
        const canvas = root.querySelector('#mm-review-outline');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const dock = document
          .querySelector('.fixture-pixel, .fixture-legacy')
          .getBoundingClientRect();
        const p = map.project(anchor);
        const read = (x, y) => ctx.getImageData(x, y, 1, 1).data[3];
        if (map.isMoving() || read(dock.left + 145, dock.top + 50) || !read(500, 400)) return false;
        if (p.x < 0 || p.x >= canvas.width || p.y < 0 || p.y >= canvas.height) return false;
        if (Math.abs(read(p.x, p.y) - 33) > 2) return false;
        // The target fill and outline must stop above the paint hint, even
        // if the canvas itself happens to be clipped at the palette edge.
        const strip = ctx.getImageData(p.x, 0, 1, canvas.height).data;
        for (let y = 0; y < canvas.height; y++) {
          const alpha = strip[y * 4 + 3];
          if (alpha !== 0 && alpha !== 122 && (above ? y < dock.bottom + 50 : y > dock.top - 50))
            return false;
        }
        return Math.abs((512 * 2 ** map.getZoom()) / 2048000 - 40) < 0.01;
      },
      { anchor, above }
    );
  };
  const open = async (skin, expanded) =>
    page.evaluate(
      ({ html, height }) => {
        const host = document.createElement('div');
        host.innerHTML = html;
        const dock = host.firstElementChild;
        dock.style.cssText += ';bottom:18px;height:' + height + 'px;background:white';
        dock.querySelector('.grid').style.cssText =
          'display:grid;grid-template-columns:repeat(32,1fr)';
        for (const b of dock.querySelectorAll('.grid button')) b.style.height = '28px';
        document.querySelector('.fixture-pixel, .fixture-legacy')?.remove();
        document.body.append(dock);
      },
      { html: paintPanel(skin, expanded), height: expanded ? 154 : 120 }
    );
  await open('pixel', false);
  await inspect('Screen 2/5');
  const dock = page.locator('.fixture-pixel, .fixture-legacy');
  await dock.evaluate((el) => (el.style.height = '154px'));
  await inspect('Screen 3/6');
  await page.getByRole('button', { name: 'Move palette up' }).click();
  await inspect('Screen 3/6', true);
  await page.getByRole('button', { name: 'Move palette down' }).click();
  await inspect('Screen 3/6');
  await open('legacy', false);
  await inspect('Screen 2/5');
  await dock.evaluate((el) => el.remove());
  await position.getByText('Screen 2/4 · 357 pixels').waitFor();
  await tabPanel.locator('#mm-review-go').click();
  await position.getByText('Work by screen').waitFor();
  const edge = tileToLatLng(1024, 1024, 60, 118);
  await page.waitForFunction((p) => {
    const map = window.mmmap;
    return !map.isMoving() && Math.abs(map.project(p).y - 739) < 1;
  }, edge);
  await open('pixel', true);
  await page.waitForFunction((p) => {
    const map = window.mmmap;
    const palette = document.querySelector('.fixture-pixel').getBoundingClientRect();
    return !map.isMoving() && Math.abs(map.project(p).y - (palette.top - 56)) < 1;
  }, edge);
  // A manual pan hands control back to the painter, even if they subsequently
  // close the palette or leave Correction.
  const center = await page.evaluate(() => {
    const map = window.mmmap;
    map.panBy([0, 25], { duration: 0 }, { originalEvent: new MouseEvent('mousemove') });
    return map.getCenter().toArray();
  });
  await dock.evaluate((el) => el.remove());
  await page.waitForTimeout(220);
  assert.deepEqual(await page.evaluate(() => window.mmmap.getCenter().toArray()), center);
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});

testBoth(
  'returning to Work preserves visible dots when the board layer is reinserted during painting',
  async (t, renderer) => {
    const page = await extension(t);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    let requests = 0;
    const board = await png(page, 1000, 1000, 'white');
    await mockTiles(page, () => {
      requests++;
      return board;
    });
    await installMap(page, renderer);
    await upload(page, await png(page, 12, 12, 'black'), [1024, 1024, 0, 0]);
    const dot = async () => {
      await waitForLayers(page, 1, renderer);
      return (await sampleSeam(page))[3];
    };
    const expected = [0, 0, 0, 255];
    assert.deepEqual(await dot(), expected);
    const initial = requests;
    const correction = await tab(page, 'Correction');
    await page.locator('#mm-review-outline').waitFor();
    const start = await page.evaluate(() => window.mmmap.getZoom());
    await correction.locator('#mm-review-screen').click();
    await page.waitForFunction(
      (zoom) => window.mmmap.getZoom() > zoom && !window.mmmap.isMoving(),
      start
    );
    // Simulate a stale board-only frame while leaving all sources and layers
    // intact. The test must not force a repaint after switching to Work.
    await page.evaluate(async () => {
      const map = window.mmmap;
      const settled = map.once('idle');
      map.triggerRepaint();
      await settled;
      const gl = map.getCanvas().getContext('webgl2');
      const saved = gl.getParameter(gl.COLOR_CLEAR_VALUE);
      gl.clearColor(1, 1, 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.clearColor(...saved);
    });
    await tab(page, 'Work');
    await page.locator('#mm-review-outline').waitFor({ state: 'detached' });
    await page.waitForFunction(
      (target) => {
        const map = window.mmmap;
        const p = map.project(target);
        const canvas = map.getCanvas();
        const gl = canvas.getContext('webgl2');
        const pixel = new Uint8Array(4);
        gl.readPixels(
          Math.floor(p.x),
          canvas.height - 1 - Math.floor(p.y),
          1,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixel
        );
        return pixel[0] === 0 && pixel[1] === 0 && pixel[2] === 0 && pixel[3] === 255;
      },
      tileToLatLng(1024, 1024, 6.5, 6.5)
    );
    await page.evaluate((zoom) => {
      window.mmmap.jumpTo({ center: [0, 0], zoom });
    }, start);
    assert.deepEqual(await dot(), expected, 'normal round trip');
    await tab(page, 'Correction');
    await page.locator('#mm-review-outline').waitFor();
    // The host can reorder its own raster without deleting any extension sources.
    await page.evaluate(() => {
      window.mmmap.moveLayer('pixel-art-layer', 'hotspots-halo');
    });
    await tab(page, 'Work');
    await page.locator('#mm-review-outline').waitFor({ state: 'detached' });
    assert.deepEqual(await dot(), expected, 'the live board must not cover the template');
    const order = await page.evaluate(() => window.mmmap.getLayersOrder());
    const visible = order.slice(
      order.indexOf('pixel-art-layer') + 1,
      order.indexOf('hotspots-halo')
    );
    assert.deepEqual(visible, [
      renderer === 'webgl' ? 'mm-template-dots' : 'mm-template-1024-1024',
    ]);
    await tab(page, 'Correction');
    await page.getByRole('button', { name: 'Temporarily hide active templates' }).click();
    await waitForLayers(page, 0, renderer);
    await tab(page, 'Work');
    await page.getByRole('button', { name: 'Show active templates' }).waitFor();
    await waitForLayers(page, 0, renderer);
    assert.deepEqual(
      (await sampleSeam(page))[3],
      [255, 255, 255, 255],
      'explicit hiding survives a tab change'
    );
    await page.getByRole('button', { name: 'Show active templates' }).click();
    assert.deepEqual(await dot(), expected);
    assert.equal(requests, initial);
    assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
    await page.evaluate(() => window.mmmap.remove());
  }
);

test('work area captures only the unobstructed MapLibre pixels and uses the same screen size as Correction', async (t) => {
  const page = await extension(t, {
    html: paintPanel('pixel') + '<style>.fixture-pixel{height:158px}</style>',
  });
  let requests = 0;
  const board = await png(page, 1000, 1000, 'white');
  await mockTiles(page, () => {
    requests++;
    return board;
  });
  await installMap(page, 'canvas');
  // This 400 × 240 image covers the complete 1200 × 720 canvas at 3 CSS px per cell.
  await upload(page, await png(page, 400, 240, 'black'), [1023, 1023, 800, 880]);
  const templates = await tab(page, 'Templates');
  await page.locator('#bm-button-move').waitFor();
  const panel = await page.locator('#bm-overlay').boundingBox();
  const dock = await page.locator('.fixture-pixel').boundingBox();
  const progress = page.locator('#bm-top-progress-bar');
  const bar = (await progress.isVisible()) ? await progress.boundingBox() : null;
  const left = panel.x + panel.width,
    top = bar ? bar.y + bar.height : 0;
  const edge = (px) => Math.max(0, Math.ceil(px / 3 - 0.5));
  const camera = () => page.evaluate(() => [window.mmmap.getCenter(), window.mmmap.getZoom()]);
  const start = await camera();
  const initial = requests;
  await templates.getByRole('button', { name: 'Work area for fixture' }).click();
  const dialog = page.getByRole('dialog', { name: 'Work area', exact: true });
  await dialog.getByText('Refine edges').click();
  assert.deepEqual(
    await dialog
      .getByRole('spinbutton')
      .evaluateAll((fields) => fields.map((f) => f.valueAsNumber)),
    [edge(left), edge(top), 400 - edge(left), edge(dock.y) - edge(top)]
  );
  await dialog.getByRole('button', { name: 'Blocks', exact: true }).click();
  const picker = dialog.getByLabel('Block size');
  await picker.selectOption('screen');
  const cols = Math.floor((1200 - left) / 24) - 2;
  const rows = Math.min(cols, Math.floor((dock.y - 56 - top - 24) / 24));
  assert.equal(
    await picker.locator('option:checked').innerText(),
    'One screen · ' + cols + ' × ' + rows
  );
  await dialog.getByText('Cancel').click();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(await camera(), start);
  assert.equal(requests, initial);
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});

testBoth(
  'work area crops and restores the same visible chunk without refetching the board',
  async (t, renderer) => {
    const page = await extension(t);
    let requests = 0;
    const board = await png(page, 1000, 1000, 'white');
    await mockTiles(page, () => {
      requests++;
      return board;
    });
    await installMap(page, renderer);
    const initial = requests;
    await upload(page, await png(page, 4, 1, 'black'), [1024, 1024, 0, 0]);
    async function check(values) {
      await waitForLayers(page, 1, renderer);
      await page.waitForFunction((expected) => {
        const canvas = window.mmmap.getCanvas();
        const gl = canvas.getContext('webgl2');
        const pixels = new Uint8Array(4 * 12);
        gl.readPixels(
          canvas.width / 2,
          canvas.height / 2 - 2,
          12,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixels
        );
        return expected.every((value, i) => pixels[4 * (3 * i + 1)] === value);
      }, values);
      assert.equal(requests, initial);
    }
    await check([0, 0, 0, 0]);
    const templates = await tab(page, 'Templates');
    const button = templates.getByRole('button', { name: 'Work area for fixture' });
    await button.click();
    const dialog = page.getByRole('dialog', { name: 'Work area', exact: true });
    await dialog.getByLabel('Left').fill('1');
    await dialog.getByLabel('Width').fill('2');
    await dialog.getByText('Use area').click();
    await dialog.waitFor({ state: 'hidden' });
    await check([255, 0, 0, 255]);
    await button.click();
    await dialog.getByText('Show full template').click();
    await dialog.waitFor({ state: 'hidden' });
    await check([0, 0, 0, 0]);
    assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
    await page.evaluate(() => window.mmmap.remove());
  }
);

test('pixel locator follows the zoom and clears every corner on a narrow map at maximum zoom', async (t) => {
  const page = await extension(t);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await mockTiles(page, await png(page, 1000, 1000, null));
  await installMap(page, 'canvas');
  await upload(page, await png(page, 1, 1, 'black'), [1024, 1024, 20, 20]);
  await page.locator('#bm-mini-tracker').getByText('1 left', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Minimize Marukyu Marble' }).click();
  const center = tileToLatLng(1024, 1024, 20.5, 20.5);
  await page.evaluate((center) => {
    const map = window.mmmap;
    map.getContainer().style.cssText = 'width:320px;height:520px';
    map.resize();
    map.setMaxZoom(19.5);
    const start = map.getZoom();
    const root = document.querySelector('marukyu-marble-ui').shadowRoot;
    window.trackedDuringZoom = false;
    map.on('move', () => {
      if (map.getZoom() <= start || map.getZoom() >= map.getMaxZoom()) return;
      // Sample after Vue has applied the map event to the marker.
      requestAnimationFrame(() => {
        const box = root.querySelector('#bm-pixel-locator')?.getBoundingClientRect();
        const p = map.project(center);
        if (
          box &&
          map.isMoving() &&
          Math.hypot(box.x + box.width / 2 - p.x, box.y + box.height / 2 - p.y) < 1
        )
          window.trackedDuringZoom = true;
      });
    });
  }, center);
  await page.locator('#bm-button-missing-pixels').click();
  await page.getByRole('dialog').getByTitle('Go to pixel 20, 20').click();
  await page.waitForFunction(() => {
    const map = window.mmmap;
    return !map.isMoving() && Math.abs(map.getZoom() - map.getMaxZoom()) < 1e-6;
  });
  assert.ok(await page.evaluate(() => window.trackedDuringZoom));
  const corners = [20, 21].flatMap((x) => [20, 21].map((y) => tileToLatLng(1024, 1024, x, y)));
  const gaps = await page.locator('#bm-pixel-locator').evaluate((ring, corners) => {
    const box = ring.getBoundingClientRect();
    const innerRadius = box.width / 2 - parseFloat(getComputedStyle(ring).borderWidth) - 3;
    return corners.map((corner) => {
      const point = window.mmmap.project(corner);
      return (
        innerRadius - Math.hypot(point.x - box.x - box.width / 2, point.y - box.y - box.height / 2)
      );
    });
  }, corners);
  for (const gap of gaps) assert.ok(Math.abs(gap - 6) < 0.5, JSON.stringify(gaps));
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});
