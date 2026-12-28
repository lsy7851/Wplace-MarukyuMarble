// SPDX-License-Identifier: MPL-2.0
// A signed Firefox binary can run an unpacked extension via WebDriver BiDi.
// Use an empty profile and fulfill Wplace requests locally, just as in extension.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { addHostStyles, hostButtonStyle, panelMetrics } from './host-styles.mjs';
import { installCanvasMap } from './canvas-map.mjs';
import { trackProgressWorker } from './progress-worker.mjs';

const binary =
  process.env.FIREFOX_BIN ||
  (process.platform === 'darwin' ? '/Applications/Firefox.app/Contents/MacOS/firefox' : 'firefox');
const origin = 'https://wplace.live/';

async function startFirefox(t) {
  const profile = await mkdtemp(join(tmpdir(), 'marukyu-firefox-'));
  const child = spawn(binary, [
    '-no-remote',
    '-profile',
    profile,
    '--headless',
    '--remote-debugging-port=0',
    'about:blank',
  ]);
  let socket;
  const closed = new Promise((resolve) => child.once('close', resolve));
  t.after(async () => {
    socket?.close();
    if (child.exitCode === null) child.kill();
    await closed;
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  });
  const endpoint = await new Promise((resolve, reject) => {
    const ready = (chunk) => {
      const url = chunk
        .toString()
        .match(/WebDriver BiDi listening on (ws:\/\/(?:127\.0\.0\.1|localhost):\d+)/);
      if (url) resolve(url[1] + '/session');
    };
    child.stdout.on('data', ready);
    child.stderr.on('data', ready);
    child.once('error', reject);
    child.once('exit', () =>
      reject(new Error('Firefox closed before startup. Check FIREFOX_BIN.'))
    );
  });
  socket = new WebSocket(endpoint);
  const pending = new Map();
  let seq = 0;
  await once(socket, 'open');
  function send(method, params = {}) {
    const id = ++seq;
    return new Promise((resolve, reject) => {
      pending.set(id, (message) => {
        if (message.error) reject(new Error(method + ' failed. ' + message.message));
        else resolve(message.result);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  const fixtures = new Map([
    [
      origin,
      {
        mime: 'text/html',
        body: {
          type: 'string',
          value:
            '<!doctype html><body><div id="map"><canvas class="maplibregl-canvas"></canvas></div>',
        },
      },
    ],
  ]);
  async function intercept({ request, url }) {
    if (!url.startsWith('http')) return send('network.continueRequest', { request });
    const response = fixtures.get(url);
    if (!response) return send('network.failRequest', { request });
    return send('network.provideResponse', {
      request,
      statusCode: 200,
      headers: [{ name: 'Content-Type', value: { type: 'string', value: response.mime } }],
      body: response.body,
    });
  }
  const errors = [];
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === 'network.beforeRequestSent' && message.params.isBlocked) {
      intercept(message.params.request).catch((error) => errors.push(error.message));
      return;
    }
    pending.get(message.id)?.(message);
    pending.delete(message.id);
  };
  const session = await send('session.new', { capabilities: { alwaysMatch: {} } });
  t.diagnostic('Firefox ' + session.capabilities.browserVersion);
  const {
    contexts: [{ context }],
  } = await send('browsingContext.getTree');
  const { extension } = await send('webExtension.install', {
    extensionData: { type: 'path', path: resolve('.output/firefox-mv2') },
  });
  assert.equal(extension, '{6063830c-b527-43b8-b55a-4d1ea1e3e860}');
  await send('session.subscribe', { events: ['network.beforeRequestSent'] });
  await send('network.addIntercept', { phases: ['beforeRequestSent'] });
  await send('browsingContext.navigate', { context, url: origin, wait: 'complete' });

  async function evaluate(fn, ...args) {
    const expression = '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')';
    const reply = await send('script.evaluate', {
      expression,
      target: { context },
      awaitPromise: true,
    });
    assert.notEqual(reply.type, 'exception', reply.exceptionDetails?.text);
    return reply.result.value;
  }
  async function until(predicate) {
    for (let i = 0; i < 60; i++) {
      if (await evaluate(predicate)) return;
      await wait(100);
    }
    assert.fail('Firefox timed out waiting for ' + predicate);
  }
  return { send, fixtures, context, errors, evaluate, until };
}

// The following callbacks execute in the synthetic page.
function ready() {
  return Boolean(
    document.querySelector('marukyu-marble-ui')?.shadowRoot.querySelector('#bm-overlay')
  );
}
async function upload() {
  const ui = document.querySelector('marukyu-marble-ui').shadowRoot;
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 1;
  const ctx = canvas.getContext('2d');
  ctx.fillRect(0, 0, 2, 1);
  const file = new File([await new Promise((resolve) => canvas.toBlob(resolve))], 'Two tiles.png', {
    type: 'image/png',
  });
  const data = new DataTransfer();
  data.items.add(file);
  const input = ui.querySelector('#bm-input-file-template');
  input.files = data.files;
  input.dispatchEvent(new Event('change'));
  ui.querySelectorAll('#bm-contain-inputs input').forEach((field, index) => {
    field.value = [1000, 1001, 999, 0][index];
    field.dispatchEvent(new Event('input'));
  });
  await Promise.resolve();
  ui.querySelector('#bm-button-create').click();
  canvas.width = canvas.height = 1000;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, 1000, 1000);
  return canvas.toDataURL().split(',')[1];
}

async function sample(x, px) {
  const response = await fetch('/files/s0/tiles/' + x + '/1001.png');
  const bitmap = await createImageBitmap(await response.blob());
  const ctx = new OffscreenCanvas(1, 1).getContext('2d');
  ctx.drawImage(bitmap, px, 1, 1, 1, 0, 0, 1, 1);
  return [bitmap.width, ...ctx.getImageData(0, 0, 1, 1).data].join(',');
}

test(
  'Firefox keeps styles, sync storage and a cross-tile template across reload',
  { timeout: 45000 },
  async (t) => {
    const { send, context, errors, fixtures, evaluate, until } = await startFirefox(t);
    await until(ready);
    const style = await evaluate(() => {
      const root = document.querySelector('marukyu-marble-ui').shadowRoot;
      const panel = root.querySelector('#bm-overlay');
      return [
        getComputedStyle(panel).position,
        panel.offsetWidth,
        getComputedStyle(root.querySelector('#bm-input-tx')).appearance,
      ].join(',');
    });
    assert.equal(style, 'fixed,320,textfield');
    await evaluate(() => chrome.storage.sync.set({ mmSmokeTest: 'saved' }));
    const png = await evaluate(upload);
    for (const x of [1000, 1001])
      fixtures.set(origin + 'files/s0/tiles/' + x + '/1001.png', {
        mime: 'image/png',
        body: { type: 'base64', value: png },
      });
    await until(
      () =>
        !document
          .querySelector('marukyu-marble-ui')
          .shadowRoot.querySelector('#bm-input-file-template').files.length
    );
    assert.equal(await evaluate(sample, 1000, 2998), '3000,0,0,0,255');
    await send('browsingContext.reload', { context, wait: 'complete' });
    await until(ready);
    assert.equal(
      await evaluate(async () => (await chrome.storage.sync.get('mmSmokeTest')).mmSmokeTest),
      'saved'
    );
    assert.equal(await evaluate(sample, 1001, 1), '3000,0,0,0,255');
    assert.equal(await evaluate(sample, 1001, 4), '3000,255,255,255,255');
    // A late MapLibre connection must stop returning the cached composition.
    await evaluate(trackProgressWorker);
    await evaluate(installCanvasMap);
    await evaluate(() => {
      window.mmmap.getBounds = () => ({
        getWest: () => -4.1,
        getEast: () => -4,
        getNorth: () => 4.1,
        getSouth: () => 3.9,
      });
      window.mmmap.fire('moveend');
    });
    await until(() => window.mmmap.canvases().length === 2);
    assert.equal(await evaluate(sample, 1001, 1), '1000,255,255,255,255');
    await until(() => window.progressWorker.results.length === 1);
    assert.equal(await evaluate(() => window.progressWorker.results[0][0].wrong), 1);
    assert.equal(
      await evaluate(() => {
        const { canvas } = window.mmmap.getSource('mm-template-1001-1001');
        const data = canvas.getContext('2d').getImageData(1, 1, 1, 1).data;
        return [canvas.width, ...data].join(',');
      }),
      '3000,0,0,0,255'
    );
    // Check both the worker transfer and the visible result in Firefox.
    await evaluate(() => {
      document.querySelector('marukyu-marble-ui').shadowRoot.querySelector('#bm-button-error-map').click();
    });
    await until(() => window.progressWorker.results.length === 2);
    await until(() => window.mmmap.canvases().some(({canvas}) => {
      const corner = canvas.getContext('2d').getImageData(0, 0, 1, 1).data;
      return corner[0] === 255 && corner[3] === 204;
    }));
    assert.equal(await evaluate(sample, 1001, 1), '1000,255,255,255,255');
    await evaluate(() => {
      const ui = document.querySelector('marukyu-marble-ui').shadowRoot;
      ui.querySelector('#bm-button-settings-direct').click();
    });
    await until(() =>
      document.querySelector('marukyu-marble-ui').shadowRoot.querySelector('#bm-canvas-tile-limit')?.value === '12'
    );
    await evaluate(async () => {
      const ui = document.querySelector('marukyu-marble-ui').shadowRoot;
      const field = ui.querySelector('#bm-canvas-tile-limit');
      field.value = '1';
      field.dispatchEvent(new Event('input'));
      await Promise.resolve();
      [...ui.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Apply Settings').click();
    });
    await until(() => window.mmmap.canvases().length === 1);
    assert.equal(await evaluate(sample, 1000, 999), '1000,255,255,255,255');
    // The error map is still on. Its 80% red marker covers the black dot.
    assert.equal(await evaluate(sample, 1001, 1), '3000,204,0,0,255');
    assert.equal(
      await evaluate(async () => (await chrome.storage.sync.get('mmCanvasTileLimit')).mmCanvasTileLimit),
      1
    );
    assert.deepEqual(errors, []);
  }
);

test('Firefox keeps page and extension styles separate', { timeout: 45000 }, async (t) => {
  const { evaluate, until, errors } = await startFirefox(t);
  await until(ready);
  assert.equal(await evaluate(hostButtonStyle), 'dashed rgb(200, 5, 80)');
  const before = await evaluate(panelMetrics);
  await evaluate(addHostStyles);
  assert.deepEqual(JSON.parse(await evaluate(panelMetrics)), JSON.parse(before));
  await evaluate(() => {
    const root = document.querySelector('marukyu-marble-ui').shadowRoot;
    root.querySelector('#bm-button-settings-direct').click();
  });
  await until(() => {
    const root = document.querySelector('marukyu-marble-ui').shadowRoot;
    const close = root.querySelector('[role="dialog"] [aria-label="Close"]');
    if (!close) return false;
    const rect = close.getBoundingClientRect();
    return root.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === close;
  });
  assert.deepEqual(errors, []);
});

test(
  'Firefox restores a saved Wplace view alongside older favorites',
  { timeout: 45000 },
  async (t) => {
    const { send, context, errors, evaluate, until } = await startFirefox(t);
    await until(ready);
    await evaluate(async () => {
      await chrome.storage.sync.set({
        'bm-location-favorites': [{ primaryName: 'Legacy', lat: 1, lon: 2 }],
      });
      window.mmmap = { getCenter: () => ({ lat: 0, lng: 126.91 }), getZoom: () => 16.375 };
      document
        .querySelector('marukyu-marble-ui')
        .shadowRoot.querySelector('#bm-button-favorites')
        .click();
    });
    await until(
      () =>
        !!document
          .querySelector('marukyu-marble-ui')
          .shadowRoot.querySelector('[title="Go to Legacy"]')
    );
    await evaluate(() => {
      const ui = document.querySelector('marukyu-marble-ui').shadowRoot;
      [...ui.querySelectorAll('[role="dialog"] button')]
        .find((b) => b.textContent.trim() === 'Save current view')
        .click();
    });
    await until(
      () => !!document.querySelector('marukyu-marble-ui').shadowRoot.querySelector('#location-name')
    );
    await evaluate(async () => {
      const ui = document.querySelector('marukyu-marble-ui').shadowRoot;
      const input = ui.querySelector('#location-name');
      input.value = 'Saved map';
      input.dispatchEvent(new Event('input'));
      await Promise.resolve();
      input.form.requestSubmit();
    });
    await until(
      () =>
        !!document
          .querySelector('marukyu-marble-ui')
          .shadowRoot.querySelector('[title="Go to Saved map"]')
    );
    await send('browsingContext.reload', { context, wait: 'complete' });
    await until(ready);
    await evaluate(() => {
      window.mmmap = {
        flyTo: ({ center, zoom }) => {
          window.lastView = [...center, zoom].join(',');
        },
      };
      document
        .querySelector('marukyu-marble-ui')
        .shadowRoot.querySelector('#bm-button-favorites')
        .click();
    });
    await until(
      () =>
        !!document
          .querySelector('marukyu-marble-ui')
          .shadowRoot.querySelector('[title="Go to Saved map"]')
    );
    assert.equal(
      await evaluate(() => {
        const ui = document.querySelector('marukyu-marble-ui').shadowRoot;
        ui.querySelector('[title="Go to Saved map"]').click();
        return ui.querySelectorAll('[title^="Go to "]').length;
      }),
      2
    );
    await until(() => Boolean(window.lastView));
    assert.equal(await evaluate(() => window.lastView), '126.91,0,16.375');
    assert.deepEqual(errors, []);
  }
);
