// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { ImageData } from '@napi-rs/canvas';
import { checkPacking, packIndices, unpackIndices } from '../../src/utils/indexedPacking.js';
import { loadSource } from '../aliased.mjs';
import { fixture } from '../archive/fixtures.mjs';
import { drawTemplatePixels } from '../../src/workers/templatePixels.js';
import { expandDots } from '../../src/workers/templateDots.js';

globalThis.ImageData = ImageData;

const { decodeIndexed, encodeIndexed, indexTile, indexedStats, densePixels } = await loadSource(
  "export * from '@/utils/indexedTile.js';"
);

test('indexed tiles keep all original pixels, transparency, palette counts and 3x dot placement', async () => {
  for (const [width, height, pattern] of [
    [1, 1, 'art'],
    [17, 9, 'noise'],
    [211, 317, 'sparse'],
    [319, 250, 'art'],
    [257, 201, 'noise'],
  ]) {
    const image = fixture({ width, height, pattern });
    const tile = indexTile(image);
    const bytes = new Uint8Array(await (await encodeIndexed(tile)).arrayBuffer());
    const result = await decodeIndexed(bytes);
    assert.deepEqual(result, tile);
    assert.deepEqual(densePixels(result).data, image.data);
    const original = new ImageData(width * 3, height * 3);
    const stats = drawTemplatePixels(image, original, 3);
    assert.deepEqual(indexedStats(result), stats);
    assert.deepEqual(expandDots(result).data, original.data);
    assert.notEqual(result.data.buffer, result.indices.buffer);
    assert.notEqual(result.indices.buffer, bytes.buffer);
  }
});

test('256 colors including index 255 are lossless, other tile layouts stay PNG', async () => {
  const image = fixture({ width: 256, height: 1, pattern: 'overflow' });
  const tile = indexTile(image);
  assert.equal(tile.indices[255], 255);
  assert.deepEqual(await decodeIndexed(await encodeIndexed(tile)), tile);
  assert.equal(indexTile(fixture({ width: 257, height: 1, pattern: 'overflow' })), undefined);
  for (const color of [
    [1, 2, 3, 254],
    [0, 0, 0, 1],
    [1, 0, 0, 0],
    [222, 250, 206, 255],
  ]) {
    image.data.set(color);
    assert.equal(indexTile(image), undefined);
  }
});

test('run lengths include single pixels, varint boundaries and an entire transparent board', async () => {
  const indices = new Uint8Array(1000000);
  let start = 0;
  for (const n of [1, 2, 6, 7, 127, 128, 129, 16384, 16385]) {
    indices.fill(1, start, start + n);
    start += n + 1;
  }
  const tile = {
    width: 1000,
    height: 1000,
    data: Uint8ClampedArray.of(0, 0, 0, 0, 0, 0, 0, 255),
    indices,
  };
  const packed = await encodeIndexed(tile);
  assert.ok(packed.size < 80);
  assert.deepEqual(await decodeIndexed(packed), tile);
  indices.fill(0);
  assert.ok((await encodeIndexed(tile)).size < 24);
});

test('reject malformed packets, out-of-range indices, runs and overlong decompressed streams', async () => {
  const valid = [1, 0, 0, 2, 0, 1, 0, 12, 34, 56, 255, 0, 0];
  const header = valid.slice(0, -2);
  for (const [index, value] of [
    [0, 2],
    [1, 9],
    [2, 4],
    [3, 0],
    [5, 0],
    [6, 255],
    [10, 32],
    [12, 1],
  ]) {
    await assert.rejects(
      decodeIndexed(Uint8Array.from(valid.with(index, value))),
      /Invalid indexed/
    );
  }
  for (const bytes of [
    [],
    header,
    valid.slice(0, -1),
    [...valid, 0],
    [...header.with(1, 1), 0, 2],
    [...header.with(1, 1), 0, 128],
    [...header.with(1, 1), 1, 1],
    [...header.with(1, 1), 0, 0],
    [...header.with(1, 2), 1, 2],
    [...header.with(1, 2).with(3, 100), ...deflateSync(new Uint8Array(200000))],
    [...header.with(1, 2).with(3, 100), ...deflateSync(new Uint8Array(99))],
    [...header.with(1, 1).with(3, 100), 0, 128, 128, 128, 1],
  ])
    await assert.rejects(decodeIndexed(Uint8Array.from(bytes)), /Invalid indexed/);
});

test('bounded stream writes reconstruct multiple input chunks and reject a missing final chunk', async () => {
  const image = fixture({ width: 402, height: 477, pattern: 'noise' });
  const tile = indexTile(image);
  const blob = await encodeIndexed(tile);
  assert.ok(blob.size > 128 * 1024);
  const data = new Uint8Array(await blob.arrayBuffer());
  assert.ok(data[1] & 2);
  assert.deepEqual(await decodeIndexed(blob), tile);
  await assert.rejects(decodeIndexed(data.slice(0, -4)), /Invalid indexed/);
});

