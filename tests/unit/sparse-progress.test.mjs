// SPDX-License-Identifier: MPL-2.0

import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';
import { loadSource } from '../aliased.mjs';
import { sampleBuffers } from '../../src/workers/sampleCache.js';

const { outputFiles } = await build({
  entryPoints: ['src/workers/pixelProgress.js'],
  alias: { '@': resolve('src') },
  bundle: true,
  format: 'iife',
  write: false,
});

class ImageData {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
  }
  close() {}
}

const black = [0, 0, 0, 255];
const red = [255, 0, 0, 255];

function paint(image, x, y, rgba) {
  image.data.set(rgba, (image.width * y + x) * 4);
}

function board(size = 1000) {
  return Object.assign(new ImageData(size, size), { board: true });
}

function chunk(id, x, y, width, height, tileX = 0, tileY = 0) {
  const blob = new ImageData(width * 3, height * 3);
  for (let dy = 0; dy < height; dy++) {
    for (let dx = 0; dx < width; dx++) paint(blob, dx * 3 + 1, dy * 3 + 1, black);
  }
  return {
    id,
    key: [tileX, tileY, x, y].join(','),
    coords: { tileX, tileY, pixelX: x, pixelY: y },
    blob,
    disabledColors: [],
    enhancedColors: [],
  };
}

const errors = { errorMapEnabled: true, showCorrectPixels: true, showWrongPixels: true };

// Exercise the actual message boundary, including detached reply buffers.
// The worker only uses unscaled blits and nearest-neighbor dot sampling.
function worker() {
  const reads = [];
  let reply;
  class OffscreenCanvas {
    constructor(width, height) {
      this.image = new ImageData(width, height);
    }
    getContext() {
      return this;
    }
    drawImage(source, ...args) {
      this.board = source.board;
      const [x, y, w, h, dx, dy, dw, dh] =
        args.length === 4 ? [0, 0, source.width, source.height, ...args] : args;
      const { width, data } = this.image;
      for (let i = 0; i < dh; i++) {
        const src = ((y + Math.floor(((i + 0.5) * h) / dh)) * source.width + x) * 4;
        const dest = ((dy + i) * width + dx) * 4;
        if (w === dw) data.set(source.data.subarray(src, src + dw * 4), dest);
        else
          for (let j = 0; j < dw; j++) {
            const at = src + Math.floor(((j + 0.5) * w) / dw) * 4;
            data.set(source.data.subarray(at, at + 4), dest + j * 4);
          }
      }
    }
    getImageData(x, y, w, h) {
      if (this.board) reads.push([w, h]);
      return this.image;
    }
  }
  const self = {
    postMessage(message, transfer) {
      reply = structuredClone(message, { transfer });
    },
  };
  runInNewContext(outputFiles[0].text, {
    self,
    ImageData,
    Blob,
    DecompressionStream,
    OffscreenCanvas,
    performance,
    createImageBitmap: async (blob) => blob,
  });
  return {
    reads,
    viewport: (names, budget) => self.onmessage({ data: { type: 'viewport', names, budget } }),
    async take(tile) {
      await self.onmessage({ data: { type: 'take', id: 100, tile } });
      assert.equal(reply.type, 'samples');
      return reply.entries;
    },
    adopt(entries) {
      const data = structuredClone({ type: 'adopt', entries }, { transfer: sampleBuffers(entries) });
      return self.onmessage({ data });
    },
    async measure(data) {
      reply = undefined;
      await self.onmessage({ data: { cacheEnabled: true, ...data } });
      assert.ok(reply?.progress instanceof Map, 'worker returned progress');
      return reply;
    },
  };
}

test('native indexed samples match the PNG worker path on cold, warm and partial updates', async () => {
  const { encodeIndexed } = await loadSource("export { encodeIndexed } from '@/utils/indexedTile.js';");
  const width = 42;
  const height = 35;
  const png = chunk('old', 100, 10, width, height);
  const blob = await encodeIndexed({
    width, height, data: Uint8ClampedArray.from(black), indices: new Uint8Array(width * height),
  });
  for (const effects of [undefined, errors, { ...errors, shader: true }]) {
    const a = worker();
    const b = worker();
    await a.viewport(['0,0']);
    await b.viewport(['0,0']);
    const tile = board();
    for (const id of [1, 2, 3]) {
      if (id === 3) paint(tile, 103, 13, red);
      const data = { id, previous: id - 1, board: tile, effects };
      const before = await a.measure({ ...data, chunks: [png] });
      const after = await b.measure({ ...data, chunks: [{ ...png, blob }] });
      assert.deepEqual(after, before);
    }
    const [sample] = (await b.take('0,0')).values();
    assert.equal(sample.sample.image.indices.length, width * height);
  }
});

