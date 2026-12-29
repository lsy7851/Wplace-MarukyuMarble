// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { createProgressQueue } from '../../src/composables/rendering/progressQueue.js';

function fixture(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls = [],
    runners = [];
  const make = () => {
    const runner = {
      stops: 0,
      stop() {
        this.stops++;
      },
      setViewport(tiles) {
        this.tiles = tiles.map((tile) => tile.name);
      },
      takeSamples() {},
      adoptSamples() {},
    };
    runners.push(runner);
    return runner;
  };
  const queue = createProgressQueue(make, (name, runner, active) => {
    const task = Promise.withResolvers();
    calls.push({ ...task, name, runner, active });
    return task.promise;
  });
  const show = (...names) => queue.setViewport(names.map((name) => ({ name })));
  show('a', 'b', 'c', 'd');
  const tick = (ms) => t.mock.timers.tick(ms);
  const send = (...names) => {
    for (const name of names) queue.add(name);
    tick(1);
  };
  const finish = async (i) => {
    calls[i].resolve();
    await calls[i].promise;
  };
  return { queue, calls, runners, show, send, tick, finish };
}

test('only distinct concurrent tiles start the helper and repeat requests coalesce', async (t) => {
  const { calls, runners, send, finish } = fixture(t);
  send('a', 'a');
  send('a', 'a');
  assert.equal(runners.length, 1);
  assert.equal(calls.length, 1);
  send('b', 'c', 'd');
  assert.deepEqual(
    calls.map((j) => j.name),
    ['a', 'b']
  );
  await finish(1);
  await finish(2);
  assert.deepEqual(
    calls.map((j) => j.name),
    ['a', 'b', 'c', 'd']
  );
  await finish(0);
  assert.equal(calls[4].name, 'a');
  assert.equal(calls[4].runner, calls[0].runner);
  await finish(3);
  await finish(4);
  assert.equal(runners.length, 2);
  assert.equal(calls.length, 5);
});

test('ten idle seconds after the last helper job return its warm tiles to the primary', async (t) => {
  const { calls, runners, send, tick, finish } = fixture(t);
  send('a', 'b');
  await finish(0);
  await finish(1);
  assert.deepEqual(
    runners.map((w) => w.tiles),
    [['a', 'c', 'd'], ['b']]
  );
  tick(9000);
  send('b', 'a');
  assert.equal(calls[2].runner, runners[1]);
  assert.equal(calls[3].runner, runners[0]);
  tick(3000);
  assert.equal(runners[1].stops, 0);
  await finish(2);
  await finish(3);
  tick(9999);
  assert.equal(runners[1].stops, 0);
  tick(1);
  await Promise.resolve();
  assert.equal(runners[1].stops, 1);
  assert.deepEqual(runners[0].tiles, ['a', 'b', 'c', 'd']);
  send('b');
  assert.equal(calls[4].runner, runners[0]);
  send('a');
  assert.equal(runners.length, 3);
  assert.equal(calls[5].runner, runners[2]);
});

test('retirement coalesces new work and moves only samples that stayed visible', async (t) => {
  const { queue, calls, runners, send, tick, finish, show } = fixture(t);
  send('a', 'b', 'c');
  await finish(1);
  await finish(2);
  await finish(0);
  const drain = Promise.withResolvers();
  runners[1].takeSamples = () => drain.promise;
  const adopted = [];
  runners[0].adoptSamples = (entries) => {
    assert.deepEqual(runners[0].tiles, ['a', 'b', 'c']);
    adopted.push(...entries.keys());
  };
  tick(10000);
  send('b', 'b', 'a');
  assert.equal(calls[3].name, 'a');
  await finish(3);
  queue.discard('c');
  show('a', 'b', 'c');
  assert.equal(calls.length, 4);
  drain.resolve(new Map([['kept', { tile: 'b' }], ['old', { tile: 'c' }]]));
  await drain.promise;
  assert.deepEqual(adopted, ['kept']);
  assert.equal(calls.length, 5);
  assert.equal(calls[4].runner, runners[0]);
  assert.equal(calls[4].name, 'b');
  assert.equal(runners[1].stops, 1);
  await finish(4);
});

test('a resumed burst transfers a warm coordinate before its old viewport shrinks', async (t) => {
  const { calls, runners, send, tick, finish } = fixture(t);
  send('a', 'b');
  await finish(0);
  await finish(1);
  tick(10000);
  await Promise.resolve();
  const transfer = Promise.withResolvers();
  const order = [];
  runners[0].takeSamples = (name) => {
    order.push([name, runners[0].tiles.includes(name)]);
    return transfer.promise;
  };
  send('a', 'b');
  assert.equal(calls.length, 3);
  assert.deepEqual(order, [['b', true]]);
  assert.deepEqual(runners[0].tiles, ['a', 'c', 'd']);
  runners[2].adoptSamples = () => order.push('adopted');
  transfer.resolve(new Map([['sample', { tile: 'b' }]]));
  await transfer.promise;
  assert.equal(order[1], 'adopted');
  assert.equal(calls[3].runner, runners[2]);
  await finish(2);
  await finish(3);
});

test('pausing during a handoff cannot restore old samples or stop a replacement helper', async (t) => {
  const { queue, runners, send, tick, finish } = fixture(t);
  send('a', 'b');
  await finish(0);
  await finish(1);
  const drain = Promise.withResolvers();
  runners[1].takeSamples = () => drain.promise;
  runners[0].adoptSamples = () => assert.fail('stale cache');
  tick(10000);
  queue.pause();
  send('a', 'b');
  drain.resolve(new Map([['old', { tile: 'b' }]]));
  await drain.promise;
  assert.deepEqual(runners.map((r) => r.stops), [1, 1, 0]);
  await finish(2);
  await finish(3);
});

test('a pan releases ownership, a discarded board cannot run and an error frees its runner', async (t) => {
  const { queue, calls, runners, show, send, finish } = fixture(t);
  send('a', 'b', 'c', 'd');
  queue.discard('c');
  show('a', 'd');
  assert.deepEqual(
    runners.map((w) => w.tiles),
    [['a', 'd'], []]
  );
  calls[1].reject(new Error('bad PNG'));
  await assert.rejects(calls[1].promise);
  assert.equal(calls[2].name, 'd');
  assert.deepEqual(
    runners.map((w) => w.tiles),
    [['a'], ['d']]
  );
  await finish(0);
  await finish(2);
  assert.equal(calls.length, 3);
});

test('pause cancels both jobs, pending work and old completions after resume', async (t) => {
  const { queue, calls, runners, send, finish, tick } = fixture(t);
  send('a', 'b', 'c');
  queue.add('d');
  queue.pause();
  assert.deepEqual(
    runners.map((w) => w.stops),
    [1, 1]
  );
  assert.ok(calls.every((j) => !j.active()));
  send('a', 'b');
  await finish(0);
  await finish(1);
  tick(5000);
  assert.equal(calls.length, 4);
  assert.ok(calls[2].active() && calls[3].active());
  assert.equal(runners[2].stops, 0);
  await finish(2);
  await finish(3);
  queue.pause();
  tick(10000);
  assert.deepEqual(
    runners.map((w) => w.stops),
    [2, 1, 1]
  );
});

test('a blocked worker keeps the sliced fallback serial', async (t) => {
  const { calls, runners, send, finish } = fixture(t);
  runners[0].unavailable = true;
  send('a', 'b', 'c');
  for (let i = 0; i < 3; i++) {
    assert.equal(calls.length, i + 1);
    await finish(i);
  }
  assert.equal(runners.length, 1);
});
