// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const { outputFiles } = await build({
  stdin: {
    contents: `
      export { renderChunk, validArea, workAreaView, selectionBetween } from '@/utils/workArea.js';
      export { Template } from '@/models/Template.js';
    `,
    resolveDir: resolve('.'),
  },
  alias: { '@': resolve('src') },
  bundle: true,
  format: 'esm',
  write: false,
});
const { Template, validArea, renderChunk, workAreaView, selectionBetween } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
);

const source = new Template({
  id: 'source',
  coords: [100, 200, 998, 999],
  imageWidth: 5,
  imageHeight: 4,
  colorPalette: { '0,0,0': 20 },
  workArea: { x: 1, y: 0, width: 2, height: 2, enabled: true, colorPalette: { '0,0,0': 4 } },
});

test('inclusive reverse drag, one-pixel selections and invalid numeric input', () => {
  const a = { x: 4, y: 3 };
  assert.deepEqual(selectionBetween(a, a), { ...a, width: 1, height: 1 });
  assert.deepEqual(selectionBetween(a, { x: 2, y: 1 }), { x: 2, y: 1, width: 3, height: 3 });
  assert.ok(validArea(source, selectionBetween(a, a)));
  for (const change of [{ x: -1 }, { x: 4 }, { y: 3 }, { width: 0 }, { height: 1.5 }, { y: '' }]) {
    assert.equal(validArea(source, { ...source.workArea, ...change }), false);
  }
});

test('view and per-tile crop share a single origin across both seams and leave source metadata intact', () => {
  const view = workAreaView(source);
  assert.deepEqual(view.coords, [100, 200, 999, 999]);
  assert.equal(view.colorPalette['0,0,0'], 4);
  assert.equal(source.colorPalette['0,0,0'], 20);
  assert.equal(workAreaView(view), view);
  const slices = [...Template.regions(source.coords, 5, 4)].map(({ key }) =>
    renderChunk(view, key)
  );
  assert.deepEqual(
    slices.map(({ crop }) => crop),
    [
      [1, 0, 1, 1],
      [0, 0, 1, 1],
      [1, 0, 1, 1],
      [0, 0, 1, 1],
    ]
  );
  assert.deepEqual(
    slices.map(({ coords }) => [coords.pixelX, coords.pixelY]),
    [
      [999, 999],
      [0, 999],
      [999, 0],
      [0, 0],
    ]
  );
  const saved = Template.fromJSON(source.toJSON());
  saved.workArea = { ...saved.workArea, enabled: false };
  assert.equal(workAreaView(saved), saved);
  assert.deepEqual(saved.coords, source.coords);
});

test('the view skips excluded tiles and uses an untouched original for a fully selected chunk', () => {
  const view = workAreaView({
    ...source,
    workArea: { ...source.workArea, x: 2, y: 1, width: 3, height: 3 },
  });
  const slices = [...Template.regions(source.coords, 5, 4)].map(({ key }) =>
    renderChunk(view, key)
  );
  assert.deepEqual(slices.slice(0, 3), [null, null, null]);
  assert.equal(slices[3].crop, undefined);
  assert.deepEqual(view.coords, [101, 201, 0, 0]);
});
