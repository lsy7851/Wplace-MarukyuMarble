// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSource } from '../aliased.mjs';

const { effectScope, usePixelLocator } = await loadSource(`
  export { effectScope } from 'vue';
  export { usePixelLocator } from '@/composables/ui/usePixelLocator.js';
`);

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const events = new EventTarget();
  const map = {
    on: (name, fn) => events.addEventListener(name, fn),
    off: (name, fn) => events.removeEventListener(name, fn),
    fire: (name) => events.dispatchEvent(new Event(name)),
    isMoving: () => map.moving,
    getCanvas: () => ({
      isConnected: true,
      getBoundingClientRect: () => ({ left: 10, top: 15, width: 320, height: 500 }),
    }),
    project: () => ({ x: 160, y: 250 }),
  };
  globalThis.window = Object.assign(new EventTarget(), { mmmap: map });
  globalThis.document = new EventTarget();
  const scope = effectScope();
  t.after(() => {
    scope.stop();
    delete globalThis.window;
    delete globalThis.document;
  });
  return { map, ...scope.run(usePixelLocator) };
}

test('the locator survives a long flight and only counts eight seconds after arrival', (t) => {
  const { map, ring, highlight } = setup(t);
  const flight = highlight([10, 11, 999, 999], 'wrong');
  assert.deepEqual(ring.value, { x: 170, y: 265, size: 36, kind: 'wrong' });
  map.moving = true;
  flight.started();
  t.mock.timers.tick(9000);
  assert.ok(ring.value);
  map.moving = false;
  map.fire('moveend');
  t.mock.timers.tick(7999);
  map.fire('idle');
  assert.ok(ring.value);
  t.mock.timers.tick(1);
  assert.equal(ring.value, null);
});

test('cancelling a failed flight clears only its own locator', (t) => {
  const { map, ring, highlight } = setup(t);
  const first = highlight([10, 11, 0, 0], 'wrong');
  const second = highlight([10, 11, 0, 1], 'missing');
  first.cancel();
  assert.equal(ring.value.kind, 'missing');
  second.cancel();
  map.fire('move');
  assert.equal(ring.value, null);
});
