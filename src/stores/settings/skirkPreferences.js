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

import {
  CROSSHAIR_COLORS,
  FILTER_KEYS as filter,
  STORAGE_KEYS as key,
} from '@/stores/settings/storageKeys.js';
import { findColorByKey } from '@/utils/colorPalette.js';
import { CROSSHAIR_RADIUS } from '@/utils/renderingOptions.js';

function read(name) {
  let raw;
  try {
    raw = localStorage.getItem(name);
    return JSON.parse(raw);
  } catch {
    // Some view/sort preferences were saved as unquoted strings.
    return raw;
  }
}

const flag = (value) => (typeof value === 'boolean' ? value : undefined);
const choice =
  (...values) =>
  (value) =>
    values.includes(value) ? value : undefined;
const range = (min, max) => (value) =>
  Number.isInteger(value) && value >= min && value <= max ? value : undefined;

function crosshair(value) {
  const rgb = value?.rgb;
  if (!Array.isArray(rgb) || rgb.length !== 3 || rgb.some((n) => range(0, 255)(n) === undefined))
    return;
  const preset = !value.isCustom && CROSSHAIR_COLORS.find((c) => c.rgb.join() === rgb.join());
  const alpha = range(50, 255)(value.alpha ?? 255);
  if (alpha === undefined) return;
  return {
    name: preset?.name ?? 'Custom RGB(' + rgb.join(', ') + ')',
    rgb,
    alpha,
    isCustom: !preset,
  };
}

function exclusions(value) {
  if (!Array.isArray(value)) return;
  const keys = value.filter((key) => typeof key === 'string' && findColorByKey(key));
  if (keys.length === value.length) return [...new Set(keys)];
}

// Only copy known settings. Do not read page account data or staged exclusions.
const groups = {
  Crosshairs: [
    [key.CROSSHAIR_COLOR, 'bmCrosshairColor', crosshair],
    [key.CROSSHAIR_BORDER, 'bmCrosshairBorder'],
    [key.CROSSHAIR_ENHANCED_SIZE, 'bmCrosshairEnhancedSize'],
    [key.CROSSHAIR_RADIUS, 'bmCrosshairRadius', range(CROSSHAIR_RADIUS.min, CROSSHAIR_RADIUS.max)],
  ],
  'Overlay and trackers': [
    [key.MINI_TRACKER_ENABLED, 'bmMiniTrackerEnabled'],
    [key.MINI_TRACKER_ENABLED, 'bmMiniTracker'],
    [key.TOP_BAR_ENABLED, 'bmTopBar'],
    [key.COLLAPSE_MIN_ENABLED, 'bmCollapseMinEnabled'],
    [key.COLLAPSE_MIN_ENABLED, 'bmCollapseMin'],
    [key.MOBILE_MODE, 'bmMobileMode'],
    [key.DRAG_MODE, 'bmDragMode'],
    [key.SHOW_INFORMATION_HEADER, 'bmShowInformationHeader'],
    [key.SHOW_TEMPLATE_HEADER, 'bmShowTemplateHeader'],
    [key.SHOW_USERNAME, 'bmShowUsername'],
    [key.SHOW_DROPLETS, 'bmShowDroplets'],
    [key.SHOW_NEXT_LEVEL, 'bmShowNextLevel'],
    [key.SHOW_FULL_CHARGE, 'bmShowFullCharge'],
    [key.SHOW_COLOR_MENU, 'bmShowColorMenu'],
    [key.COLOR_MENU_HEIGHT, 'bmColorMenuHeight', range(60, 400)],
  ],
  'Colors and progress': [
    [key.ENHANCE_WRONG_COLORS, 'bmEnhanceWrongColors'],
    [key.ERROR_MAP_ENABLED, 'bmErrorMap'],
    [key.SHOW_LEFT_ON_COLOR, 'bmShowLeftOnColor'],
    [
      key.COMPACT_SORT,
      'bmcf-compact-sort',
      choice(
        'default',
        'name',
        'premium',
        'most-missing',
        'less-missing',
        'remaining',
        'progress',
        'most-painted',
        'less-painted',
        'enhanced'
      ),
    ],
    [filter.includeWrongPixels, 'bmIncludeWrongColors'],
    [
      filter.sortMode,
      'bmTemplateColorSort',
      choice(
        'default',
        'premium',
        'enhanced',
        'wrong-desc',
        'wrong-asc',
        'missing-desc',
        'missing-asc',
        'total-desc',
        'total-asc',
        'percentage-desc',
        'percentage-asc',
        'name-asc',
        'name-desc'
      ),
    ],
    [filter.viewMode, 'bmcf-view-preference', choice('grid', 'list')],
    [filter.compactCollapsed, 'bmcf-compact-collapsed'],
    [filter.excludedColors, 'bmcf-excluded-colors', exclusions],
  ],
  'Map and cache': [
    [key.NAVIGATION_METHOD, 'bmNavigationMethod', choice('flyto', 'openurl')],
    [key.SMART_DETECTION_ENABLED, 'bmSmartDetectionEnabled'],
    [key.SMART_CACHE_ENABLED, 'bmSmartTileCache'],
    [key.TILE_REFRESH_PAUSED, 'bmTileRefreshPaused'],
    [key.DEBUG_LOGGING_ENABLED, 'bmDebugLoggingEnabled'],
  ],
};

export function readSkirkPreferences() {
  const found = [];
  for (const [label, settings] of Object.entries(groups)) {
    const values = {};
    for (const [target, source, validate = flag] of settings) {
      const parsed = validate(read(source));
      if (parsed !== undefined) values[target] = parsed;
    }
    const count = Object.keys(values).length;
    if (count) found.push({ label, values, count });
  }
  return found;
}
