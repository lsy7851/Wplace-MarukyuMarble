// SPDX-License-Identifier: MPL-2.0

import { useIndexedDB } from '@/composables/storage/useIndexedDB.js';
import { useTileCache } from '@/composables/storage/useTileCache.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { usePixelProgress } from '@/composables/rendering/usePixelProgress.js';

// Keep compressed responses, including tiles received before a template was
// added. Editing the library can then update progress without another fetch.
const MAX_RECENT = 32;

export function useBoardObservations() {
  const db = useIndexedDB();
  const cache = useTileCache();
  const store = useTemplateStore();
  const { measureTile } = usePixelProgress();
  const recent = new Map();
  const queue = new Set();
  let index = new Map();
  let running = false;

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
      const current = () =>
        !cache.paused.value && index.get(name) === tile && recent.get(name) === board;
      if (!tile || !board?.blob || !current()) continue;
      try {
        const { progress } = await cache.processTile(
          board.blob,
          [tile.x, tile.y],
          async (blob) => ({
            blob,
            progress: await measureTile(db, blob, tile, current),
          })
        );
        if (current()) store.setTileProgress(name, progress);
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

  function observe(input, coords) {
    const name = coords.join(',');
    const board = {};
    recent.delete(name);
    recent.set(name, board);
    if (recent.size > MAX_RECENT) recent.delete(recent.keys().next().value);
    const reading = input instanceof Blob ? Promise.resolve(input) : input.blob();
    reading
      .then((blob) => {
        if (recent.get(name) !== board || cache.paused.value) return;
        board.blob = blob;
        schedule(name);
      })
      .catch(() => {
        if (recent.get(name) === board) recent.delete(name);
      });
  }

  function setTiles(tiles) {
    index = tiles;
    queue.clear();
    for (const [name, board] of recent) {
      if (board.blob) schedule(name);
    }
  }

  function clear() {
    recent.clear();
    setTiles(new Map());
  }

  return { observe, setTiles, clear };
}
