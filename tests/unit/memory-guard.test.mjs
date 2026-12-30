// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { createMemoryGuard } from '../memory-guard.mjs';

function fixture(...samples) {
  const waits = [];
  const messages = [];
  const guard = createMemoryGuard(
    () => {
      const [pressure, swapouts = 100] = samples.shift();
      return { pressure, swapouts };
    },
    async (ms) => waits.push(ms),
    (message) => messages.push(message),
    'strict'
  );
  return { guard, waits, messages };
}

test('existing swap use does not delay a healthy browser session', async () => {
  const { guard, waits } = fixture([1], [1]);
  await guard.ready();
  await guard.ready();
  assert.deepEqual(waits, []);
});

test('a warning during a case pauses the next case through a brief recovery', async () => {
  const { guard, waits, messages } = fixture([1], [2], [2], [1], [2], [1], [1], [1]);
  await guard.ready();
  assert.equal(guard.check(), false);
  await guard.ready();
  await guard.ready();
  assert.deepEqual(waits, [1000, 1000, 1000, 1000]);
  assert.equal(messages.length, 2);
});

test('a warning before launch waits and any new swap write stops the run permanently', async () => {
  const { guard, waits } = fixture([2], [2, 101], [1]);
  await assert.rejects(guard.ready(), /Swap writes/);
  await assert.rejects(guard.ready(), /Swap writes/);
  assert.deepEqual(waits, [1000]);
});

test('a swap write at normal pressure, critical pressure or an unreadable counter stops the run', () => {
  for (const sample of [[1, 101], [4], [0], [1, NaN], [1, 99]]) {
    const { guard } = fixture([1], sample, [1]);
    assert.ok(guard.check());
    assert.throws(guard.check, /[Ss]wap|pressure/);
    assert.throws(guard.check, /[Ss]wap|pressure/);
  }
});

test('monitored mode rechecks a warning once and stops at 256 MiB of new swap writes', async () => {
  for (const pageBytes of [4096, 16384]) {
    const waits = [];
    let swapouts = 300;
    const guard = createMemoryGuard(
      () => ({ pressure: 2, swapouts, pageBytes }),
      async (ms) => waits.push(ms),
      () => {},
      'monitored'
    );
    await guard.ready();
    swapouts += (256 * 1024 * 1024) / pageBytes - 1;
    await guard.ready();
    assert.deepEqual(waits, [2000, 2000]);
    swapouts++;
    assert.throws(guard.check, /256 MiB/);
    swapouts = 300;
    await assert.rejects(guard.ready(), /256 MiB/);
  }
});
test('monitored mode still fails closed on critical pressure or missing counters', () => {
  for (const [pressure, pageBytes, swapouts] of [
    [4, 16384, 0],
    [1, undefined, 0],
    [1, 4096, NaN],
  ]) {
    const guard = createMemoryGuard(
      () => ({ pressure, pageBytes, swapouts }),
      undefined,
      undefined,
      'monitored'
    );
    assert.throws(guard.check, /pressure|swap/);
  }
});
