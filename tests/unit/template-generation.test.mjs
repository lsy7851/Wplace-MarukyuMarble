// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';

const { outputFiles } = await build({
  entryPoints: ['src/composables/features/templateGeneration.js'],
  alias: { '@': resolve('src') },
  external: ['*?worker&inline'],
  bundle: true,
  format: 'cjs',
  write: false,
});

function fixture(t, overrides = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const workers = [];
  const reads = [];
  class Worker {
    constructor() {
      if (overrides.blocked) throw new Error('Worker blocked');
      workers.push(this);
    }
    postMessage(message, transfer) {
      assert.equal(this.job, undefined, 'only one outstanding tile per worker');
      this.job = structuredClone(message, { transfer });
      assert.equal(message.image.data.byteLength, 0, 'transfer the tile, never copy the full image');
    }
    reply() {
      const key = this.job.image.data[0];
      this.job = undefined;
      this.onmessage({ data: { blob: new Blob([String(key)]), stats: { colors: new Map() } } });
    }
    terminate() {
      this.stopped = true;
    }
  }

  class OffscreenCanvas {
    constructor(width, height) {
      this.width = width;
      this.height = height;
    }
    getContext() {
      return this;
    }
    createImageData(width, height) {
      return { width, height, data: new Uint8ClampedArray(width * height * 4) };
    }
    putImageData(image) {
      this.key = image.data[16]; // center dot of a 3x3 PNG
    }
    async convertToBlob() {
      if (overrides.failLocal) throw new Error('Encoding failed');
      return new Blob([String(this.key)]);
    }
  }

  const module = {};
  runInNewContext(outputFiles[0].text, {
    module,
    require: () => Worker,
    navigator: { hardwareConcurrency: 8, deviceMemory: 8, ...overrides },
    Worker,
    OffscreenCanvas,
    setTimeout,
    clearTimeout,
    Map,
    Blob,
  });
  const read = ({ key }) => {
    reads.push(key);
    // Exercise the PNG fallback (including a deliberately failing encoder).
    return { step: 3, image: { width: 1, height: 1, data: Uint8ClampedArray.of(key, 0, 0, 128) } };
  };
  const regions = Array.from({ length: overrides.tiles ?? 4 }, (_, i) => ({ key: i+1 }));
  const tiles = module.exports.generateTiles(regions, read, overrides.pixels ?? 4_000_000, regions.length);
  return { workers, tiles, reads };
}

test('parallel generation bounds outstanding reads and yields in source order', async (t) => {
  const { workers, tiles, reads } = fixture(t);
  const first = tiles.next();
  assert.deepEqual(reads, [1, 2]);
  assert.equal(workers.length, 2);
  workers[1].reply();
  workers[0].reply();
  assert.equal(await (await first).value.blob.text(), '1');
  const second = await tiles.next();
  assert.deepEqual(reads, [1, 2, 3]);
  assert.equal(second.value.key, 2);
  const third = tiles.next();
  workers[0].reply();
  workers[1].reply();
  assert.equal((await third).value.key, 3);
  assert.equal((await tiles.next()).value.key, 4);
  assert.equal((await tiles.next()).done, true);
  assert.deepEqual(reads, [1, 2, 3, 4]);
  assert.ok(workers.every((w) => w.stopped));
});

test('a failed transfer destination rereads only that tile and keeps the working peer', async (t) => {
  const { workers, tiles, reads } = fixture(t);
  const first = tiles.next();
  workers[0].onerror({ preventDefault() {} });
  workers[1].reply();
  assert.equal(await (await first).value.blob.text(), '1');
  assert.equal((await tiles.next()).value.key, 2);
  assert.equal(await (await tiles.next()).value.blob.text(), '3');
  workers[1].reply();
  assert.equal((await tiles.next()).value.key, 4);
  assert.equal((await tiles.next()).done, true);
  assert.deepEqual(reads.toSorted(), [1, 1, 2, 3, 4]);
  assert.ok(workers.every((w) => w.stopped));
});

test('worker timeout falls back locally and releases the worker on a low-memory device', async (t) => {
  const { workers, tiles, reads } = fixture(t, { deviceMemory: 4 });
  const first = tiles.next();
  assert.equal(workers.length, 1);
  t.mock.timers.tick(10_000);
  assert.equal(await (await first).value.blob.text(), '1');
  assert.ok(workers[0].stopped);
  assert.deepEqual(reads, [1, 1]);
  await tiles.return();
});

test('a failed local retry stops its sibling without reading or committing further tiles', async (t) => {
  const { workers, tiles, reads } = fixture(t, { failLocal: true });
  const first = tiles.next();
  workers[0].onmessage({ data: null });
  await assert.rejects(first, /Encoding failed/);
  assert.ok(workers.every((w) => w.stopped));
  assert.deepEqual(reads, [1, 2, 1]);
});

for (const [reason, options] of [['small single-tile uploads', { pixels: 64, tiles: 1 }], ['blocked workers', { blocked: true }]]) {
  test(reason + ' use the local encoder without reading ahead', async (t) => {
    const { tiles, workers, reads } = fixture(t, options);
    const results = [];
    for await (const { blob } of tiles) {
      results.push(await blob.text());
      assert.equal(reads.length, results.length);
    }
    assert.deepEqual(results, options.tiles === 1 ? ['1'] : ['1', '2', '3', '4']);
    assert.equal(workers.length, 0);
  });
}

test('a small template across four tiles uses one worker and stops on early exit', async (t) => {
  const { workers, tiles, reads } = fixture(t, { pixels: 20_000 });
  const first = tiles.next();
  assert.equal(workers.length, 1);
  workers[0].reply();
  assert.equal((await first).value.key, 1);
  await tiles.return();
  assert.ok(workers[0].stopped);
  assert.deepEqual(reads, [1]);
});
