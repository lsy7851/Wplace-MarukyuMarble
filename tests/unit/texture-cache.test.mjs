// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { packTexture, unpackTexture } from '../../src/workers/textureCache.js';

const coords = { pixelX: 0, pixelY: 0 };

test('stored textures retain alpha and the original palette before display filters', async () => {
  const width = 500;
  const height = 500;
  const indices = Uint8Array.from({ length: width * height }, (_, i) => i % 256);
  const original = Uint8ClampedArray.from({ length: 1024 }, (_, i) => i % 256);
  const record = packTexture({
    width,
    height,
    indices,
    original,
    data: new Uint8ClampedArray(1024),
  });
  assert.equal(record.blob.size, width * height + 1024);
  assert.deepEqual(await unpackTexture(record, coords), { width, height, indices, data: original });
  assert.equal(await unpackTexture(record, { ...coords, pixelY: 501 }), undefined);
  assert.equal(await unpackTexture({ ...record, version: 99 }, coords), undefined);
});

test('small or unindexed samples and malformed cached records fall back to the PNG', async () => {
  const data = Uint8ClampedArray.of(0, 0, 0, 255);
  assert.equal(packTexture({ width: 1, height: 1, indices: new Uint8Array(1), data }), undefined);
  assert.equal(packTexture({ width: 512, height: 512, data }), undefined);
  const indices = new Uint8Array(512 * 512);
  indices[12345] = 1;
  const record = packTexture({ width: 512, height: 512, data, indices });
  assert.equal(await unpackTexture(record, coords), undefined);
  for (const blob of [null, new Blob([indices]), new Blob([indices, data, 'x'])]) {
    assert.equal(await unpackTexture({ ...record, blob }, coords), undefined);
  }
});
