/**
 * Performance Settings Sub-module
 *
 * Manages template rendering, tile refresh, smart cache and smart detection.
 */

import { ref } from 'vue';
import { STORAGE_KEYS, DEFAULTS } from '@/stores/settings/storageKeys.js';
import {
  isCanvasTileLimit,
  TEMPLATE_RENDER_MODES,
  TEMPLATE_RENDERERS,
} from '@/utils/renderingOptions.js';

export function createPerformanceSettings(saveSetting) {
  const tileRefreshPaused = ref(DEFAULTS.tileRefreshPaused);
  const smartCacheEnabled = ref(DEFAULTS.smartCacheEnabled);
  const smartDetectionEnabled = ref(DEFAULTS.smartDetectionEnabled);
  const templateRenderMode = ref(DEFAULTS.templateRenderMode);
  const templateRenderer = ref(DEFAULTS.templateRenderer);
  const canvasTileLimit = ref(DEFAULTS.canvasTileLimit);

  function loadFromStorage(result) {
    if (result[STORAGE_KEYS.TILE_REFRESH_PAUSED] !== undefined) {
      tileRefreshPaused.value = result[STORAGE_KEYS.TILE_REFRESH_PAUSED];
    }
    if (result[STORAGE_KEYS.SMART_CACHE_ENABLED] !== undefined) {
      smartCacheEnabled.value = result[STORAGE_KEYS.SMART_CACHE_ENABLED];
    }
    if (result[STORAGE_KEYS.SMART_DETECTION_ENABLED] !== undefined) {
      smartDetectionEnabled.value = result[STORAGE_KEYS.SMART_DETECTION_ENABLED];
    }
    const mode = result[STORAGE_KEYS.TEMPLATE_RENDER_MODE];
    const renderer = result[STORAGE_KEYS.TEMPLATE_RENDERER];
    const limit = result[STORAGE_KEYS.CANVAS_TILE_LIMIT];
    if (TEMPLATE_RENDER_MODES.includes(mode)) templateRenderMode.value = mode;
    if (TEMPLATE_RENDERERS.includes(renderer)) templateRenderer.value = renderer;
    if (isCanvasTileLimit(limit)) canvasTileLimit.value = limit;
  }

  function getStorageData(settings = getCurrentSettings()) {
    const {
      templateRenderMode: mode,
      templateRenderer: renderer,
      canvasTileLimit: limit,
    } = settings;
    if (mode !== undefined && !TEMPLATE_RENDER_MODES.includes(mode)) {
      throw new RangeError('Invalid template rendering mode');
    }
    if (renderer !== undefined && !TEMPLATE_RENDERERS.includes(renderer)) {
      throw new RangeError('Invalid template renderer');
    }
    if (limit !== undefined && !isCanvasTileLimit(limit)) {
      throw new RangeError('Invalid canvas tile limit');
    }
    return {
      [STORAGE_KEYS.TILE_REFRESH_PAUSED]: settings.tileRefreshPaused,
      [STORAGE_KEYS.SMART_CACHE_ENABLED]: settings.smartCacheEnabled,
      [STORAGE_KEYS.SMART_DETECTION_ENABLED]: settings.smartDetectionEnabled,
      [STORAGE_KEYS.TEMPLATE_RENDER_MODE]: mode,
      [STORAGE_KEYS.TEMPLATE_RENDERER]: renderer,
      [STORAGE_KEYS.CANVAS_TILE_LIMIT]: limit,
    };
  }

  function resetToDefaults() {
    tileRefreshPaused.value = DEFAULTS.tileRefreshPaused;
    smartCacheEnabled.value = DEFAULTS.smartCacheEnabled;
    smartDetectionEnabled.value = DEFAULTS.smartDetectionEnabled;
    templateRenderMode.value = DEFAULTS.templateRenderMode;
    templateRenderer.value = DEFAULTS.templateRenderer;
    canvasTileLimit.value = DEFAULTS.canvasTileLimit;
  }

  function getCurrentSettings() {
    return {
      smartCacheEnabled: smartCacheEnabled.value,
      smartDetectionEnabled: smartDetectionEnabled.value,
      tileRefreshPaused: tileRefreshPaused.value,
      templateRenderMode: templateRenderMode.value,
      templateRenderer: templateRenderer.value,
      canvasTileLimit: canvasTileLimit.value,
    };
  }

  async function updateTileRefreshPaused(paused) {
    tileRefreshPaused.value = paused;
    await saveSetting(STORAGE_KEYS.TILE_REFRESH_PAUSED, paused);
  }

  async function updateSmartCacheEnabled(enabled) {
    smartCacheEnabled.value = enabled;
    await saveSetting(STORAGE_KEYS.SMART_CACHE_ENABLED, enabled);
  }

  async function updateSmartDetectionEnabled(enabled) {
    smartDetectionEnabled.value = enabled;
    await saveSetting(STORAGE_KEYS.SMART_DETECTION_ENABLED, enabled);
  }

  return {
    // State
    tileRefreshPaused,
    smartCacheEnabled,
    smartDetectionEnabled,
    templateRenderMode,
    templateRenderer,
    canvasTileLimit,

    // Internal
    loadFromStorage,
    getStorageData,
    resetToDefaults,
    getCurrentSettings,

    // Actions
    updateTileRefreshPaused,
    updateSmartCacheEnabled,
    updateSmartDetectionEnabled,
  };
}
