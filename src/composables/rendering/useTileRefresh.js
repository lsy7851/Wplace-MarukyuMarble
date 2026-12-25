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

import { useTileCache } from '@/composables/storage/useTileCache.js';

// Refresh only Wplace's pixel raster. Replacing the style also resets unrelated map layers.
export function useTileRefresh() {
  const cache = useTileCache();

  function refreshTiles() {
    cache.invalidateForSettingsChange();
    const map = window.mmmap;
    if (cache.paused.value || !map?.refreshTiles) return false;
    try {
      const sources = map.getStyle()?.sources || {};
      let refreshed = false;
      for (const [id, source] of Object.entries(sources)) {
        if (source.type !== 'raster') continue;
        if (
          id !== 'pixel-art-layer' &&
          !source.tiles?.some((url) => url.includes('/tiles/{x}/{y}'))
        )
          continue;
        map.refreshTiles(id);
        refreshed = true;
      }
      return refreshed;
    } catch {
      // The style may be changing. The next tile request still sees the new filters.
      return false;
    }
  }

  return { refreshTiles };
}
