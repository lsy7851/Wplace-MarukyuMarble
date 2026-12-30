/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * Original work Copyright (c) SwingTheVine
 * Derived from works by Hao-1337 and pixelkat5
 * Modified work Copyright (c) Seris0
 * Modified work Copyright (c) 2025 lsy7851 and Marukyu Marble Contributors
 */

import { openDB } from 'idb';
import { chromeStorageCompat } from '@/utils/storageCompat.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { MAX_TEXTURES } from '@/workers/textureCache.js';

const TILES = 'template-tiles';
const TEMPLATES = 'templates';
const STATE = 'library-state';
const TEXTURES = 'indexed-textures';
const SYNC = 'mmTemplateSync';
const REVIEW = 'mmReviewHistory';

// Local-only review samples. Keep at most three snapshots in the entire
// library. Loading the index never materializes the large pixel arrays.
async function reviewHistory() {
  return (await (await getDB()).get(STATE, REVIEW)) ?? [];
}
async function reviewSample(id) {
  return (await getDB()).get(STATE, [REVIEW, id]);
}
async function saveReviewSample(id, scope, entries) {
  return write([STATE], async (tx) => {
    const next = ((await tx.store.get(REVIEW)) ?? []).filter((item) => item.id !== id);
    if (entries) {
      next.unshift({ id, scope, at: Date.now() });
      await tx.store.put(entries, [REVIEW, id]);
    } else await tx.store.delete([REVIEW, id]);
    while (next.length > 3) await tx.store.delete([REVIEW, next.pop().id]);
    await tx.store.put(next, REVIEW);
    return next;
  });
}
let connection;

