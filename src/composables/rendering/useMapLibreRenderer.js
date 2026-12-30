// SPDX-License-Identifier: MPL-2.0

import { onScopeDispose, watch } from 'vue';
import { useBoardFeed } from '@/stores/boardFeed.js';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useToolStore } from '@/stores/toolStore.js';
import { useIndexedDB } from '@/composables/storage/useIndexedDB.js';
import { useTileCache } from '@/composables/storage/useTileCache.js';
import { refreshBoard, useTileRefresh } from '@/composables/rendering/useTileRefresh.js';
import { useBoardObservations } from '@/composables/rendering/useBoardObservations.js';
import { createCrosshairExtensions } from '@/composables/rendering/crosshairExtensions.js';
import { createTileRoutes } from '@/composables/rendering/tileRoutes.js';
import { createShaderLayers } from '@/composables/rendering/shaderLayers.js';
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
  const status = useStatusStore();
  const store = useTemplateStore();
  const tools = useToolStore();
  const cache = useTileCache();
  const db = useIndexedDB();
  const feed = useBoardFeed();
  const boards = useBoardObservations(
    (tile, patches, id, edges) => {
      layers?.paint(tile, patches, id);
      extensions.setEdges([tile.x, tile.y], edges);
    },
    (name, blob) => {
      feed.remember(name, blob);
      extensions.observed(name);
    }
  );
  const extensions = createCrosshairExtensions(db, settings, boards, cache.paused);
  const { onRefresh } = useTileRefresh();
  let map, layers, renderer, routes, anchor, frame;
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
      crosshairShape: settings.crosshairShape,
      crosshairBorder: settings.crosshairBorder,
      crosshairOverArt: settings.crosshairOverArt,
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
    extensions.disconnect();
    routes.clear();
    boards.clear();
    cache.invalidateForSettingsChange();
    refreshBoard(map);
    if (settings.templateRenderMode === 'independent') {
      status.handleDisplayError(
        'Independent canvases are unavailable. Try another renderer, Automatic or Composite only.'
      );
    }
    if (settings.debugLoggingEnabled) console.warn('[Marukyu Marble] Canvas unavailable', error);
  }

  function selectRenderer() {
    if (layers && renderer === settings.templateRenderer) return;
    // Keep the original boards and tile assignments. Release the old surfaces
    // and their worker samples before replaying any diagnostics in a new format.
    layers?.clear();
    boards.setViewport([]);
    renderer = settings.templateRenderer;
    layers =
      renderer === 'webgl'
        ? createShaderLayers(map, db, fallback, boards.replay, () => settings.smartCacheEnabled)
        : createCanvasLayers(map, db, fallback, boards.replay);
  }

  // A change in map capabilities requires refreshing the host raster.
  // Pans and rendering preferences use per-coordinate assignments instead.
  function sync(explicit = false) {
    if (!layers || failed || cache.paused.value) return false;
    try {
      selectRenderer();
      anchor ??= pixelLayer(map);
      const visible = anchor ? visibleTiles(map, anchor, tiles) : null;
      const next = visible !== null;
      const refresh = active !== next && (active || renderedIntoBoard);
      if (active !== next) {
        active = next;
        routes.clear();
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
      const independent = active ? routes.update(visible, anchor.source, settings) : [];
      boards.setViewport(independent);
      layers.update(independent, anchor?.before);
      extensions.update(tiles, active ? anchor : undefined);
      boards.trim();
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

  // A valid layer can still be missing from the last presented frame.
  // Recheck the stack and present it once, without reloading board tiles.
  watch(
    () => tools.reviewing,
    (reviewing) => {
      if (reviewing || !active || cache.paused.value || !store.renderTemplates.length) return;
      styleChanged();
      map.triggerRepaint?.();
    },
    { flush: 'post' }
  );

  function checkReplacement(event = {}) {
    if (event.sourceId && event.sourceId !== anchor?.source) return;
    if (replacingBoard || routes.loaded(event)) schedule();
  }

  function installIndex(index) {
    tiles = index;
    routes.setIndex(tiles);
    if (active) boards.setTiles(tiles);
    sync();
  }

  function zoomSignature() {
    const z = map?.getZoom?.() ?? Infinity;
    return store.renderTemplates
      .map((t) => (t.options?.minZoom && z < t.options.minZoom ? '0' : '1'))
      .join('');
  }
  let activeZoom = '';
  function reload(explicit) {
    if (!layers || cache.paused.value) return false;
    // An explicit renderer change can recover a map that rejected the last one.
    if (failed && renderer === settings.templateRenderer) return false;
    failed = false;
    const version = ++revision;
    frozen = false;
    tiles = new Map();
    extensions.clear();
    boards.setTiles(tiles);
    anchor = undefined;
    const handled = sync(explicit);
    if (!failed && store.renderTemplates.length) {
      activeZoom = zoomSignature();
      indexTemplateTiles(db, store.renderTemplates, effectSettings(), map.getZoom())
        .then((index) => {
          if (version !== revision || cache.paused.value) return;
          installIndex(index);
        })
        .catch((error) => {
          if (version === revision) fallback(error);
        });
    } else if (!failed) installIndex(tiles);
    return handled;
  }

  const events = {
    move: schedule,
    moveend: schedule,
    zoomend() {
      if (
        !store.renderTemplates.some((t) => t.options?.minZoom) ||
        zoomSignature() === activeZoom ||
        cache.paused.value
      )
        return;
      cache.invalidateForSettingsChange();
      reload(false);
    },
    resize: schedule,
    styledata: styleChanged,
    sourcedata: checkReplacement,
    idle: checkReplacement,
    'style.load': styleChanged,
    webglcontextrestored() {
      layers?.restore?.();
      extensions.restore();
      styleChanged();
    },
    remove: disconnect,
  };

  function disconnect() {
    revision++;
    cancelAnimationFrame(frame);
    frame = undefined;
    extensions.disconnect();
    if (layers) {
      for (const [name, handler] of Object.entries(events)) map.off(name, handler);
      layers.clear();
      layers = undefined;
      routes = undefined;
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
    selectRenderer();
    extensions.attach(map);
    routes = createTileRoutes(map, boards.discard);
    for (const [name, handler] of Object.entries(events)) map.on(name, handler);
    return reload(explicit);
  }

  const unsubscribe = onRefresh((overlayOnly, change) => {
    if (!ready) return false;
    if (!layers && change !== 'progress') extensions.clear();
    if (change) {
      if (!active || map !== window.mmmap || frozen || failed || replacingBoard) return false;
      // Exclusions are computed from existing per-color totals. Visibility
      // and enhancement edits are already applied by the template store.
      if (change === 'progress') return true;
      if (!tiles.size || routes.hasComposite() || renderer !== settings.templateRenderer)
        return false;
      const handled = layers.refreshEffects(tiles, effectSettings(), change);
      if (handled) extensions.update(tiles, anchor);
      return handled;
    }
    if (map !== window.mmmap) return connectMap(true);
    // "Update Stats" needs fresh server pixels, not another canvas upload.
    if (active && !frozen && !overlayOnly) return true;
    return reload(true);
  });

  watch([() => settings.templateRenderMode, () => settings.canvasTileLimit], () => {
    if (!ready || cache.paused.value) return;
    if (!layers || failed) {
      cache.invalidateForSettingsChange();
      refreshBoard(map);
      return;
    }
    // Coalesce a mode edit with crosshair edits applied in the same dialog.
    schedule();
  });

  watch(
    () => settings.templateRenderer,
    () => {
      // Resume runs reload() with the saved preference. A renderer-only edit
      // on a map without independent layers needs no board refresh.
      if (!layers || cache.paused.value) return;
      if (failed) reload(false);
      else schedule();
    }
  );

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
    const name = coords.join(',');
    // A response may arrive before the animation frame scheduled by a move.
    if (frame && tiles.has(name)) {
      cancelAnimationFrame(frame);
      frame = undefined;
      sync();
    }
    if (!active) {
      if (ready && settings.templateRenderMode === 'independent') {
        boards.observe(input, coords);
        return true;
      }
      if (input instanceof Blob) feed.remember(name, input);
      if (input instanceof Blob && store.renderTemplates.length) renderedIntoBoard = true;
      return false;
    }
    if (routes.shouldComposite(name, tiles.get(name), settings.templateRenderMode)) {
      // The user may extend an arm after adjacent tiles have already loaded.
      // Keep their compressed originals in the same bounded history as other
      // boards. No extra fetch or duplicate decode is needed when switching.
      if (input instanceof Blob) boards.rememberComposite(input, coords);
      return false;
    }
    boards.observe(input, coords, routes.isReplacing(name));
    return true;
  }

  return { start, connectMap, observe, extensions };
}
