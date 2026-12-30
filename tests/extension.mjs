// SPDX-License-Identifier: MPL-2.0
import { tab, openImport } from './workspace.mjs';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { after } from 'node:test';
import { chromium } from 'playwright';
import { createMemoryGuard } from './memory-guard.mjs';

const fixtureUrl = 'https://wplace.live/';
const memory = process.platform === 'darwin' ? createMemoryGuard() : null;
let session;
let monitor;

async function launch() {
  const path = resolve('.output/chrome-mv3');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    locale: 'en-US',
    offline: true,
    serviceWorkers: 'block',
    args: [
      '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND',
      `--disable-extensions-except=${path}`,
      `--load-extension=${path}`,
    ],
  });
  try {
    // Local page routes take precedence. Deny everything else, including
    // requests from a popup or a worker without an explicit fixture.
    await context.route('**/*', (route) => {
      const url = route.request().url();
      if (url.startsWith('chrome-extension:') && !url.endsWith('.css')) return route.continue();
      return route.abort('blockedbyclient');
    });
    await context.routeWebSocket('**/*', (socket) => socket.close());
    const origins = new Set();
    context.on('request', (request) => {
      if (request.isNavigationRequest() && /^https?:/.test(request.url())) {
        origins.add(new URL(request.url()).origin);
      }
    });
    if (memory) {
      monitor = setInterval(() => {
        try {
          memory.check();
        } catch (error) {
          clearInterval(monitor);
          void context.close({ reason: error.message }).catch(() => {});
        }
      }, 1000).unref();
    }
    return { context, origins, busy: false };
  } catch (error) {
    await context.close();
    throw error;
  }
}

after(async () => {
  clearInterval(monitor);
  if (session) await (await session).context.close();
  if (session) memory?.check();
});

async function reset(state) {
  const { context, origins, manifest } = state;
  // Leave a clean blank tab so closing the last tested page cannot quit
  // Chromium. Drop the old documents, Workers and page-specific routes first.
  const pages = context.pages();
  const blank = await context.newPage();
  await Promise.all(pages.map((page) => page.close()));
  const tab = await context.newCDPSession(blank);
  try {
    for (const origin of origins) {
      await tab.send('Storage.clearDataForOrigin', { origin, storageTypes: 'all' });
    }
    await tab.send('Network.clearBrowserCache');
    await context.clearCookies();
    await context.clearPermissions();
  } finally {
    await tab.detach();
  }
  // Clear the extension from its own local origin, independently of any
  // mocks or broken storage bridges left behind in the tested document.
  await blank.goto(manifest);
  await blank.evaluate(async () => {
    for (const area of [chrome.storage.local, chrome.storage.sync, chrome.storage.session]) {
      if ((await area.getKeys()).length) await area.clear();
    }
  });
  origins.clear();
  state.busy = false;
}

export async function extension(t, { width = 1366, height = 768, html = '' } = {}) {
  await memory?.ready();
  session ??= launch();
  const state = await session;
  assert.ok(!state.busy, 'Browser cases must run serially with a successful reset');
  state.busy = true;
  const errors = [];
  t.after(async () => {
    await reset(state);
    assert.deepEqual(errors, [], 'Unhandled page errors');
  });
  const [page] = state.context.pages();
  page.setDefaultTimeout(5000);
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width, height });
  await page.route(fixtureUrl, (route) => {
    if (!route.request().isNavigationRequest()) return route.abort();
    return route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><body style="margin:0"><div id="map">
        <canvas class="maplibregl-canvas" width="1000" height="1000"></canvas>
        </div>${html}</body>`,
    });
  });
  await page.goto(fixtureUrl);
  await page.locator('#bm-overlay').waitFor();
  if (!state.manifest) {
    const script = page.locator('script[src^="chrome-extension://"][src$="/vue-app.js"]');
    state.manifest = new URL('/manifest.json', await script.getAttribute('src')).href;
  }
  return page;
}

export async function png(page, width, height, background, pixels = []) {
  const encoded = await page.evaluate(
    ({ width, height, background, pixels }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (background) {
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, width, height);
      }
      for (const [x, y, color] of pixels) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
      return canvas.toDataURL().split(',')[1];
    },
    { width, height, background, pixels }
  );
  return Buffer.from(encoded, 'base64');
}

export async function upload(page, buffer, coords, name = 'fixture.png') {
  await tab(page, 'Templates');
  await page
    .locator('#bm-input-file-template')
    .setInputFiles({ name, buffer, mimeType: 'image/png' });
  for (const [index, value] of coords.entries()) {
    await page.locator('#bm-contain-inputs input').nth(index).fill(String(value));
  }
  // Many overlay fixtures use exact CSS colors (e.g. pure red). Keep their
  // original RGB so the renderer tests remain independent of quantization.
  await page.locator('#bm-button-create:enabled').waitFor();
  const original = page.locator('#bm-import-colors input[value="original"]');
  if (await original.isVisible()) await original.check();
  await page.locator('#bm-button-create').click();
  await page.waitForFunction(() => {
    const root = document.querySelector('marukyu-marble-ui').shadowRoot;
    return !root.querySelector('#bm-input-file-template').files.length;
  });
}

export async function mockTiles(page, image) {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({
      contentType: 'image/png',
      headers: { 'access-control-allow-origin': '*' },
      body: typeof image === 'function' ? image(route.request().url()) : image,
    })
  );
}

// Read individual output pixels through the same fetch path as MapLibre.
export function tile(page, x, y, points = []) {
  return page.evaluate(
    async ({ x, y, points }) => {
      const response = await fetch(`https://backend.wplace.live/files/s0/tiles/${x}/${y}.png`);
      const image = await createImageBitmap(await response.blob());
      const ctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
      const samples = points.map(([px, py]) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.drawImage(image, px, py, 1, 1, 0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data];
      });
      const width = image.width;
      image.close();
      return { width, samples };
    },
    { x, y, points }
  );
}

export async function downloadFile(page, button) {
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const data of stream) chunks.push(data);
  return { name: download.suggestedFilename(), buffer: Buffer.concat(chunks) };
}

export async function importFile(page, data, name = 'templates.json') {
  await openImport(page);
  const dialog = page.getByRole('dialog', { name: 'Import Templates' });
  const [picker] = await Promise.all([
    page.waitForEvent('filechooser'),
    dialog.locator('#bm-import-drop').click(),
  ]);
  await picker.setFiles({
    name,
    buffer: Buffer.from(JSON.stringify(data)),
    mimeType: 'application/json',
  });
  await dialog.waitFor({ state: 'hidden' });
}
