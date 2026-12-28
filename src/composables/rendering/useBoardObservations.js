// SPDX-License-Identifier: MPL-2.0

import { watch } from 'vue';
import { useIndexedDB } from '@/composables/storage/useIndexedDB.js';
import { useTileCache } from '@/composables/storage/useTileCache.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { createProgressRunner } from '@/composables/rendering/progressRunner.js';
import { readChunk } from '@/composables/rendering/templateSource.js';
import { tileToLatLng } from '@/utils/coordinates.js';
import { intersectsBounds, mapBounds } from '@/utils/mapBounds.js';

// Keep compressed responses, including tiles received before a template was
// added. Editing the library can then update progress without another fetch.
const MAX_RECENT = 32;

export function useBoardObservations(paint) {
  const db = useIndexedDB();
  const cache = useTileCache();
  const store = useTemplateStore();
  const runner = createProgressRunner();
  const recent = new Map();
  const queue = new Set();
  let index = new Map();
  let running = false;
  let canvases = [];

  function setViewport(tiles) {
    canvases = tiles;
    runner.setViewport(cache.stats.value.enabled ? tiles : []);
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
  async function measure(blob, tile, current, effects) {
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

  // Process one board at a time, coalescing repeated refreshes by coordinate.
  // Never let a late decode publish observations for an old board or library.
  async function drain() {
    if (running) return;
    running = true;
    while (queue.size) {
      const name = queue.values().next().value;
      queue.delete(name);
      const tile = index.get(name);
      const board = recent.get(name);
      if (!tile || !board?.blob) continue;
      // Keep counting loaded tiles, but do not decode full-resolution
      // templates or transfer invisible pixels. A new surface queues replay.
      const effects = tile.visible ? tile.effects : undefined;
      const current = () =>
        !cache.paused.value &&
        index.get(name) === tile &&
        recent.get(name) === board &&
        (!tile.visible || effects === tile.effects);
      if (!current()) continue;
      try {
        const { progress, patches, id } = await cache.processTile(
          board.blob,
          [tile.x, tile.y],
          async (blob) => ({
            blob,
            ...(await measure(blob, tile, current, effects)),
          })
        );
        if (!current()) continue;
        if (patches) paint(tile, patches, id);
        store.setTileProgress(name, progress);
      } catch {
        // A failed observation must not block the board or the next update.
      }
    }
    running = false;
  }

  function schedule(name) {
    if (!index.has(name)) return;
    // A pause may occur while a previous board is still being counted.
    cache.rememberForPause(name, recent.get(name).blob);
    queue.add(name);
    if (!running && queue.size === 1) setTimeout(drain, 0);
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
    queue.clear();
    runner.stop();
  }

  function setTiles(tiles) {
    // A new library must not reuse any sampled pixels from the previous one.
    pause();
    setViewport([]);
    index = tiles;
    for (const [name, board] of recent) {
      if (board.blob) schedule(name);
    }
  }

  function clear() {
    recent.clear();
    setTiles(new Map());
  }

  function discard(name) {
    // Composition owns both the image and the progress for this coordinate.
    queue.delete(name);
    recent.delete(name);
    cache.forget(name);
  }

  // Re-entering the viewport creates a new canvas, even if the board PNG
  // still matches a previous cache hit. Rebuild from the local copy.
  function replay(tile) {
    if (!tile.effects || index.get(tile.name) !== tile) return;
    cache.forget(tile.name);
    if (recent.get(tile.name)?.blob) schedule(tile.name);
  }

  return { observe, setTiles, setViewport, pause, clear, discard, replay, trim };
}
