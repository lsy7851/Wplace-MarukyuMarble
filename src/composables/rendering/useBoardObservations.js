// SPDX-License-Identifier: MPL-2.0

import { watch } from 'vue';
import { useIndexedDB } from '@/composables/storage/useIndexedDB.js';
import { useTileCache } from '@/composables/storage/useTileCache.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { createProgressQueue } from '@/composables/rendering/progressQueue.js';
import { createProgressRunner } from '@/composables/rendering/progressRunner.js';
import { readChunk } from '@/composables/rendering/templateSource.js';
import { tileToLatLng } from '@/utils/coordinates.js';
import { intersectsBounds, mapBounds } from '@/utils/mapBounds.js';

// Keep compressed responses, including tiles received before a template was
// added. Editing the library can then update progress without another fetch.
const MAX_RECENT = 32;

export function useBoardObservations(paint, onBoard) {
  const db = useIndexedDB();
  const cache = useTileCache();
  const store = useTemplateStore();
  const queue = createProgressQueue(createProgressRunner, processBoard);
  const recent = new Map();
  let index = new Map();
  let canvases = [];

  function setViewport(tiles) {
    canvases = tiles;
    queue.setViewport(cache.stats.value.enabled ? tiles : []);
  }

  watch(
    () => cache.stats.value.enabled,
    () => setViewport(canvases),
    { flush: 'sync' }
  );

  // The recent-board budget must not evict a live surface or a visible board
  // awaiting its template index. Eviction would invalidate its worker reply.
  function trim() {
    if (recent.size <= MAX_RECENT) return;
    const bounds = mapBounds(window.mmmap);
    for (const [name, board] of recent) {
      if (index.get(name)?.visible) continue;
      if (bounds) {
        const [x, y] = board.coords;
        board.nw ??= tileToLatLng(x, y, 0, 0);
        board.se ??= tileToLatLng(x + 1, y + 1, 0, 0);
        if (intersectsBounds(bounds, board.nw, board.se)) continue;
      }
      recent.delete(name);
      if (recent.size <= MAX_RECENT) break;
    }
  }

  // Keep IndexedDB and reactive state on the page. A job contains only the
  // compressed board and the original, uncomposited chunks at this coordinate.
  async function measure(blob, tile, current, effects, runner) {
    if (!current()) return;
    const chunks = await Promise.all(
      tile.chunks.map(async (chunk) => ({
        ...chunk,
        blob: await readChunk(db, tile, chunk),
      }))
    );
    if (!current() || chunks.some((chunk) => !chunk.blob)) return;
    const prepared = tile.progressSample;
    if (prepared && cache.stats.value.enabled) {
      const image = await prepared;
      if (!current()) return;
      if (tile.progressSample === prepared) {
        // Send this once. The worker owns subsequent cache hits and the
        // original PNG remains available for eviction and worker failure.
        tile.progressSample = undefined;
        if (image) chunks[0].sample = image;
      }
    }
    return runner.measure(
      blob,
      chunks,
      current,
      cache.stats.value.enabled,
      effects,
      tile.paintedId
    );
  }

  async function processBoard(name, runner, active) {
    const tile = index.get(name);
    const board = recent.get(name);
    if (!tile || !board?.blob) return;
    // Keep counting loaded tiles, but do not decode full-resolution
    // templates or transfer invisible pixels. A new surface queues replay.
    const effects = tile.visible ? tile.effects : undefined;
    const current = () =>
      active() &&
      !cache.paused.value &&
      index.get(name) === tile &&
      recent.get(name) === board &&
      (!tile.visible || effects === tile.effects);
    if (!current()) return;
    const { progress, patches, edges, id } = await cache.processTile(
      board.blob,
      [tile.x, tile.y],
      async (blob) => ({
        blob,
        ...(await measure(blob, tile, current, effects, runner)),
      })
    );
    if (!current()) return;
    if (patches) paint(tile, patches, id, edges);
    store.setTileProgress(name, progress);
  }

  function schedule(name) {
    if (!index.has(name)) return;
    // A pause may occur while a previous board is still being counted.
    cache.rememberForPause(name, recent.get(name).blob);
    queue.add(name);
  }

  function observe(input, coords, restoring = false) {
    const name = coords.join(',');
    const board = { coords };
    recent.delete(name);
    recent.set(name, board);
    trim();
    const reading = input instanceof Blob ? Promise.resolve(input) : input.blob();
    reading
      .then((blob) => {
        if (recent.get(name) !== board || cache.paused.value) return;
        board.blob = blob;
        onBoard?.(name, blob);
        // Attaching the replacement canvas will replay this board with its
        // patches. Avoid a duplicate count while MapLibre decodes the PNG.
        const tile = index.get(name);
        if (restoring && tile?.effects && !tile.visible) return;
        schedule(name);
      })
      .catch(() => {
        if (recent.get(name) === board) recent.delete(name);
      });
  }

  function pause() {
    queue.pause();
  }

  function setTiles(tiles) {
    // A new library must not reuse any sampled pixels from the previous one.
    pause();
    setViewport([]);
    index = tiles;
    for (const [name, board] of recent) {
      if (board.blob && !board.passive) schedule(name);
    }
  }

  function clear() {
    recent.clear();
    setTiles(new Map());
  }

  function discard(name) {
    // Composition owns both the image and the progress for this coordinate.
    queue.discard(name);
    recent.delete(name);
    cache.forget(name);
  }

  // Re-entering the viewport creates a new canvas, even if the board PNG
  // still matches a previous cache hit. Rebuild from the local copy.
  function replay(tile) {
    if (!tile.effects || index.get(tile.name) !== tile) return;
    cache.forget(tile.name);
    if (recent.get(tile.name)?.blob && !recent.get(tile.name).passive) schedule(tile.name);
  }

  function rememberComposite(blob, coords) {
    const name = coords.join(',');
    recent.delete(name);
    recent.set(name, { coords, blob, passive: true });
    trim();
    onBoard?.(name, blob);
  }

  return {
    observe,
    setTiles,
    setViewport,
    pause,
    clear,
    discard,
    replay,
    trim,
    rememberComposite,
    getBlob: (name) => recent.get(name)?.blob,
  };
}
