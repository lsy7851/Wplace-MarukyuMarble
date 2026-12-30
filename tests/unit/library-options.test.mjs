// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSource } from '../aliased.mjs';
import { installCanvas } from '../archive/canvas.mjs';
import { scenarios } from '../archive/fixtures.mjs';
import { exportLibrary, generate, loadFormat, prepare } from '../archive/runtime.mjs';
const { browseLibrary, libraryOptions, templateFingerprint } = await loadSource(`
 export * from '@/utils/libraryOptions.js';
 export {templateFingerprint} from '@/utils/templateSync.js';
`);
installCanvas();
test('metadata validates folder paths and tags, defaults never grow old backups', () => {
  assert.equal(libraryOptions({ tags: [], opacity: 100, shape: 'dot' }), undefined);
  assert.deepEqual(libraryOptions({ folder: 'Art/ Team', tags: ['red', 'red', '  ', ' team '] }), {
    folder: 'Art/Team',
    tags: ['red', 'team'],
  });
  for (const bad of [
    { folder: '../data' },
    { folder: 'a//b' },
    { tags: [false] },
    { opacity: -2 },
    { shape: 'bad' },
    { minZoom: 20 },
  ])
    assert.throws(() => libraryOptions(bad));
});
test('search filters nested folders, names and tags without changing the saved order', () => {
  const templates = [
    { id: 'a', displayName: 'Black', options: { folder: 'A/Team', tags: ['North'] } },
    { id: 'b', displayName: 'Blue', options: { folder: 'B' } },
  ];
  assert.equal(browseLibrary(templates, { query: '#north bl', folder: 'A' }).length, 1);
  const summaries = new Map([
    ['a', { foundWrong: 1, remaining: 20 }],
    ['b', { foundWrong: 2, remaining: 4 }],
  ]);
  assert.equal(browseLibrary(templates, { order: 'wrong', summaries })[0].id, 'b');
  assert.equal(browseLibrary(templates, { order: 'remaining', summaries })[0].id, 'a');
  assert.equal(templates[0].id, 'a');
});
test('v2 and sync retain template metadata and Skirk output stays compatible', async () => {
  const api = await loadFormat();
  const input = await generate(
    api,
    prepare(
      api,
      scenarios.find((s) => s.name === 'corners')
    )
  );
  const first = (file) => Object.values(file.templates)[0];
  const base = await templateFingerprint(first(await exportLibrary(api, input)));
  const options = {
    folder: 'Team/River',
    tags: ['blue'],
    opacity: 58,
    shape: 'slash',
    minZoom: 12,
  };
  input.templates[0].options = options;
  const file = await exportLibrary(api, input);
  assert.notEqual(await templateFingerprint(first(file)), base);
  const entries = await api.decodeArchive(JSON.parse(JSON.stringify(file)));
  assert.deepEqual(entries[0].template.options, options);
  assert.equal(first(await exportLibrary(api, input, { legacy: true })).options, undefined);
});
