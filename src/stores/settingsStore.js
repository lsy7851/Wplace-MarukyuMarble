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
/**
 * Settings Store (Composition Root)
 *
 * Central state management for all Marukyu Marble settings.
 * Delegates to domain-specific sub-modules while maintaining
 * the same public API for consumers.
 *
 * Uses chrome.storage.sync for cross-device synchronization.
 * Storage keys use 'mm' prefix (Marukyu Marble).
 */

import { defineStore } from 'pinia';
import { ref } from 'vue';
import { chromeStorageCompat } from '@/utils/storageCompat.js';
import { useColorFilterStore } from '@/stores/colorFilterStore.js';
import { STORAGE_KEYS } from '@/stores/settings/storageKeys.js';
import { createCrosshairSettings } from '@/stores/settings/crosshairSettings.js';
import { createUiSettings } from '@/stores/settings/uiSettings.js';
import { createPerformanceSettings } from '@/stores/settings/performanceSettings.js';
import { createErrorMapSettings } from '@/stores/settings/errorMapSettings.js';

export { CROSSHAIR_COLORS } from '@/stores/settings/storageKeys.js';
export { readSkirkPreferences } from '@/stores/settings/skirkPreferences.js';

export const useSettingsStore = defineStore('settings', () => {
  // Initialization flag
  const isInitialized = ref(false);

  // ========================================
  // Shared utility for sub-modules
  // ========================================

  async function saveSetting(key, value) {
    try {
      const plainValue =
        typeof value === 'object' && value !== null ? JSON.parse(JSON.stringify(value)) : value;
      await chromeStorageCompat.sync.set({ [key]: plainValue });
    } catch (error) {
      throw error;
    }
  }

  // ========================================
  // Initialize sub-modules
  // ========================================

  const crosshair = createCrosshairSettings(saveSetting);
  const ui = createUiSettings(saveSetting);
  const performance = createPerformanceSettings(saveSetting);
  const errorMap = createErrorMapSettings(saveSetting);

  // ========================================
  // Orchestration Actions
  // ========================================

  function loadFromStorage(result) {
    crosshair.loadFromStorage(result);
    ui.loadFromStorage(result);
    performance.loadFromStorage(result);
    errorMap.loadFromStorage(result);
  }

  async function loadSettings() {
    try {
      loadFromStorage(await chromeStorageCompat.sync.get(Object.values(STORAGE_KEYS)));
    } catch {
      // Keep the defaults when storage is unavailable.
    } finally {
      isInitialized.value = true;
    }
  }

  async function importPreferences(values) {
    const filters = useColorFilterStore();
    await chromeStorageCompat.sync.set(values);
    loadFromStorage(values);
    filters.loadFromStorage(values);
  }

  async function saveSettings(settings) {
    // A dialog only owns its edited fields. Other controls can change while it is open.
    const fields = {
      ...crosshair.getStorageData(settings),
      ...ui.getStorageData(settings),
      ...performance.getStorageData(settings),
      ...errorMap.getStorageData(settings),
    };
    const values = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
    await chromeStorageCompat.sync.set(values);
    return values;
  }

  async function applySettings(changes) {
    const saved = await saveSettings(changes);
    loadFromStorage(saved);
  }

  async function resetSettings() {
    try {
      crosshair.resetToDefaults();
      ui.resetToDefaults();
      performance.resetToDefaults();
      errorMap.resetToDefaults();
      await saveSettings();
    } catch (error) {
      throw error;
    }
  }

  function getCurrentSettings() {
    return {
      ...crosshair.getCurrentSettings(),
      ...ui.getCurrentSettings(),
      ...performance.getCurrentSettings(),
      ...errorMap.getCurrentSettings(),
    };
  }

  // ========================================
  // Initialize on store creation
  // ========================================

  if (!isInitialized.value) {
    loadSettings();
  }

  return {
    // State - Crosshair
    crosshairColor: crosshair.crosshairColor,
    crosshairBorder: crosshair.crosshairBorder,
    crosshairOverArt: crosshair.crosshairOverArt,
    crosshairShape: crosshair.crosshairShape,
    crosshairEnhancedSize: crosshair.crosshairEnhancedSize,
    crosshairRadius: crosshair.crosshairRadius,

    // State - UI
    miniTrackerEnabled: ui.miniTrackerEnabled,
    topBarEnabled: ui.topBarEnabled,
    collapseMinEnabled: ui.collapseMinEnabled,
    mobileMode: ui.mobileMode,
    dragMode: ui.dragMode,
    language: ui.language,
    showAccountDetails: ui.showAccountDetails,
    showInformationHeader: ui.showInformationHeader,
    showTemplateHeader: ui.showTemplateHeader,
    showUsername: ui.showUsername,
    showDroplets: ui.showDroplets,
    showNextLevel: ui.showNextLevel,
    showFullCharge: ui.showFullCharge,
    showColorMenu: ui.showColorMenu,
    showLeftOnColor: ui.showLeftOnColor,
    debugLoggingEnabled: ui.debugLoggingEnabled,
    colorMenuHeight: ui.colorMenuHeight,
    navigationMethod: ui.navigationMethod,
    templateColorSort: ui.templateColorSort,
    compactSort: ui.compactSort,

    // State - Performance
    tileRefreshPaused: performance.tileRefreshPaused,
    smartCacheEnabled: performance.smartCacheEnabled,
    smartDetectionEnabled: performance.smartDetectionEnabled,
    templateRenderMode: performance.templateRenderMode,
    templateRenderer: performance.templateRenderer,
    canvasTileLimit: performance.canvasTileLimit,

    // State - Error Map
    enhanceWrongColors: errorMap.enhanceWrongColors,
    errorMapEnabled: errorMap.errorMapEnabled,
    showWrongPixels: errorMap.showWrongPixels,
    showCorrectPixels: errorMap.showCorrectPixels,
    showUnpaintedAsWrong: errorMap.showUnpaintedAsWrong,

    isInitialized,

    // Orchestration Actions
    loadSettings,
    importPreferences,
    saveAllSettings: () => saveSettings(),
    saveSetting,
    applySettings,
    resetSettings,
    getCurrentSettings,

    // Crosshair Actions
    updateCrosshairColor: crosshair.updateCrosshairColor,
    updateCrosshairBorder: crosshair.updateCrosshairBorder,
    updateCrosshairEnhancedSize: crosshair.updateCrosshairEnhancedSize,
    updateCrosshairRadius: crosshair.updateCrosshairRadius,

    // UI Actions
    updateMiniTrackerEnabled: ui.updateMiniTrackerEnabled,
    updateCollapseMinEnabled: ui.updateCollapseMinEnabled,
    updateMobileMode: ui.updateMobileMode,
    updateDragMode: ui.updateDragMode,
    updateNavigationMethod: ui.updateNavigationMethod,
    updateTemplateColorSort: ui.updateTemplateColorSort,
    updateCompactSort: ui.updateCompactSort,
    updateColorMenuHeight: ui.updateColorMenuHeight,

    // Performance Actions
    updateTileRefreshPaused: performance.updateTileRefreshPaused,
    updateSmartCacheEnabled: performance.updateSmartCacheEnabled,
    updateSmartDetectionEnabled: performance.updateSmartDetectionEnabled,

    // Error Map Actions
    updateEnhanceWrongColors: errorMap.updateEnhanceWrongColors,
    updateErrorMapEnabled: errorMap.updateErrorMapEnabled,
    toggleErrorMapMode: errorMap.toggleErrorMapMode,
  };
});