test('moving a visible sample twice preserves exact single-dot and subtile repairs', async () => {
  const tile = board();
  const corner = [34, 35];
  for (const shader of [false, true]) {
    for (const side of [9, 42]) {
      const chunks = [chunk('one', 32, 32, side, side)];
      const effects = { ...errors, shader };
      for (const count of [1, 2]) {
        if (count === 2) chunks.push(chunk('two', 180, 90, 17, 33));
        const a = worker();
        const b = worker();
        await a.viewport(['0,0']);
        await b.viewport(['0,0']);
        const data = { board: tile, chunks, effects };
        paint(tile, ...corner, red);
        await a.measure({ ...data, id: 1 });
        let id = 1;
        for (const [sender, receiver, color] of [[a, b, black], [b, a, red]]) {
          const entries = await sender.take(id === 1 ? undefined : '0,0');
          assert.equal(entries.size, count);
          await receiver.adopt(entries);
          assert.ok(sampleBuffers(entries).every((buffer) => buffer.byteLength === 0));
          paint(tile, ...corner, color);
          const next = await receiver.measure({ ...data, previous: id, id: ++id });
          const expected = await worker().measure({ ...data, cacheEnabled: false, id });
          assert.deepEqual(next.progress, expected.progress);
          const bytes = next.patches.reduce((n, p) => n + p.image.data.byteLength, 0);
          const updated = count === 1 ? 1 : Math.min(side, 32) ** 2;
          assert.equal(bytes, updated * (shader ? 1 : 40));
        }
        // Even a transferred history needs a matching, painted revision.
        const stale = await a.measure({ ...data, previous: 1, id: 4 });
        assert.ok(stale.patches.length);
        assert.equal(stale.patches[0].image.width, shader ? (count === 2 ? 1000 : side) : 3 * side);
      }
    }
  }
});

test('100×200 templates read exactly 20,000 cells across four tiles and retain one-dot repairs', async () => {
  for (const [left, top] of [
    [50, 100],
    [7, 13],
  ]) {
    const runner = worker();
    await runner.viewport(['0,0', '1,0', '0,1', '1,1']);
    for (const tx of [0, 1])
      for (const ty of [0, 1]) {
        const x = tx ? 0 : 1000 - left,
          y = ty ? 0 : 1000 - top;
        const w = tx ? 100 - left : left,
          h = ty ? 200 - top : top;
        const tile = board();
        paint(tile, x, y, red);
        const chunks = [chunk('same', x, y, w, h, tx, ty)];
        const data = { board: tile, chunks, effects: errors };
        const initial = await runner.measure({ ...data, id: 1 });
        const stats = initial.progress.get('same');
        assert.equal(stats.required, w * h);
        assert.deepEqual(stats.colorBreakdown['0,0,0'].firstWrongPixel, [x, y]);
        assert.deepEqual(stats.colorBreakdown['0,0,0'].firstMissingPixel, [x + 1, y]);
        paint(tile, x, y, black);
        const next = await runner.measure({ ...data, id: 2, previous: 1 });
        assert.equal(next.progress.get('same').painted, 1);
        assert.deepEqual(
          next.patches.map(({ x, y, image }) => [x, y, image.data.byteLength]),
          [
            [3 * x, 3 * y, 36],
            [3 * x, 3 * y, 4],
          ]
        );
        assert.deepEqual(runner.reads.slice(-2), [
          [w, h],
          [w, h],
        ]);
        const full = await worker().measure({ ...data, cacheEnabled: false, id: 3 });
        assert.deepEqual(next.progress, full.progress);
      }
    assert.equal(
      runner.reads.reduce((n, [w, h]) => n + w * h, 0),
      2 * 20000
    );
  }
});

