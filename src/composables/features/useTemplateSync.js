// SPDX-License-Identifier: MPL-2.0
import { chromeStorageCompat } from '@/utils/storageCompat.js';
import { browserSync, chooseSyncFile } from '@/composables/storage/syncProviders.js';
import { Template } from '@/models/Template.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { libraryRevision, useIndexedDB } from '@/composables/storage/useIndexedDB.js';
import {
  comparablePixels,
  decodeArchive,
  encodeArchive,
  FORMAT_VERSION,
} from '@/utils/templateArchive.js';
import { fingerprint, mergeTemplates, templateFingerprint } from '@/utils/templateSync.js';

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const invalid = () =>
  new Error('Choose a complete Marukyu Marble sync file, not a regular export.');

async function readShared(text) {
  if (!text) return { libraryId: crypto.randomUUID(), rows: [] };
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw invalid();
  }
  const info = data?.sync;
  if (
    info?.version !== 1 ||
    !UUID.test(info.libraryId) ||
    data.formatVersion !== FORMAT_VERSION ||
    !data.templates ||
    Array.isArray(data.templates) ||
    typeof data.templates !== 'object' ||
    data.templateCount !== Object.keys(data.templates).length ||
    info.hash !== (await fingerprint(JSON.stringify(data.templates)))
  )
    throw invalid();
  const items = Object.entries(data.templates);
  const decoded = items.length ? await decodeArchive(data) : [];
  const ids = new Set();
  const rows = [];
  for (const [i, [key, record]] of items.entries()) {
    const { syncId } = record;
    if (
      !UUID.test(syncId) ||
      ids.has(syncId) ||
      !Array.isArray(record.disabledColors) ||
      !Array.isArray(record.enhancedColors) ||
      typeof record.enabled !== 'boolean'
    )
      throw invalid();
    ids.add(syncId);
    rows.push({ key, syncId, record, entry: decoded[i] });
  }
  return { libraryId: info.libraryId, rows };
}

async function encodeShared(archive, libraryId, output) {
  const templates = {};
  let totalPixels = 0;
  for (const [index, { key, record, syncId }] of output.entries()) {
    const author = key.split(/\s+/)[1] || '!';
    // A preview can always be regenerated from the validated tiles on import.
    const { thumbnail, ...metadata } = record;
    templates[`${index} ${author}`] = { ...metadata, syncId };
    totalPixels += record.pixelCount;
  }
  const hash = await fingerprint(JSON.stringify(templates));
  return JSON.stringify({
    ...archive,
    templates,
    templateCount: output.length,
    totalPixels,
    sync: { version: 1, libraryId, hash },
  });
}

// Previously the three-way baseline compared exact PNG strings. Cache the
// mapping from unchanged wire bytes to pixel identity in the local baseline.
// The shared file's integrity check above still covers the exact payload.
async function compareImages(rows, baseline = []) {
  const known = new Map(
    baseline.filter((row) => row.wireHash).map((row) => [row.wireHash, row.hash])
  );
  for (const row of rows) {
    const { record } = row;
    row.wireHash = await templateFingerprint(record);
    if (!known.has(row.wireHash)) {
      const tiles = {};
      for (const [key, value] of Object.entries(record.tiles)) {
        const pixels = await comparablePixels(key, value);
        tiles[key] = pixels
          ? `rgba:${pixels.width}x${pixels.height}:${await fingerprint(pixels.data)}`
          : value;
      }
      known.set(row.wireHash, await templateFingerprint({ ...record, tiles }));
    }
    row.hash = known.get(row.wireHash);
  }
  // Translate old comparisons only if we still have the exact old copy.
  // If both devices changed it, keep the conflict instead of guessing.
  return baseline.map((row) =>
    row.wireHash ? row : { ...row, hash: known.get(row.hash) ?? row.hash }
  );
}

export function useTemplateSync() {
  const db = useIndexedDB();
  const store = useTemplateStore();

  async function review(provider) {
    const text = await provider.read();
    const { libraryId, rows } = await readShared(text);
    const previous = await db.syncBaseline(libraryId);
    const templates = await db.loadTemplates();
    const revision = libraryRevision(templates);
    // The first review after an upgrade still needs the original PNG hash.
    const preservePng = previous?.rows.some((row) => !row.wireHash);
    const archive = await encodeArchive(templates.map(Template.fromJSON), db, { preservePng });
    const local = [];
    for (const [i, [key, record]] of Object.entries(archive.templates).entries()) {
      const { id: localId, sortID } = templates[i];
      local.push({ key, record, localId, sortID });
    }

    const base = await compareImages([...local, ...rows], previous?.rows);
    function plan(restoreDeletes) {
      return mergeTemplates(local, rows, base, restoreDeletes);
    }

    async function apply(result) {
      const publish = result.publish || !text;
      if (publish) await provider.requestWrite?.();
      if (
        libraryRevision(await db.loadTemplates()) !== revision ||
        (await db.syncBaseline(libraryId))?.id !== previous?.id
      ) {
        throw new Error('Your templates changed. Review them again before syncing.');
      }
      const entries = result.add.map(({ row: { entry }, sortID }) => {
        const metadata = entry.template.toJSON();
        if (sortID !== undefined) metadata.sortID = sortID;
        return { metadata, chunks: entry.tiles };
      });
      if (publish) {
        const next = await encodeShared(archive, libraryId, result.output);
        await provider.write(text, next);
      } else if ((await provider.read()) !== text) {
        throw new Error('The shared library changed. Review it again before syncing.');
      }
      const baseline = {
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        rows: result.output.map(({ localId, syncId, hash, wireHash }) => ({
          localId,
          syncId,
          hash,
          wireHash,
        })),
      };
      // The baseline and all local work are one IndexedDB transaction.
      // A failed write never marks this device as up to date.
      await store.applySync(entries, {
        libraryId,
        revision,
        previous: previous?.id,
        remove: result.remove,
        baseline,
      });
    }
    return { plan, apply, previous: previous?.at, local: local.length, shared: rows.length };
  }

  function selectProvider(mode) {
    return mode === 'browser'
      ? browserSync(chromeStorageCompat.sync)
      : chooseSyncFile(mode === 'create');
  }

  return { selectProvider, review };
}
