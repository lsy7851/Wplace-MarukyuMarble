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

const TILES = 'template-tiles';
const TEMPLATES = 'templates';
const STATE = 'library-state';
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

async function addTemplates(entries) {
  return write([TEMPLATES, TILES], async (tx) => {
    const records = tx.objectStore(TEMPLATES);
    const tiles = tx.objectStore(TILES);
    const last = await records.index('by-order').openKeyCursor(null, 'prev');
    let next = (last?.key ?? -1) + 1;
    const saved = [];
    for (const { metadata, chunks, replaceId } of entries) {
      if (!chunks.size) throw new Error('Template has no tiles');
      const previous = replaceId ? await records.get(replaceId) : null;
      if (replaceId) {
        if (
          previous?.displayName !== metadata.displayName ||
          previous.pixelCount !== metadata.pixelCount
        ) {
          throw new Error('The template changed in another tab. Reload before replacing it.');
        }
        await records.delete(replaceId);
        await tiles.delete(tileRange(replaceId));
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
  await write([TEMPLATES, TILES], async (tx) => {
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
    await tx.objectStore(STATE).put(true, 'migrated');
  });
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
    loadTemplates,
    addTemplates,
    updateTemplates,
    deleteTemplates,
    clearLibrary,
    loadTile,
    getTemplateTileKeys,
  };
}
