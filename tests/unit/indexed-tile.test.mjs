// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { ImageData } from '@napi-rs/canvas';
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
