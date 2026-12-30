/**
 * Crosshair Settings Sub-module
 *
 * Manages crosshair color, border, size, and radius settings.
 */

import { ref } from 'vue';
import { STORAGE_KEYS, DEFAULTS } from '@/stores/settings/storageKeys.js';
import { CROSSHAIR_RADIUS, CROSSHAIR_SHAPES } from '@/utils/renderingOptions.js';

function normalizeRadius(value) {
  const radius = Number(value);
  return Number.isFinite(radius)
    ? Math.max(CROSSHAIR_RADIUS.min, Math.min(CROSSHAIR_RADIUS.max, Math.round(radius)))
    : DEFAULTS.crosshairRadius;
}

export function createCrosshairSettings(saveSetting) {
  const crosshairColor = ref({ ...DEFAULTS.crosshairColor });
  const crosshairShape = ref(DEFAULTS.crosshairShape);
  const crosshairOverArt = ref(DEFAULTS.crosshairOverArt);
  const crosshairBorder = ref(DEFAULTS.crosshairBorder);
  const crosshairEnhancedSize = ref(DEFAULTS.crosshairEnhancedSize);
  const crosshairRadius = ref(DEFAULTS.crosshairRadius);

  function loadFromStorage(result) {
    if (result[STORAGE_KEYS.CROSSHAIR_COLOR]) {
      crosshairColor.value = result[STORAGE_KEYS.CROSSHAIR_COLOR];
    }
    if (CROSSHAIR_SHAPES.includes(result[STORAGE_KEYS.CROSSHAIR_SHAPE])) {
      crosshairShape.value = result[STORAGE_KEYS.CROSSHAIR_SHAPE];
    }
    if (typeof result[STORAGE_KEYS.CROSSHAIR_OVER_ART] === 'boolean') {
      crosshairOverArt.value = result[STORAGE_KEYS.CROSSHAIR_OVER_ART];
    }
    if (result[STORAGE_KEYS.CROSSHAIR_BORDER] !== undefined) {
      crosshairBorder.value = result[STORAGE_KEYS.CROSSHAIR_BORDER];
    }
    if (result[STORAGE_KEYS.CROSSHAIR_ENHANCED_SIZE] !== undefined) {
      crosshairEnhancedSize.value = result[STORAGE_KEYS.CROSSHAIR_ENHANCED_SIZE];
    }
    if (result[STORAGE_KEYS.CROSSHAIR_RADIUS] !== undefined) {
      crosshairRadius.value = normalizeRadius(result[STORAGE_KEYS.CROSSHAIR_RADIUS]);
    }
  }

  function getStorageData(settings = getCurrentSettings()) {
    return {
      [STORAGE_KEYS.CROSSHAIR_COLOR]:
        settings.crosshairColor && JSON.parse(JSON.stringify(settings.crosshairColor)),
      [STORAGE_KEYS.CROSSHAIR_SHAPE]: CROSSHAIR_SHAPES.includes(settings.crosshairShape)
        ? settings.crosshairShape
        : undefined,
      [STORAGE_KEYS.CROSSHAIR_OVER_ART]: settings.crosshairOverArt,
      [STORAGE_KEYS.CROSSHAIR_BORDER]: settings.crosshairBorder,
      [STORAGE_KEYS.CROSSHAIR_ENHANCED_SIZE]: settings.crosshairEnhancedSize,
      [STORAGE_KEYS.CROSSHAIR_RADIUS]:
        settings.crosshairRadius === undefined
          ? undefined
          : normalizeRadius(settings.crosshairRadius),
    };
  }

  function resetToDefaults() {
    crosshairColor.value = { ...DEFAULTS.crosshairColor };
    crosshairShape.value = DEFAULTS.crosshairShape;
    crosshairOverArt.value = DEFAULTS.crosshairOverArt;
    crosshairBorder.value = DEFAULTS.crosshairBorder;
    crosshairEnhancedSize.value = DEFAULTS.crosshairEnhancedSize;
    crosshairRadius.value = DEFAULTS.crosshairRadius;
  }

  function getCurrentSettings() {
    return {
      crosshairColor: crosshairColor.value,
      crosshairBorder: crosshairBorder.value,
      crosshairOverArt: crosshairOverArt.value,
      crosshairShape: crosshairShape.value,
      crosshairEnhancedSize: crosshairEnhancedSize.value,
      crosshairRadius: crosshairRadius.value,
    };
  }

  async function updateCrosshairColor(color) {
    crosshairColor.value = color;
    await saveSetting(STORAGE_KEYS.CROSSHAIR_COLOR, color);
  }

  async function updateCrosshairBorder(enabled) {
    crosshairBorder.value = enabled;
    await saveSetting(STORAGE_KEYS.CROSSHAIR_BORDER, enabled);
  }

  async function updateCrosshairEnhancedSize(enabled) {
    crosshairEnhancedSize.value = enabled;
    await saveSetting(STORAGE_KEYS.CROSSHAIR_ENHANCED_SIZE, enabled);
  }

  async function updateCrosshairRadius(radius) {
    crosshairRadius.value = normalizeRadius(radius);
    await saveSetting(STORAGE_KEYS.CROSSHAIR_RADIUS, crosshairRadius.value);
  }

  return {
    // State
    crosshairColor,
    crosshairBorder,
    crosshairOverArt,
    crosshairShape,
    crosshairEnhancedSize,
    crosshairRadius,

    // Internal
    loadFromStorage,
    getStorageData,
    resetToDefaults,
    getCurrentSettings,

    // Actions
    updateCrosshairColor,
    updateCrosshairBorder,
    updateCrosshairEnhancedSize,
    updateCrosshairRadius,
  };
}
