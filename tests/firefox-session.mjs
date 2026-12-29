// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import { after } from 'node:test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const binary =
  process.env.FIREFOX_BIN ||
  (process.platform === 'darwin' ? '/Applications/Firefox.app/Contents/MacOS/firefox' : 'firefox');
export const origin = 'https://wplace.live/';

let session;
let shutdown;

after(async () => shutdown?.());

async function launchFirefox(t) {
  const profile = await mkdtemp(join(tmpdir(), 'marukyu-firefox-'));
  // Keep name resolution on loopback, including speculative lookups, even
  // before WebDriver has installed the local fixture routes.
  const preferences = {
    'network.dns.forceResolve': '127.0.0.1',
    'network.dns.disablePrefetch': true,
    'network.trr.mode': 5,
    'network.proxy.type': 0,
    'network.prefetch-next': false,
    'network.http.speculative-parallel-limit': 0,
    'network.captive-portal-service.enabled': false,
    'network.connectivity-service.enabled': false,
  };
  await writeFile(
    join(profile, 'user.js'),
    Object.entries(preferences)
      .map(([key, value]) => 'user_pref("' + key + '", ' + JSON.stringify(value) + ');')
      .join('\n')
  );
  const child = spawn(
    binary,
    ['-no-remote', '-profile', profile, '--headless', '--remote-debugging-port=0', 'about:blank'],
    { env: { ...process.env, MOZ_DISABLE_NONLOCAL_CONNECTIONS: '1' } }
  );
  let socket;
  const closed = new Promise((resolve) => child.once('close', resolve));
  shutdown = async () => {
    socket?.close();
    if (child.exitCode === null) child.kill();
    await closed;
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  };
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
  const fixtures = new Map();
  const counts = { served: 0, blocked: 0 };
  async function intercept({ request, url }) {
    if (/^(about|moz-extension|data|blob):/.test(url)) {
      return send('network.continueRequest', { request });
    }
    const response = fixtures.get(url);
    if (!response) {
      counts.blocked++;
      return send('network.failRequest', { request });
    }
    counts.served++;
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
    if (message.method === 'network.beforeRequestSent') {
      if (message.params.isBlocked) {
        intercept(message.params.request).catch((error) => errors.push(error.message));
      } else if (/^https?:/.test(message.params.request.url)) {
        errors.push('HTTP request escaped interception');
      }
      return;
    }
    pending.get(message.id)?.(message);
    pending.delete(message.id);
  };
  const session = await send('session.new', { capabilities: { alwaysMatch: {} } });
  t.diagnostic('Firefox ' + session.capabilities.browserVersion);
  await send('session.subscribe', { events: ['network.beforeRequestSent'] });
  await send('network.addIntercept', { phases: ['beforeRequestSent'] });
  await send('network.setCacheBehavior', { cacheBehavior: 'bypass' });
  const { extension } = await send('webExtension.install', {
    extensionData: { type: 'path', path: resolve('.output/firefox-mv2') },
  });
  assert.equal(extension, '{6063830c-b527-43b8-b55a-4d1ea1e3e860}');
  return { send, fixtures, errors, counts };
}

export async function startFirefox(t) {
  session ??= launchFirefox(t);
  const { send, fixtures, errors, counts } = await session;
  // One container per case isolates IndexedDB, cookies and site storage.
  // Storage owned by the extension is shared, so clear it separately.
  const { userContext } = await send('browser.createUserContext');
  let context;
  t.after(async () => {
    try {
      if (context)
        await evaluate(async () => {
          await chrome.storage.local.clear();
          await chrome.storage.sync.clear();
        });
    } finally {
      await send('browser.removeUserContext', { userContext });
      fixtures.clear();
    }
    t.diagnostic('Local responses ' + counts.served + ', blocked requests ' + counts.blocked);
    assert.ok(counts.served > 0);
    assert.deepEqual(errors.splice(0), []);
  });
  counts.served = counts.blocked = 0;
  fixtures.set(origin, {
    mime: 'text/html',
    body: {
      type: 'string',
      value: '<!doctype html><body><div id="map"><canvas class="maplibregl-canvas"></canvas></div>',
    },
  });
  ({ context } = await send('browsingContext.create', { type: 'tab', userContext }));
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
  return { send, fixtures, context, evaluate, until };
}
