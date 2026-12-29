// SPDX-License-Identifier: MPL-2.0

import test from 'node:test';
import assert from 'node:assert/strict';
import { createSampleCache, sampleBudget, sampleBuffers } from '../../src/workers/sampleCache.js';
import { CANVAS_TILE_LIMIT } from '../../src/utils/renderingOptions.js';

const coords = (tileX) => ({ tileX, tileY: 0 });
const viewport = (n) => Array.from({ length: n }, (_, i) => `${i},0`);
const image = (byteLength) => ({ image: { width: 1000, height: 1000, data: { byteLength } } });
const full = image(4_000_000);

test('progress counters and change history share the same byte budget', () => {
  const cache = createSampleCache(1);
  cache.resize(viewport(1));
  const sample = { ...image(1_000_000), counterBytes: 9600 };
  cache.put('bands', coords(0), sample);
  assert.equal(sample.bands.byteLength, 9600);
  assert.equal(sample.states.byteLength, 250_000);
  const remaining = 4 * 1024 ** 2 - 1_259_600;
  cache.put('too big', coords(0), image(remaining + 1));
  assert.equal(cache.get('too big'), undefined);
  const plain = { ...image(remaining), counterBytes: 9600 };
  cache.put('plain', coords(0), plain);
  assert.equal(cache.get('plain').bands, undefined);
  assert.equal(plain.states, undefined);
});

test('the sample budget follows visible canvases up to 20 even in independent-only mode', () => {
  const cache = createSampleCache(CANVAS_TILE_LIMIT.max);
  for (const n of [1, 8, 9, 12, 20, 21]) {
    cache.resize(viewport(n));
    for (let i = 0; i < n; i++) cache.put(i, coords(i), full);
    for (let i = 0; i < n; i++) assert.equal(cache.get(i), i < 20 ? full : undefined);
  }
  // Do not evict the entire working set on every over-budget scan.
  cache.put(20, coords(20), full);
  assert.equal(cache.get(0), full);
  assert.equal(cache.get(20), undefined);
});

test('a viewport change releases old samples, even when a decode completes late', () => {
  const cache = createSampleCache(CANVAS_TILE_LIMIT.max);
  cache.resize(viewport(3));
  cache.put('a', coords(0), full);
  cache.put('b', coords(1), full);
  cache.put('c', coords(1), full);
  cache.get('b');
  cache.resize(['1,0']);
  cache.put('late', coords(2), image(4));
  assert.equal(cache.get('late'), undefined);
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.get('b'), full);
  assert.equal(cache.get('c'), undefined);
  cache.resize(['2,0']);
  assert.equal(cache.get('b'), undefined);
  cache.put('d', coords(2), full);
  assert.equal(cache.get('d'), full);
  cache.resize([]);
  assert.equal(cache.get('d'), undefined);
});

test('both bytes and entry count bound overlapping small chunks', () => {
  const cache = createSampleCache(CANVAS_TILE_LIMIT.max);
  cache.resize(viewport(1));
  cache.put('oversize', coords(0), image(4 * 1024 ** 2 + 1));
  assert.equal(cache.get('oversize'), undefined);
  const tiny = image(4);
  for (let i = 0; i <= 128; i++) cache.put(i, coords(0), tiny);
  assert.equal(cache.get(127), tiny);
  assert.equal(cache.get(128), undefined);
});

test('the palette, indices and optional two-bit history all count against the same limit', () => {
  const cache = createSampleCache(CANVAS_TILE_LIMIT.max);
  cache.resize(viewport(1));
  const large = { ...image(4_000_000), trackChanges: true };
  cache.put('large', coords(0), large);
  assert.equal(cache.get('large'), large);
  assert.equal(large.states, undefined);
  cache.resize([]);
  cache.resize(viewport(1));
  const indexed = { ...image(120), trackChanges: true };
  indexed.image.indices = { byteLength: 1_000_000 };
  cache.put('indexed', coords(0), indexed);
  assert.equal(cache.get('indexed').states.byteLength, 250_000);
  const remaining = 4 * 1024 ** 2 - 1_250_120;
  cache.put('too big', coords(0), image(remaining + 1));
  assert.equal(cache.get('too big'), undefined);
  cache.put('fit', coords(0), image(remaining));
  assert.ok(cache.get('fit'));
});

