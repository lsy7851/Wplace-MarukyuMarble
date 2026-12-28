// SPDX-License-Identifier: MPL-2.0

import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';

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
    OffscreenCanvas,
    performance,
    createImageBitmap: async (blob) => blob,
  });
  return {
    reads,
    viewport: (names, budget) => self.onmessage({ data: { type: 'viewport', names, budget } }),
    async measure(data) {
      reply = undefined;
      await self.onmessage({ data: { cacheEnabled: true, ...data } });
      assert.ok(reply?.progress instanceof Map, 'worker returned progress');
      return reply;
    },
  };
}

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