test('one packed board read handles touching bounds, row offsets and nonzero tile origins', async () => {
  const runner = worker();
  await runner.viewport(['0,0']);
  const tile = board();
  const chunks = [
    chunk('a', 751, 921, 40, 71),
    chunk('b', 791, 935, 39, 65),
    chunk('c', 0, 0, 57, 50),
  ];
  for (const {
    coords: { pixelX: x, pixelY: y },
  } of chunks) {
    paint(tile, x + 1, y + 2, black);
    paint(tile, x + 35, y + 46, red);
  }
  const data = { chunks, board: tile, id: 1 };
  const result = await runner.measure(data);
  assert.equal(runner.reads.length, 1);
  const [[w, h]] = runner.reads;
  assert.ok(w * h < 15000);
  assert.deepEqual(
    result.progress,
    (await worker().measure({ ...data, cacheEnabled: false })).progress
  );
  for (const {
    coords: { pixelX: x, pixelY: y },
    id,
  } of chunks) {
    assert.deepEqual(result.progress.get(id).colorBreakdown['0,0,0'].firstWrongPixel, [
      x + 35,
      y + 46,
    ]);
  }
});

test('overlap, repeated IDs, unusual boards, inadmissible samples and noncentral pixels keep full reads', async () => {
  const a = chunk('a', 20, 30, 10, 15);
  const noncentral = chunk('checker', 700, 200, 5, 5);
  paint(noncentral.blob, 0, 0, red);
  const inputs = [
    { chunks: [a, chunk('b', 29, 44, 25, 20)] },
    { chunks: [a, chunk('a', 200, 300, 7, 8)] },
    { board: board(500) },
    { cacheEnabled: false },
    { budget: { bytes: 1, entries: 1 } },
    { names: [] },
    { chunks: [a, noncentral], effects: errors },
  ];
  for (const { budget, names, ...input } of inputs) {
    const runner = worker();
    await runner.viewport(names ?? ['0,0'], budget);
    const data = { board: board(), chunks: [a], id: 1, ...input };
    const result = await runner.measure(data);
    assert.deepEqual(runner.reads, [[1000, 1000]]);
    const reference = await worker().measure({ ...data, cacheEnabled: false });
    assert.deepEqual(result, reference);
  }
});

test('only changed subtiles move, in tile coordinates, and a missed reply restores all layers', async () => {
  const tile = board();
  const chunks = [chunk('one', 23, 15, 76, 76), chunk('two', 802, 941, 54, 59)];
  const runner = worker();
  await runner.viewport(['0,0']);
  let id = 0;
  async function observe(previous = id) {
    const data = { id: ++id, previous, board: tile, chunks, effects: errors };
    const result = await runner.measure(data);
    assert.deepEqual(
      result.progress,
      (await worker().measure({ ...data, cacheEnabled: false })).progress
    );
    return result.patches
      .filter((p) => p.partial)
      .map(({ x, y, image }) => [x / 3, y / 3, image.width / 3, image.height / 3]);
  }
  const all = [
    [23, 15, 76, 76],
    [802, 941, 54, 59],
  ];
  assert.deepEqual(await observe(), all);
  paint(tile, 10, 20, red);
  assert.deepEqual(await observe(), []);
  paint(tile, 63, 32, black);
  assert.deepEqual(await observe(), [[32, 32, 32, 32]]);
  paint(tile, 23, 15, red);
  paint(tile, 855, 999, black);
  assert.deepEqual(await observe(), [
    [23, 15, 9, 17],
    [832, 992, 24, 8],
  ]);
  paint(tile, 62, 32, red);
  paint(tile, 64, 32, red);
  assert.deepEqual(await observe(), [[32, 32, 64, 32]]);
  assert.deepEqual(await observe(id - 1), all);
  assert.deepEqual(await observe(), []);
  await runner.viewport([]);
  await runner.viewport(['0,0']);
  assert.deepEqual(await observe(), all);
});

