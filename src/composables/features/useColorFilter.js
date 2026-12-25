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

import { computed } from 'vue';
import { createSharedComposable } from '@vueuse/core';
import { paintColors, getColorKey, findColorByKey } from '@/utils/colorPalette.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { useProgressTracking } from '@/composables/features/useProgressTracking.js';
import { useTileRefresh } from '@/composables/rendering/useTileRefresh.js';

const unused = { totalRequired: 0, painted: 0, needsCrosshair: 0, wrong: 0, percentage: 0 };
const fields = {
  missing: 'needsCrosshair',
  total: 'totalRequired',
  wrong: 'wrong',
  painted: 'painted',
  percentage: 'percentage',
};

// Keep search and ordering local to the menu, full filter and compact list.
export function filterColors(colors, query, sort) {
  const text = query.trim().toLowerCase();
  const matches = colors.filter((color) => color.colorInfo.name.toLowerCase().includes(text));
  if (sort === 'enhanced') return matches.filter((color) => color.isEnhanced);
  if (sort === 'premium') {
    return matches.sort(
      (a, b) =>
        a.colorInfo.free - b.colorInfo.free || b.stats.needsCrosshair - a.stats.needsCrosshair
    );
  }
  const [field, order] = sort.split('-');
  const direction = order === 'desc' ? -1 : 1;
  if (field === 'name') {
    return matches.sort((a, b) => direction * a.colorInfo.name.localeCompare(b.colorInfo.name));
  }
  const key = fields[field];
  if (key) matches.sort((a, b) => direction * (a.stats[key] - b.stats[key]));
  return matches;
}

export const useColorFilter = createSharedComposable(() => {
  const templates = useTemplateStore();
  const status = useStatusStore();
  const { refreshTiles } = useTileRefresh();
  const { pixelStats, aggregatedProgress } = useProgressTracking();

  // The renderer uses the first template's filters for every enabled layer.
  const current = computed(() => templates.templates[0]);
  const colorData = computed(() =>
    paintColors.map((colorInfo) => {
      const colorKey = getColorKey(colorInfo.rgb);
      return {
        colorKey,
        colorInfo,
        stats: pixelStats.value[colorKey] ?? unused,
        isDisabled: current.value?.disabledColors.has(colorKey) ?? false,
        isEnhanced: current.value?.enhancedColors.has(colorKey) ?? false,
      };
    })
  );
  const usedColors = computed(() =>
    colorData.value.filter((color) => color.stats.totalRequired > 0)
  );

  async function saveFilters(disabled, enhanced, message) {
    if (!current.value) {
      status.handleDisplayError('Create or import a template first.');
      return;
    }
    try {
      // Invalidate synchronously with the reactive change. A request can arrive
      // while the extension storage bridge is still writing the new filters.
      const saving = templates.updateTemplateColors(0, disabled, enhanced);
      refreshTiles();
      await saving;
      status.handleDisplayStatus(message);
    } catch {
      status.handleDisplayError('Could not save color filters.');
    }
  }

  function setColorsEnabled(colors, enabled) {
    if (!colors.length) return;
    const disabled = new Set(current.value?.disabledColors);
    for (const { colorKey } of colors) {
      if (enabled) disabled.delete(colorKey);
      else disabled.add(colorKey);
    }
    const label =
      colors.length === 1 ? findColorByKey(colors[0].colorKey)?.name : colors.length + ' colors';
    return saveFilters(
      disabled,
      current.value?.enhancedColors,
      (enabled ? 'Enabled ' : 'Disabled ') + label
    );
  }

  function toggleColorEnabled(colorKey) {
    return setColorsEnabled([{ colorKey }], current.value?.disabledColors.has(colorKey));
  }

  function toggleColorEnhanced(key) {
    const enhanced = new Set(current.value?.enhancedColors);
    if (!enhanced.delete(key)) enhanced.add(key);
    const action = enhanced.has(key) ? 'Enabled' : 'Disabled';
    return saveFilters(
      current.value?.disabledColors,
      enhanced,
      action + ' crosshairs for ' + findColorByKey(key)?.name
    );
  }

  function disableAllEnhanced() {
    return saveFilters(current.value?.disabledColors, [], 'Disabled all color crosshairs.');
  }

  return {
    colorData,
    usedColors,
    overallProgress: aggregatedProgress,
    setColorsEnabled,
    toggleColorEnabled,
    toggleColorEnhanced,
    disableAllEnhanced,
  };
});
