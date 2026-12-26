/**
 * Error Map Settings Sub-module
 *
 * Manages error map enable/disable, wrong/correct pixel display,
 * and wrong color enhancement settings.
 */

import { ref } from 'vue';
import { STORAGE_KEYS, DEFAULTS } from './storageKeys.js';

export function createErrorMapSettings(saveSetting) {
  const enhanceWrongColors = ref(DEFAULTS.enhanceWrongColors);
  const errorMapEnabled = ref(DEFAULTS.errorMapEnabled);
  const showWrongPixels = ref(DEFAULTS.showWrongPixels);
  const showCorrectPixels = ref(DEFAULTS.showCorrectPixels);
  const showUnpaintedAsWrong = ref(DEFAULTS.showUnpaintedAsWrong);

  function loadFromStorage(result) {
    if (result[STORAGE_KEYS.ENHANCE_WRONG_COLORS] !== undefined) {
      enhanceWrongColors.value = result[STORAGE_KEYS.ENHANCE_WRONG_COLORS];
    }
    if (result[STORAGE_KEYS.ERROR_MAP_ENABLED] !== undefined) {
      errorMapEnabled.value = result[STORAGE_KEYS.ERROR_MAP_ENABLED];
    }
    if (result[STORAGE_KEYS.SHOW_WRONG_PIXELS] !== undefined) {
      showWrongPixels.value = result[STORAGE_KEYS.SHOW_WRONG_PIXELS];
    }
    if (result[STORAGE_KEYS.SHOW_CORRECT_PIXELS] !== undefined) {
      showCorrectPixels.value = result[STORAGE_KEYS.SHOW_CORRECT_PIXELS];
    }
    if (result[STORAGE_KEYS.SHOW_UNPAINTED_AS_WRONG] !== undefined) {
      showUnpaintedAsWrong.value = result[STORAGE_KEYS.SHOW_UNPAINTED_AS_WRONG];
    }
  }

  function getStorageData(settings = getCurrentSettings()) {
    return {
      [STORAGE_KEYS.ENHANCE_WRONG_COLORS]: settings.enhanceWrongColors,
      [STORAGE_KEYS.ERROR_MAP_ENABLED]: settings.errorMapEnabled,
      [STORAGE_KEYS.SHOW_WRONG_PIXELS]: settings.showWrongPixels,
      [STORAGE_KEYS.SHOW_CORRECT_PIXELS]: settings.showCorrectPixels,
      [STORAGE_KEYS.SHOW_UNPAINTED_AS_WRONG]: settings.showUnpaintedAsWrong,
    };
  }

  function resetToDefaults() {
    enhanceWrongColors.value = DEFAULTS.enhanceWrongColors;
    errorMapEnabled.value = DEFAULTS.errorMapEnabled;
    showWrongPixels.value = DEFAULTS.showWrongPixels;
    showCorrectPixels.value = DEFAULTS.showCorrectPixels;
    showUnpaintedAsWrong.value = DEFAULTS.showUnpaintedAsWrong;
  }

  function getCurrentSettings() {
    return {
      enhanceWrongColors: enhanceWrongColors.value,
      errorMapEnabled: errorMapEnabled.value,
      showWrongPixels: showWrongPixels.value,
      showCorrectPixels: showCorrectPixels.value,
      showUnpaintedAsWrong: showUnpaintedAsWrong.value,
    };
  }

  async function updateEnhanceWrongColors(enabled) {
    await saveSetting(STORAGE_KEYS.ENHANCE_WRONG_COLORS, enabled);
    enhanceWrongColors.value = enabled;
  }

  async function updateErrorMapEnabled(enabled) {
    errorMapEnabled.value = enabled;
    await saveSetting(STORAGE_KEYS.ERROR_MAP_ENABLED, enabled);
  }

  async function toggleErrorMapMode() {
    const newState = !errorMapEnabled.value;
    await updateErrorMapEnabled(newState);
    return newState;
  }

  return {
    // State
    enhanceWrongColors,
    errorMapEnabled,
    showWrongPixels,
    showCorrectPixels,
    showUnpaintedAsWrong,

    // Internal
    loadFromStorage,
    getStorageData,
    resetToDefaults,
    getCurrentSettings,

    // Actions
    updateEnhanceWrongColors,
    updateErrorMapEnabled,
    toggleErrorMapMode,
  };
}
