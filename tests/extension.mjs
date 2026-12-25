// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

// Load the production build into an empty profile. Never send fixture traffic to Wplace.
export async function extension(t, { width = 1366, height = 768, html = '' } = {}) {
  const path = resolve('.output/chrome-mv3');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    viewport: { width, height },
    args: [`--disable-extensions-except=${path}`, `--load-extension=${path}`],
  });
  t.after(() => context.close());
  const [page] = context.pages();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, [], 'Unhandled page errors'));

  await context.route('**/*', route => {
    const req = route.request();
    // Firefox MV2 injects the app without a script URL. Neither build may
    // depend on fetching CSS from the page after the extension starts.
    if (req.url().startsWith('chrome-extension:')) {
      if (req.url().endsWith('.css')) return route.abort();
      return route.continue();
    }
    if (req.url() === 'https://wplace.live/' && req.isNavigationRequest()) {
      return route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><body style="margin:0"><div id="map">
          <canvas class="maplibregl-canvas" width="1000" height="1000"></canvas>
          </div>${html}</body>`,
      });
    }
    return route.abort();
  });
  await page.goto('https://wplace.live/');
  await page.locator('#bm-overlay').waitFor();
  return page;
}

export async function png(page, width, height, background, pixels = []) {
  const encoded = await page.evaluate(({ width, height, background, pixels }) => {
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
  }, { width, height, background, pixels });
  return Buffer.from(encoded, 'base64');
}

export async function upload(page, buffer, coords, name = 'fixture.png') {
  await page.locator('#bm-input-file-template').setInputFiles({ name, buffer, mimeType: 'image/png' });
  for (const [index, value] of coords.entries()) {
    await page.locator('#bm-contain-inputs input').nth(index).fill(String(value));
  }
  await page.locator('#bm-button-create').click();
  await page.waitForFunction(() => {
    const root = document.querySelector('marukyu-marble-ui').shadowRoot;
    return !root.querySelector('#bm-input-file-template').files.length;
  });
}

export async function mockTiles(page, image) {
  await page.route('**/tiles/**', route => route.fulfill({
    contentType: 'image/png',
    headers: { 'access-control-allow-origin': '*' },
    body: typeof image === 'function' ? image(route.request().url()) : image,
  }));
}

// Read individual output pixels through the same fetch path as MapLibre.
export function tile(page, x, y, points = []) {
  return page.evaluate(async ({ x, y, points }) => {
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
  }, { x, y, points });
}

export async function downloadFile(page, button) {
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const data of stream) chunks.push(data);
  return { name: download.suggestedFilename(), buffer: Buffer.concat(chunks) };
}

export async function importFile(page, data, name = 'templates.json') {
  await page.locator('#bm-button-import').click();
  const dialog = page.getByRole('dialog', { name: 'Import Templates' });
  const [picker] = await Promise.all([
    page.waitForEvent('filechooser'),
    dialog.locator('#bm-import-drop').click(),
  ]);
  await picker.setFiles({ name, buffer: Buffer.from(JSON.stringify(data)), mimeType: 'application/json' });
  await dialog.waitFor({state:'hidden'});
}