function getDB() {
  if (!connection) {
    connection = openDB('marukyu-marble', 2, {
      upgrade(db, previous) {
        if (previous < 1) db.createObjectStore(TILES);
        if (previous < 2) {
          const templates = db.createObjectStore(TEMPLATES, { keyPath: 'id' });
          templates.createIndex('by-order', 'sortID');
          db.createObjectStore(STATE);
        }
      },
      blocked() {
        useStatusStore().handleDisplayError(
          'Close other Wplace tabs to finish upgrading the template library.'
        );
      },
      blocking() {
        connection?.then((db) => db.close());
        connection = undefined;
      },
      terminated() {
        connection = undefined;
      },
    }).catch((error) => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

// Do all decoding and extension storage reads before opening a transaction. Awaiting
// unrelated work inside an IndexedDB transaction allows it to auto-commit.
async function write(stores, operation) {
  const db = await getDB();
  const tx = db.transaction(stores, 'readwrite');
  try {
    const result = await operation(tx);
    await tx.done;
    return result;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // A failed IndexedDB request may already have aborted the transaction.
    }
    await tx.done.catch(() => {});
    throw error;
  }
}

function tileRange(id, prefix = '') {
  const start = id + ':' + prefix;
  return IDBKeyRange.bound(start, start + '\uffff');
}

async function loadTemplates() {
  const db = await getDB();
  if (!(await db.get(STATE, 'migrated'))) {
    // Keep the v1 sync snapshot intact for older installations. It is read once
    // per local tile database, never again after a successful migration or reset.
    const { templates = [] } = await chromeStorageCompat.sync.get('templates');
    if (!Array.isArray(templates)) throw new Error('Invalid legacy template library');
    await write([STATE, TEMPLATES], async (tx) => {
      const state = tx.objectStore(STATE);
      if (await state.get('migrated')) return;
      const records = tx.objectStore(TEMPLATES);
      for (const [index, template] of templates.entries()) {
        await records.add({
          ...template,
          sortID: Number.isSafeInteger(template.sortID) ? template.sortID : index,
        });
      }
      await state.put(true, 'migrated');
    });
  }
  return db.getAllFromIndex(TEMPLATES, 'by-order');
}

export function libraryRevision(records) {
  return JSON.stringify(records.map((t) => [t.id, t.sortID, t.updatedAt]));
}

async function syncBaseline(id) {
  return (await getDB()).get(STATE, [SYNC, id]);
}

async function addTemplates(entries, sync) {
  return write([TEMPLATES, TILES, STATE], async (tx) => {
    const records = tx.objectStore(TEMPLATES);
    const tiles = tx.objectStore(TILES);
    if (sync) {
      const state = tx.objectStore(STATE);
      const key = [SYNC, sync.libraryId];
      const current = await records.index('by-order').getAll();
      if (
        libraryRevision(current) !== sync.revision ||
        (await state.get(key))?.id !== sync.previous
      ) {
        throw new Error('Your templates changed. Review them again before syncing.');
      }
      await removeTextures(tx, sync.remove);
      for (const id of sync.remove) {
        await records.delete(id);
        await tiles.delete(tileRange(id));
      }
      await state.put(sync.baseline, key);
    }
    const last = await records.index('by-order').openKeyCursor(null, 'prev');
    let next = (last?.key ?? -1) + 1;
    const saved = [];
    for (const { metadata, chunks, replaceId, movedAt } of entries) {
      if (!chunks.size) throw new Error('Template has no tiles');
      const previous = replaceId ? await records.get(replaceId) : null;
      if (replaceId) {
        if (
          !previous ||
          (movedAt && previous.updatedAt !== movedAt) ||
          previous.displayName !== metadata.displayName ||
          previous.pixelCount !== metadata.pixelCount
        ) {
          throw new Error('The template changed in another tab. Reload before replacing it.');
        }
        if (movedAt) {
          // A moved template gets a fresh decode-cache identity. Preserve its
          // sync relationship as an edit, including on a later undo.
          const state = tx.objectStore(STATE);
          for (const key of await state.getAllKeys(IDBKeyRange.bound([SYNC], [SYNC, []]))) {
            const base = await state.get(key);
            const row = base?.rows?.find((row) => row.localId === replaceId);
            if (row) {
              row.localId = metadata.id;
              await state.put(base, key);
            }
          }
        }
        await records.delete(replaceId);
        await tiles.delete(tileRange(replaceId));
        await removeTextures(tx, [replaceId]);
      }
      // Retain an imported order when free and allocate a new one on collision.
      let sortID = previous?.sortID ?? metadata.sortID;
      if (
        !Number.isSafeInteger(sortID) ||
        sortID < 0 ||
        sortID >= Number.MAX_SAFE_INTEGER ||
        (!previous && (await records.index('by-order').getKey(sortID)) !== undefined)
      ) {
        sortID = next;
      }
      next = Math.max(next, sortID + 1);
      const record = { ...metadata, sortID };
      await records.add(record);
      for (const [key, blob] of chunks) {
        if (!blob?.size) throw new Error('Empty template tile');
        await tiles.add({ blob, createdAt: Date.now() }, record.id + ':' + key);
      }
      saved.push(record);
    }
    return saved;
  });
}

async function updateTemplates(updates) {
  return write([TEMPLATES], async (tx) => {
    for (const { id, changes } of updates) {
      const record = await tx.store.get(id);
      if (!record) throw new Error('Template no longer exists. Reload the page.');
      await tx.store.put({ ...record, ...changes });
    }
  });
}

async function deleteTemplates(ids) {
  await write([TEMPLATES, TILES, STATE], async (tx) => {
    await removeTextures(tx, ids);
    for (const id of ids) {
      await tx.objectStore(TEMPLATES).delete(id);
      await tx.objectStore(TILES).delete(tileRange(id));
    }
  });
}

async function clearLibrary() {
  await write([TEMPLATES, TILES, STATE], async (tx) => {
    await tx.objectStore(TEMPLATES).clear();
    await tx.objectStore(TILES).clear();
    await tx.objectStore(STATE).delete(IDBKeyRange.bound([TEXTURES], [TEXTURES, []]));
    await tx.objectStore(STATE).delete(TEXTURES);
    await tx.objectStore(STATE).delete(IDBKeyRange.bound([REVIEW], [REVIEW, []]));
    await tx.objectStore(STATE).delete(REVIEW);
    await tx.objectStore(STATE).delete(IDBKeyRange.bound([SYNC], [SYNC, []]));
    await tx.objectStore(STATE).put(true, 'migrated');
  });
}

// The source PNGs remain authoritative. Use a separate transaction for the
// optional cache so a quota failure cannot roll back a template import.
async function loadTexture(id, key) {
  try {
    return await (await getDB()).get(STATE, [TEXTURES, id, key]);
  } catch {
    return undefined;
  }
}

async function textureOrder(state) {
  const order = await state.get(TEXTURES);
  if (order === undefined) return [];
  if (
    Array.isArray(order) &&
    order.every(
      (name) =>
        Array.isArray(name) &&
        name.length === 3 &&
        name[0] === TEXTURES &&
        typeof name[1] === 'string' &&
        typeof name[2] === 'string'
    )
  )
    return order;
  return state.getAllKeys(IDBKeyRange.bound([TEXTURES], [TEXTURES, []]));
}

async function storeTexture(id, key, texture) {
  if (!texture) return;
  try {
    await write([STATE, TILES], async (tx) => {
      // A late decode may outlive deletion or replacement. New templates
      // always receive a fresh ID, including replacements and imports.
      if (!(await tx.objectStore(TILES).getKey(id + ':' + key))) return;
      const state = tx.objectStore(STATE);
      const order = await textureOrder(state);
      const next = order.filter((item) => item[1] !== id || item[2] !== key);
      const name = [TEXTURES, id, key];
      next.push(name);
      while (next.length > MAX_TEXTURES) await state.delete(next.shift());
      await state.put(texture, name);
      await state.put(next, TEXTURES);
    });
  } catch {
    // Private mode and full disks can still use the in-memory renderer.
  }
}

async function removeTextures(tx, ids) {
  const state = tx.objectStore(STATE);
  const order = await textureOrder(state);
  if (!order.length) return;
  const removed = new Set(ids);
  for (const name of order) if (removed.has(name[1])) await state.delete(name);
  await state.put(
    order.filter((item) => !removed.has(item[1])),
    TEXTURES
  );
}

async function loadTile(id, key) {
  const db = await getDB();
  return (await db.get(TILES, id + ':' + key))?.blob ?? null;
}

async function getTemplateTileKeys(id, prefix) {
  const db = await getDB();
  const keys = await db.getAllKeys(TILES, tileRange(id, prefix));
  return keys.map((key) => key.slice(id.length + 1));
}

export function useIndexedDB() {
  return {
    reviewHistory,
    reviewSample,
    saveReviewSample,
    loadTemplates,
    syncBaseline,
    addTemplates,
    updateTemplates,
    deleteTemplates,
    clearLibrary,
    loadTile,
    loadTexture,
    storeTexture,
    getTemplateTileKeys,
  };
}