test('two workers share the viewport byte and entry limits, including independent-only views', () => {
  const slots = (n, count) => Array.from({ length: n }, () => ({ chunks: Array(count) }));
  for (const n of [1, 2, 5, 12, 20, 21, 55]) {
    for (let j = 0; j <= n; j++) {
      const left = slots(j, 3),
        right = slots(n - j, 1);
      const a = sampleBudget(left, right, 20);
      const b = sampleBudget(right, left, 20);
      assert.ok(a.bytes + b.bytes <= Math.min(n, 20) * 4 * 1024 ** 2);
      assert.ok(a.entries + b.entries <= 128);
      if (n <= 20) assert.equal(a.bytes, j * 4 * 1024 ** 2);
      if (left.length * 3 + right.length <= 128) {
        assert.ok(a.entries >= j * 3 && b.entries >= n - j);
      }
    }
  }
});

test('viewport updates also enforce a smaller share without changing the local tile names', () => {
  const cache = createSampleCache(20);
  cache.resize(viewport(1));
  for (let i = 0; i < 4; i++) cache.put(i, coords(0), image(10));
  cache.resize(viewport(1), { entries: 2, bytes: 1000 });
  assert.equal(cache.get(1), undefined);
  assert.ok(cache.get(2));
  cache.resize(viewport(1), { entries: 10, bytes: 10 });
  assert.equal(cache.get(3), undefined);
  assert.ok(cache.get(2));
  cache.put(4, coords(0), image(1));
  assert.equal(cache.get(4), undefined);
});

test('reserve subtile histories atomically, including rechecks after an eviction', () => {
  const cache = createSampleCache(1);
  const plans = ['a', 'b'].map((name) => ({
    name,
    sample: { image: { width: 8, height: 8, data: new Uint8Array(64) } },
    counterBytes: 10,
  }));
  // Two images, two 16-byte histories and two 10-byte counters.
  const bytes = 2 * (64 + 16 + 10);
  cache.resize(viewport(1), { bytes: bytes - 1 });
  for (const { name, sample } of plans) cache.put(name, coords(0), sample);
  assert.equal(cache.track(plans), false);
  assert.ok(plans.every(({ sample }) => !sample.states && !sample.bands));
  cache.resize(viewport(1), { bytes });
  assert.equal(cache.track(plans), true);
  assert.equal(cache.track(plans), true);
  assert.ok(
    plans.every(({ sample }) => sample.states.length === 16 && sample.bands.byteLength === 10)
  );
  assert.ok(!cache.put('full', coords(0), image(1)));
  cache.resize(viewport(1), { bytes: bytes - 1 });
  assert.equal(cache.track(plans), false);
  assert.equal(cache.get('a'), undefined);
  assert.ok(cache.put('released', coords(0), image(bytes / 2 - 1)));
});

test('handoff moves storage once and charges existing histories against the new budget', () => {
  const a = createSampleCache(2);
  const b = createSampleCache(2);
  a.resize(viewport(2));
  const data = new Uint8ClampedArray(20);
  const sample = {
    image: { width: 4, height: 4, data: data.subarray(0, 4), indices: new Uint8Array(data.buffer, 4) },
    counterBytes: 10,
    revision: 17,
  };
  a.put('dots', coords(0), sample);
  sample.states[3] = 6;
  sample.bands[1] = 7;
  a.put('other', coords(1), image(1));
  const outgoing = a.take('0,0');
  assert.equal(a.get('dots'), undefined);
  assert.ok(a.get('other'));
  assert.equal(sampleBuffers(outgoing).length, 3);
  const incoming = structuredClone(outgoing, { transfer: sampleBuffers(outgoing) });
  assert.deepEqual([data.byteLength, sample.states.byteLength, sample.bands.byteLength], [0, 0, 0]);
  b.resize(viewport(1), { entries: 2, bytes: 33 });
  b.adopt(incoming);
  assert.equal(b.get('dots'), undefined);
  b.resize(viewport(1), { entries: 2, bytes: 34 });
  b.adopt(incoming);
  const restored = b.get('dots');
  assert.deepEqual([restored.revision, restored.states[3], restored.bands[1]], [17, 6, 7]);
  assert.equal(b.put('overflow', coords(0), image(1)), undefined);
  b.take();
  assert.ok(b.put('reused', coords(0), image(34)));
});

test('adoption ignores departed tiles and duplicates without evicting active samples', () => {
  const a = createSampleCache(2);
  const b = createSampleCache(2);
  a.resize(viewport(2));
  for (const [name, tile] of [['gone', 1], ['same', 0], ['new', 0], ['excess', 0]]) {
    a.put(name, coords(tile), image(1));
  }
  b.resize(viewport(1), { entries: 2, bytes: 100 });
  const newer = image(3);
  b.put('same', coords(0), newer);
  b.adopt(a.take());
  assert.equal(b.get('same'), newer);
  assert.ok(b.get('new'));
  assert.equal(b.get('gone'), undefined);
  assert.equal(b.get('excess'), undefined);
  assert.equal(a.take().size, 0);
});