test('copy packets can overlap in each direction but must stay inside decoded pixels', async () => {
  const header = [1, 4, 0, 4, 0, 3, 1, 0, 0, 0, 0, 10, 20, 30, 255];
  const cases = [
    [[1], 0, 1],
    [[1, 0, 0, 1], 1, 3],
    [[0, 1, 0, 0, 1], 2, 5],
    [[0, 0, 1, 1], 3, 4],
  ];
  for (const [start, group, distance] of cases) {
    const token = 2 + group * 32 + 12 - start.length - 2;
    const tile = await decodeIndexed(Uint8Array.from([...header, ...start, token]));
    const expected = [...start];
    while (expected.length < 12) expected.push(expected[expected.length - distance]);
    assert.deepEqual([...tile.indices], expected);
  }
  for (const packet of [
    [...header, 2],
    [...header, 1, 34],
    [...header, 1, 66],
    [...header, 1, 98],
    [...header, 0, 255],
    [...header, 0, 2],
    [...header, 0, 11, 0],
    [...header.with(1, 5), 0, 11],
    [...header.with(3, 1), 1, 34],
    [1, 4, 0, 1, 0, 1, 128, ...new Uint8Array(129 * 4), 0],
  ])
    await assert.rejects(decodeIndexed(Uint8Array.from(packet)), /Invalid indexed/);
});

test('adaptive packets keep 8-bit literals across palette boundaries and varied rectangular crops', async () => {
  const flags = new Set();
  for (const colors of [2, 63, 64, 127, 128, 129, 256]) {
    const data = fixture({ width: colors, height: 1, pattern: 'overflow' }).data;
    for (const [width, height] of [
      [1, 998],
      [997, 1],
      [98, 31],
      [211, 180],
    ]) {
      const indices = Uint8Array.from(
        { length: width * height },
        (_, i) => (Math.floor(i / 9) + Math.floor(i / width / 12)) % colors
      );
      const tile = { data, indices, width, height };
      const packet = new Uint8Array(await (await encodeIndexed(tile)).arrayBuffer());
      flags.add(packet[1]);
      if (colors > 128) assert.equal(packet[1] & (4 | 8), 0);
      assert.deepEqual(await decodeIndexed(packet), tile);
    }
  }
  assert.ok(flags.has(4) && flags.has(10), 'exercise direct copies and deflated edge packets');
});

test('edge corrections that shift either way or reference a neighboring column are reversible', async () => {
  const header = [1, 8, 0, 6, 0, 2, 1, 0, 0, 0, 0, 12, 34, 56, 255];
  // Row 1 is 000111. Predict 00 (-1), then 1111 from the next column above.
  const first = [0, 99, 1, 99];
  const tile = await decodeIndexed(Uint8Array.from([...header, ...first, 3, 34]));
  assert.deepEqual([...tile.indices], [0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 1]);
  const secondNeighbor = await decodeIndexed(Uint8Array.from([...header, ...first, 3, 66]));
  assert.deepEqual(secondNeighbor.indices, tile.indices);
  const shifted = await decodeIndexed(Uint8Array.from([...header, ...first, 4, 2]));
  assert.deepEqual([...shifted.indices], [0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 1, 1]);
  for (const body of [
    [2, 2],
    [0, 103],
    [1, 1, 1],
    [...first, 33],
    [...first, 32],
    [...first, 3, 68],
    [...first, 3],
    [...first, 4, 2, 0],
    [...first, 1, 101, 66],
    [...first, 100, 2],
  ])
    await assert.rejects(decodeIndexed(Uint8Array.from([...header, ...body])), /Invalid indexed/);
});

test('lossless packets restore even without stream compression, including uneven row endings', async () => {
  const original = globalThis.CompressionStream;
  try {
    globalThis.CompressionStream = undefined;
    for (const [width, height, pattern] of [
      [85, 77, 'art'],
      [240, 200, 'art'],
      [325, 260, 'dither'],
      [178, 311, 'sparse'],
    ]) {
      const image = fixture({ width, height, pattern });
      const tile = indexTile(image);
      const packet = new Uint8Array(await (await encodeIndexed(tile)).arrayBuffer());
      assert.equal(packet[1] & 2, 0);
      assert.deepEqual(await decodeIndexed(packet), tile);
    }
  } finally {
    globalThis.CompressionStream = original;
  }
});

test('seeded round trips cover all four transforms, including narrow tiles and 128/129 colors', () => {
  let seed = 1486;
  function next() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return seed >>> 0;
  }
  const modes = new Set();
  for (let i = 0; i < 160; i++) {
    const width = 1 + (next() % 317),
      height = 1 + (next() % 254);
    const colors = [1, 2, 4, 64, 71, 128, 129, 187, 255, 256][i % 10];
    const original = new Uint8Array(width * height);
    for (let p = 0; p < original.length; ) {
      const span = 1 + (next() % (1 + (i % 44)));
      original.fill(next() % colors, p, p + span);
      p += span;
    }
    const { mode, body } = packIndices(original, width, colors);
    modes.add(mode);
    checkPacking(mode, colors);
    assert.deepEqual(unpackIndices(body, width, height, colors, mode), original);
  }
  assert.deepEqual(modes, new Set([0, 1, 4, 8]));
});
