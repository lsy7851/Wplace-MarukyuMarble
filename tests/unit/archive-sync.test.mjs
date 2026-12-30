// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { loadSource } from '../aliased.mjs';
import { installCanvas } from '../archive/canvas.mjs';
import { scenarios } from '../archive/fixtures.mjs';
import { exportLibrary, generate, library, loadFormat, prepare } from '../archive/runtime.mjs';

globalThis.window = { addEventListener() {} };
const {
  useTemplateSync,
  setActivePinia,
  createPinia,
  useIndexedDB,
  openDB,
  browserSync,
  fingerprint,
  templateFingerprint,
} = await loadSource(`
  export { useTemplateSync } from '@/composables/features/useTemplateSync.js';
  export { createPinia, setActivePinia } from 'pinia';
  export { useIndexedDB } from '@/composables/storage/useIndexedDB.js';
  export { browserSync } from '@/composables/storage/syncProviders.js';
  export { fingerprint, templateFingerprint } from '@/utils/templateSync.js';
  export { openDB } from 'idb';
`);
const api = await loadFormat();
installCanvas();
setActivePinia(createPinia());
const db = useIndexedDB();
const { review } = useTemplateSync();
const fixture = await generate(
  api,
  prepare(
    api,
    scenarios.find((row) => row.name === 'corners')
  )
);
const legacy = await exportLibrary(api, fixture, { legacy: true });

async function seed(entries) {
  await db.clearLibrary();
  const raw = await openDB('marukyu-marble', 2);
  await raw.put('library-state', true, 'migrated');
  raw.close();
  await db.addTemplates(
    entries.map(({ template, tiles }) => ({ metadata: template.toJSON(), chunks: tiles }))
  );
}

function transport() {
  // In-memory stand-in for the extension's sync storage, including real quota checks.
  const data = {};
  return browserSync({
    get: async () => structuredClone(data),
    set: async (values) => Object.assign(data, values),
  });
}

async function sync(provider, expected, restore = true) {
  const pending = await review(provider);
  const plan = pending.plan(restore);
  assert.deepEqual(
    plan.changes.map((change) => change.action),
    expected
  );
  await pending.apply(plan);
}

test('IndexedDB and browser sync restore native blobs on an empty device without duplicate transfers', async () => {
  await seed(fixture.entries);
  const provider = transport();
  await sync(provider, ['send']);
  const text = await provider.read();
  const shared = JSON.parse(text);
  assert.equal(shared.whoami, 'MarukyuMarble');
  const [record] = Object.values(shared.templates);
  assert.equal(record.thumbnail, undefined);
  assert.ok(Object.values(record.tiles).every((data) => data.startsWith('i8:')));
  await sync(provider, []);
  await seed([]);
  await sync(provider, ['receive']);
  const [saved] = await db.loadTemplates();
  const keys = await db.getTemplateTileKeys(saved.id);
  assert.equal(keys.length, 4);
  for (const key of keys) {
    const blob = await db.loadTile(saved.id, key);
    const original = fixture.entries[0].tiles.get(key);
    assert.equal(blob.type, original.type);
    assert.deepEqual(await blob.arrayBuffer(), await original.arrayBuffer());
  }
  await sync(provider, []);
  assert.equal(await provider.read(), text);
});

test('a previous PNG baseline still recognizes a one-sided edit, and its data stays readable', async () => {
  const [entry] = await api.decodeArchive(legacy);
  await seed([entry]);
  const file = { ...legacy, formatVersion: 2 };
  const [record] = Object.values(file.templates);
  const syncId = (record.syncId = crypto.randomUUID());
  const hash = await templateFingerprint(record);
  const libraryId = crypto.randomUUID();
  file.sync = { version: 1, libraryId, hash: await fingerprint(JSON.stringify(file.templates)) };
  const raw = await openDB('marukyu-marble', 2);
  await raw.put(
    'library-state',
    { id: crypto.randomUUID(), rows: [{ localId: entry.template.id, syncId, hash }] },
    ['mmTemplateSync', libraryId]
  );
  raw.close();
  const provider = transport();
  await provider.write('', JSON.stringify(file));
  await db.updateTemplates([{ id: entry.template.id, changes: { displayName: 'New name' } }]);
  await sync(provider, ['updateShared']);
  await sync(provider, []);
  const [shared] = Object.values(JSON.parse(await provider.read()).templates);
  assert.equal(shared.syncId, syncId);
  assert.equal(shared.name, 'New name');
  const [stored] = await db.loadTemplates();
  const original = await api.encodeArchive([api.Template.fromJSON(stored)], db, { legacy: true });
  assert.deepEqual(Object.values(original.templates)[0].tiles, record.tiles);
});

test('matching compact and PNG backups are paired once and keep local edits on later syncs', async () => {
  const old = await api.decodeArchive(legacy);
  const backup = await exportLibrary(api, library(old));
  const compact = await api.decodeArchive(backup);
  const provider = transport();
  // Reproduce a pre-upgrade device even if the new sender can compact old PNGs.
  const pngFile = structuredClone(legacy);
  pngFile.formatVersion = 2;
  Object.values(pngFile.templates)[0].syncId = crypto.randomUUID();
  pngFile.sync = {
    version: 1,
    libraryId: crypto.randomUUID(),
    hash: await fingerprint(JSON.stringify(pngFile.templates)),
  };
  await provider.write('', JSON.stringify(pngFile));
  await seed(compact);
  await sync(provider, []);
  const [entry] = await db.loadTemplates();
  await db.updateTemplates([{ id: entry.id, changes: { enabled: false } }]);
  await sync(provider, ['updateShared']);
  await sync(provider, []);
  await seed(old);
  await db.updateTemplates([{ id: old[0].template.id, changes: { enabled: false } }]);
  await sync(provider, []);
  await db.deleteTemplates([old[0].template.id]);
  await sync(provider, ['deleteShared'], false);
});

test('different pixels at the same origin stay separate and a damaged payload cannot change the library', async () => {
  const provider = transport();
  await seed(fixture.entries);
  await sync(provider, ['send']);
  const text = await provider.read();
  const inputs = prepare(
    api,
    scenarios.find((row) => row.name === 'corners')
  );
  inputs[0].regions[0].image.data.set([12, 34, 56, 255], 0);
  const other = await generate(api, inputs);
  await seed(other.entries);
  const pending = await review(provider);
  assert.deepEqual(
    pending.plan(true).changes.map(({ action }) => action),
    ['send', 'receive']
  );
  const file = JSON.parse(text);
  const [record] = Object.values(file.templates);
  record.tiles[Object.keys(record.tiles)[0]] = 'i8:broken';
  await provider.write(text, JSON.stringify(file));
  await assert.rejects(review(provider), /complete Marukyu Marble sync file/);
  assert.equal((await db.loadTemplates()).length, 1);
  assert.equal((await db.loadTemplates())[0].colorPalette['12,34,56'], 1);
});

test('a 1000×1000 poster fits the unchanged browser quota and restores its colors', async () => {
  const input = await generate(
    api,
    prepare(
      api,
      scenarios.find((row) => row.name === 'poster')
    )
  );
  await seed(input.entries);
  const provider = transport();
  await sync(provider, ['send']);
  const original = await provider.read();
  await seed([]);
  await sync(provider, ['receive']);
  const [record] = await db.loadTemplates();
  assert.deepEqual(record.colorPalette, input.templates[0].colorPalette);
  assert.equal(record.pixelCount, 1_000_000);
  assert.equal(await provider.read(), original);
});
