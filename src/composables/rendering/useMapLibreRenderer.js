// SPDX-License-Identifier: MPL-2.0

import { onScopeDispose, watch } from 'vue';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useIndexedDB } from '@/composables/storage/useIndexedDB.js';
import { useTileCache } from '@/composables/storage/useTileCache.js';
import { refreshBoard, useTileRefresh } from '@/composables/rendering/useTileRefresh.js';
import { useBoardObservations } from '@/composables/rendering/useBoardObservations.js';
import {
  createCanvasLayers,
  indexTemplateTiles,
  pixelLayer,
  visibleTiles,
} from '@/composables/rendering/templateCanvas.js';

const MAP_METHODS = [
  'on',
  'off',
  'getStyle',
  'getZoom',
  'getBounds',
  'refreshTiles',
  'getSource',
  'addSource',
  'removeSource',
  'getLayer',
  'addLayer',
  'removeLayer',
];

export function useMapLibreRenderer() {
  const settings = useSettingsStore();
  const store = useTemplateStore();
  const cache = useTileCache();
  const db = useIndexedDB();
  const boards = useBoardObservations((tile, patches) => layers?.paint(tile, patches));
  const { onRefresh } = useTileRefresh();
  let map, layers, anchor, frame;
  let ready = false;
  let active = false;
  let renderedIntoBoard = false;
  let replacingBoard = false;
  let failed = false;
  let frozen = false;
  let revision = 0;
  let tiles = new Map();

  function effectSettings() {
    return {
      errorMapEnabled: settings.errorMapEnabled,
      showWrongPixels: settings.showWrongPixels,
      showCorrectPixels: settings.showCorrectPixels,
      showUnpaintedAsWrong: settings.showUnpaintedAsWrong,
      enhanceWrongColors: settings.enhanceWrongColors,
      crosshairEnhancedSize: settings.crosshairEnhancedSize,
      crosshairRadius: settings.crosshairRadius,
      crosshairBorder: settings.crosshairBorder,
      crosshairColor: {
        rgb: [...settings.crosshairColor.rgb],
        alpha: settings.crosshairColor.alpha,
      },
    };
  }

  function fallback(error) {
    // Do not retry on every styledata event if this map rejects canvas sources.
    failed = true;
    active = false;
    revision++;
    layers.clear();
    boards.clear();
    cache.invalidateForSettingsChange();
    refreshBoard(map);
    if (settings.debugLoggingEnabled) console.warn('[Marukyu Marble] Canvas unavailable', error);
  }

  // Automatic transitions (style changes, zooming out of a large template)
  // need to flush the host raster too. Explicit edits already do this via
  // useTileRefresh unless both versions can use an unmodified board.
  function sync(explicit = false) {
    if (!layers || failed || cache.paused.value) return false;
    try {
      anchor ??= pixelLayer(map);
      const visible = anchor ? visibleTiles(map, anchor, tiles) : null;
      const next = visible !== null;
      const refresh = active !== next && (active || renderedIntoBoard);
      if (active !== next) {
        active = next;
        replacingBoard = active && refresh && typeof map.isSourceLoaded === 'function';
        cache.invalidateForSettingsChange();
        if (active) {
          renderedIntoBoard = false;
          boards.setTiles(tiles);
        } else {
          boards.clear();
        }
      }
      if (refresh && !explicit) refreshBoard(map);
      // MapLibre keeps drawing expired raster textures until the replacement
      // tiles arrive. Do not overlay a second set of dots on those textures.
      if (replacingBoard) {
        if (explicit && refresh) {
          schedule();
          return false;
        }
        if (!map.isSourceLoaded(anchor.source)) return active && !refresh;
        replacingBoard = false;
      }
      layers.update(visible ?? [], anchor?.before);
      return active && !refresh;
    } catch (error) {
      fallback(error);
      return false;
    }
  }

  function schedule() {
    if (frame || failed || cache.paused.value) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      sync();
    });
  }

  function styleChanged() {
    anchor = undefined;
    schedule();
  }

  function checkReplacement() {
    if (replacingBoard) schedule();
  }

  function reload(explicit) {
    if (!layers || failed || cache.paused.value) return false;
    const version = ++revision;
    frozen = false;
    tiles = new Map();
    boards.setTiles(tiles);
    anchor = undefined;
    const handled = sync(explicit);
    if (!failed && store.enabledTemplates.length) {
      indexTemplateTiles(db, store.enabledTemplates, effectSettings())
        .then((index) => {
          if (version !== revision || cache.paused.value) return;
          tiles = index;
          if (active) boards.setTiles(tiles);
          sync();
        })
        .catch((error) => {
          if (version === revision) fallback(error);
        });
    }
    return handled;
  }

  const events = {
    move: schedule,
    moveend: schedule,
    resize: schedule,
    styledata: styleChanged,
    sourcedata: checkReplacement,
    idle: checkReplacement,
    'style.load': styleChanged,
    webglcontextrestored: styleChanged,
    remove: disconnect,
  };

  function disconnect() {
    revision++;
    cancelAnimationFrame(frame);
    frame = undefined;
    if (layers) {
      for (const [name, handler] of Object.entries(events)) map.off(name, handler);
      layers.clear();
      layers = undefined;
      boards.clear();
      cache.invalidateForSettingsChange();
    }
    active = false;
    replacingBoard = false;
    failed = false;
    tiles = new Map();
  }

  function connectMap(explicit = false) {
    if (!ready || window.mmmap === map) return;
    disconnect();
    map = window.mmmap;
    if (!MAP_METHODS.every((method) => typeof map?.[method] === 'function')) return;
    layers = createCanvasLayers(map, db, fallback, boards.replay);
    for (const [name, handler] of Object.entries(events)) map.on(name, handler);
    return reload(explicit);
  }

  const unsubscribe = onRefresh((overlayOnly) => {
    if (!ready) return false;
    if (map !== window.mmmap) return connectMap(true);
    // "Update Stats" needs fresh server pixels, not another canvas upload.
    if (active && !frozen && !overlayOnly) return true;
    return reload(true);
  });

  watch(
    cache.paused,
    (paused) => {
      if (paused) {
        revision++;
        frozen = true;
        boards.pause();
        layers?.freeze();
      }
    },
    { flush: 'sync' }
  );

  onScopeDispose(() => {
    ready = false;
    unsubscribe();
    disconnect();
  });

  function start() {
    ready = true;
    connectMap();
  }

  function observe(input, coords) {
    connectMap();
    if (cache.paused.value) return false;
    if (!active) {
      if (input instanceof Blob && store.enabledTemplates.length) renderedIntoBoard = true;
      return false;
    }
    boards.observe(input, coords);
    return true;
  }

  return { start, connectMap, observe };
}
