// SPDX-License-Identifier: MPL-2.0
// Optional offline WebGL check. Use the host's MapLibre build, never bundle it
// into the extension or contact a real tile server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { extension, mockTiles, png, upload } from './extension.mjs';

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
    window.overlayIds = () =>
      map
        .getStyle()
        .layers.map((layer) => layer.id)
        .filter((id) => id.startsWith('mm-template-'));
    await map.once('idle');
    if (window.mmmap !== map) throw new Error('The extension did not capture MapLibre');
  });
}

async function waitForLayers(page, count) {
  await page.waitForFunction((count) => {
    const ids = window.overlayIds();
    return ids.length === count && ids.every((id) => window.mmmap.isSourceLoaded(id));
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
  const order = await page.evaluate(() => window.mmmap.getStyle().layers.map((layer) => layer.id));
  assert.equal(order.indexOf('hotspots-halo') - order.indexOf('pixel-art-layer'), 5);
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

test('leaving diagnostics never draws a second template over the previous board', async (t) => {
  const page = await extension(t);
  const board = await png(page, 1000, 1000, 'white');
  let hold;
  await page.route('**/tiles/**', async (route) => {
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
  await waitForLayers(page, 0);
  await page.waitForFunction(() => window.mmmap.isSourceLoaded('pixel-art-layer'));
  await waitForLayers(page, 0);
  const marked = await sampleSeam(page);
  assert.notDeepEqual(marked, initial);
  let release;
  hold = new Promise((resolve) => {
    release = resolve;
  });
  try {
    const fetching = page.waitForRequest('**/tiles/**');
    await toggle.click();
    await fetching;
    await page.evaluate(async () => {
      // Give IndexedDB and the canvas decoder time to finish while every
      // replacement board tile is held back.
      for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
    });
    assert.deepEqual(await sampleSeam(page), marked);
  } finally {
    release();
  }
  await waitForLayers(page, 1);
  assert.deepEqual(await sampleSeam(page), initial);
  assert.deepEqual(await page.evaluate(() => window.mapErrors), []);
  await page.evaluate(() => window.mmmap.remove());
});
