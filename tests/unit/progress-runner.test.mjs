// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';

const { outputFiles } = await build({
  entryPoints: ['src/composables/rendering/progressRunner.js'],
  alias: { '@': resolve('src') },
  external: ['*?worker&inline'],
  bundle: true,
  format: 'cjs',
  write: false,
});

function fixture(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const messages = [];
  let worker;
  class Worker {
    constructor() {
      worker = this;
    }
    postMessage(message, transfer) {
      messages.push(structuredClone(message, { transfer }));
    }
    terminate() {}
  }
  const module = {};
  runInNewContext(outputFiles[0].text, {
    module,
    require: () => Worker,
    Worker,
    setTimeout,
    clearTimeout,
    Map,
  });
  const runner = module.exports.createProgressRunner();
  runner.setViewport([{ name: 'a', chunks: [{}] }, { name: 'b', chunks: [{}] }], []);
  const reply = (data) => worker.onmessage({ data });
  return { runner, messages, reply };
}

test('a lost handoff times out independently of a running measurement', async (t) => {
  const { runner, messages, reply } = fixture(t);
  const task = runner.measure(null, [], () => true, true);
  const id = messages.at(-1).id;
  const moved = runner.takeSamples('b');
  const request = messages.at(-1);
  assert.equal(request.tile, 'b');
  t.mock.timers.tick(250);
  assert.equal(await moved, undefined);
  reply({ id: request.id, type: 'samples', entries: new Map() });
  reply({ id, progress: new Map() });
  assert.equal((await task).id, id);
  assert.equal(runner.unavailable, false);
  runner.stop();
});

test('a cold recipient gets the viewport before transferred bytes and cancels pending moves on stop', async (t) => {
  const { runner, messages } = fixture(t);
  const data = new Uint8Array([1, 2, 3, 4]);
  runner.adoptSamples(new Map([['art', { tile: 'a', sample: { image: { data } } }]]));
  assert.equal(data.byteLength, 0);
  assert.deepEqual(messages.map((m) => m.type), ['viewport', 'adopt']);
  assert.equal(messages[1].entries.get('art').sample.image.data.length, 4);
  const move = runner.takeSamples();
  runner.stop();
  assert.equal(await move, undefined);
  assert.equal(runner.takeSamples(), undefined);
});