test('shared WebGL masks start complete and partial updates reconstruct the full result', async () => {
  const runner = worker();
  await runner.viewport(['0,0']);
  const tile = board();
  const chunks = [chunk('a', 51, 42, 45, 28), chunk('b', 920, 920, 80, 80)];
  const effects = { ...errors, shader: true, showUnpaintedAsWrong: true };
  const mask = new Uint8Array(1e6);
  const changes = [
    [63, 63, black],
    [64, 63, red],
    [975, 996, black],
    [80, 66, red],
    [0, 0, red],
  ];
  for (const [i, change] of changes.entries()) {
    paint(tile, ...change);
    const data = { id: i + 1, previous: i === 3 ? 1 : i, chunks, board: tile, effects };
    const result = await runner.measure(data);
    const reference = await worker().measure({ ...data, cacheEnabled: false });
    assert.deepEqual(result.progress, reference.progress);
    const expected = [
      [0, 0, 1000, 1000],
      [64, 42, 32, 22],
      [960, 992, 32, 8],
      [0, 0, 1000, 1000],
      null,
    ][i];
    assert.deepEqual(
      result.patches.map(({ x, y, image }) => [x, y, image.width, image.height]),
      expected ? [expected] : []
    );
    for (const { x, y, image } of result.patches) {
      for (let row = 0; row < image.height; row++) {
        mask.set(
          image.data.subarray(row * image.width, (row + 1) * image.width),
          (y + row) * 1000 + x
        );
      }
    }
    assert.deepEqual(mask, reference.patches[0].image.data);
  }
});

test('neighboring long arms and transparent dots survive clipped subtile repairs', async () => {
  const runner = worker();
  await runner.viewport(['0,0']);
  const tile = board();
  const a = chunk('arms', 17, 28, 105, 12);
  a.blob.data.fill(0);
  // Changes on either side of the 64 and 96 grid lines also affect
  // transparent cells and arms whose origins lie beyond the output rect.
  for (const x of [40, 51, 57, 63, 65, 74, 82, 94, 97, 106, 117])
    paint(a.blob, (x - 17) * 3 + 1, 13, x === 74 ? red : black);
  a.enhancedColors = ['0,0,0'];
  a.disabledColors = ['255,0,0'];
  const chunks = [a, chunk('b', 123, 28, 3, 12)];
  const effects = {
    enhanceWrongColors: true,
    crosshairEnhancedSize: true,
    crosshairRadius: 96,
    crosshairBorder: true,
    crosshairColor: { rgb: [47, 18, 250], alpha: 187 },
  };
  const restored = new Uint8ClampedArray(a.blob.data.length);
  for (const [i, change] of [
    [65, 32, red],
    [63, 32, black],
    [64, 32, red],
    [97, 32, black],
    [65, 32, black],
    [64, 32, [0, 0, 0, 0]],
  ].entries()) {
    paint(tile, ...change);
    const data = { id: i + 1, previous: i, chunks, board: tile, effects };
    const result = await runner.measure(data);
    const reference = await worker().measure({ ...data, cacheEnabled: false });
    assert.deepEqual(result.progress, reference.progress);
    for (const { image, x, y } of result.patches) {
      if (x >= 123 * 3) continue;
      for (let row = 0; row < image.height; row++) {
        restored.set(
          image.data.subarray(row * image.width * 4, (row + 1) * image.width * 4),
          ((row + y - 28 * 3) * a.blob.width + x - 17 * 3) * 4
        );
      }
    }
    assert.deepEqual(restored, reference.patches[0].image.data);
  }
});

test('a palette over 256 colors or insufficient space for history retains full calculations', async () => {
  const photo = chunk('photo', 5, 5, 17, 17);
  for (let i = 0; i < 257; i++)
    paint(photo.blob, 3 * (i % 17) + 1, 3 * Math.floor(i / 17) + 1, [i % 256, i >> 8, 128, 255]);
  for (const [first, bytes] of [
    [photo, 4194304],
    [chunk('a', 5, 5, 17, 17), 620],
  ]) {
    const runner = worker();
    await runner.viewport(['0,0'], { bytes, entries: 2 });
    const data = {
      id: 1,
      chunks: [first, chunk('b', 150, 140, 17, 17)],
      board: board(),
      effects: errors,
    };
    const result = await runner.measure(data);
    assert.deepEqual(runner.reads, [[1000, 1000]]);
    assert.deepEqual(result, await worker().measure({ ...data, cacheEnabled: false }));
  }
});
