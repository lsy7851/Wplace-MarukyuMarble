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

import { createSharedComposable } from '@vueuse/core';
import { useTileCache } from '@/composables/storage/useTileCache.js';
import { isBoardSource } from '@/utils/boardTiles.js';

// Refresh only Wplace's pixel raster. Replacing the style also resets unrelated map layers.
export function refreshBoard(map) {
  if (!map?.refreshTiles) return false;
  try {
    const sources = map.getStyle()?.sources || {};
    let refreshed = false;
    for (const [id, source] of Object.entries(sources)) {
      if (!isBoardSource(id, source)) continue;
      map.refreshTiles(id);
      refreshed = true;
    }
    return refreshed;
  } catch {
    // The style may be changing. The next tile request still sees the new filters.
    return false;
  }
}

export const useTileRefresh = createSharedComposable(() => {
  const cache = useTileCache();
  let updateOverlay;

  function onRefresh(handler) {
    updateOverlay = handler;
    return () => {
      if (updateOverlay === handler) updateOverlay = undefined;
    };
  }

  function refreshTiles({ overlayOnly = false, change } = {}) {
    // Try a targeted edit before invalidating every board and pending read.
    if (change && !cache.paused.value && updateOverlay?.(true, change)) return true;
    cache.invalidateForSettingsChange();
    if (cache.paused.value) return false;
    // A library or rendering edit can be satisfied from local chunks and observed boards.
    // Explicit refreshes (including resuming) must still ask Wplace for updates.
    if (updateOverlay?.(overlayOnly) && overlayOnly) return true;
    return refreshBoard(window.mmmap);
  }

  return { refreshTiles, onRefresh };
});
