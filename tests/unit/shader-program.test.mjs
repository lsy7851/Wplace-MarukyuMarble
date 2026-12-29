// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const { outputFiles } = await build({
  entryPoints: ['src/composables/rendering/shaderProgram.js'],
  alias: { '@': resolve('src') },
  bundle: true,
  format: 'esm',
  write: false,
});
const { applyMask } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
);
const patch = (x, y, width, height, bytes) => ({
  x,
  y,
  image: { width, height, data: Uint8Array.from(bytes) },
});

test('combined dirty masks survive a style rebuild even before a render frame', () => {
  const entry = { art: { width: 3, height: 2 }, dirty: [] };
  const strip = patch(1, 0, 1, 2, [9, 8]);
  assert.throws(() => applyMask(entry, [strip]), /Missing shader mask/);
  const full = () => patch(0, 0, 3, 2, [1, 2, 3, 4, 5, 6]);
  applyMask(entry, [full()]);
  applyMask(entry, [strip, patch(0, 1, 1, 1, [7])]);
  assert.deepEqual([...entry.mask], [1, 9, 3, 7, 8, 6]);
  applyMask(entry, []);
  assert.equal(entry.dirty.length, 3);
  applyMask(entry, [full()]);
  assert.equal(entry.dirty.length, 1);
  assert.deepEqual([...entry.mask], [1, 2, 3, 4, 5, 6]);
});
