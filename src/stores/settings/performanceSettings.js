/**
 * Performance Settings Sub-module
 *
 * Manages tile refresh, smart cache, smart detection, and cache stats.
 */

import { ref } from 'vue';
import { STORAGE_KEYS, DEFAULTS } from './storageKeys.js';

export function createPerformanceSettings(saveSetting) {
  const tileRefreshPaused = ref(DEFAULTS.tileRefreshPaused);
  const smartCacheEnabled = ref(DEFAULTS.smartCacheEnabled);
  const smartDetectionEnabled = ref(DEFAULTS.smartDetectionEnabled);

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
  }

  function getStorageData() {
    return {
      [STORAGE_KEYS.TILE_REFRESH_PAUSED]: tileRefreshPaused.value,
      [STORAGE_KEYS.SMART_CACHE_ENABLED]: smartCacheEnabled.value,
      [STORAGE_KEYS.SMART_DETECTION_ENABLED]: smartDetectionEnabled.value,
    };
  }

  function applySettings(settings) {
    smartCacheEnabled.value = settings.smartCacheEnabled;
    smartDetectionEnabled.value = settings.smartDetectionEnabled;
  }

  function resetToDefaults() {
    tileRefreshPaused.value = DEFAULTS.tileRefreshPaused;
    smartCacheEnabled.value = DEFAULTS.smartCacheEnabled;
    smartDetectionEnabled.value = DEFAULTS.smartDetectionEnabled;
  }

  function getCurrentSettings() {
    return {
      smartCacheEnabled: smartCacheEnabled.value,
      smartDetectionEnabled: smartDetectionEnabled.value,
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

    // Internal
    loadFromStorage,
    getStorageData,
    applySettings,
    resetToDefaults,
    getCurrentSettings,

    // Actions
    updateTileRefreshPaused,
    updateSmartCacheEnabled,
    updateSmartDetectionEnabled,
  };
}
