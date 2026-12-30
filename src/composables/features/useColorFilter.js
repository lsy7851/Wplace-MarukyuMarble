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

import { t, matchesColor } from '@/i18n/index.js';
import { computed } from 'vue';
import { createSharedComposable } from '@vueuse/core';
import { paintColors, getColorKey, getHexColor, findColorByKey } from '@/utils/colorPalette.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { useDisplayedTemplates } from '@/composables/features/useDisplayedTemplates.js';
import { useProgressTracking } from '@/composables/features/useProgressTracking.js';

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
  const matches = colors.filter(({ colorInfo }) =>
    text.startsWith('#')
      ? getHexColor(colorInfo.rgb).startsWith(text)
      : matchesColor(colorInfo.name, text)
  );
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
    return matches.sort(
      (a, b) => direction * t(a.colorInfo.name).localeCompare(t(b.colorInfo.name))
    );
  }
  const key = fields[field];
  if (key) matches.sort((a, b) => direction * (a.stats[key] - b.stats[key]));
  return matches;
}

export const useColorFilter = createSharedComposable(() => {
  const templates = useTemplateStore();
  const status = useStatusStore();
  const { pixelStats, aggregatedProgress } = useProgressTracking();

  // Read each imported layer independently. The shared controls edit only the
  // requested colors and leave other colors and hidden templates untouched.
  const { tracked, deductions } = useDisplayedTemplates();
  const targets = computed(() => (tracked.value.length ? tracked.value : templates.templates));
  const colorData = computed(() =>
    paintColors.map((colorInfo) => {
      const colorKey = getColorKey(colorInfo.rgb);
      const using = targets.value.filter((template) => template.colorPalette[colorKey]);
      const layers = using.length ? using : targets.value;
      let hidden = 0;
      let enhanced = 0;
      for (const layer of layers) {
        if (layer.disabledColors.has(colorKey)) hidden++;
        if (layer.enhancedColors.has(colorKey)) enhanced++;
      }
      return {
        colorKey,
        colorInfo,
        // A conflicting dot is still visible on its own layer. Its display
        // controls remain available even if no targets of this color count.
        held: !pixelStats.value[colorKey] && !!deductions.value?.[colorKey],
        stats: pixelStats.value[colorKey] ?? unused,
        isDisabled: hidden > 0 && hidden === layers.length,
        isEnhanced: enhanced > 0,
        mixedVisibility: hidden > 0 && hidden < layers.length,
        mixedEnhancement: enhanced > 0 && enhanced < layers.length,
      };
    })
  );
  const usedColors = computed(() =>
    colorData.value.filter((color) => color.held || color.stats.totalRequired > 0)
  );

  async function saveFilters(edit, message) {
    if (!targets.value.length) {
      status.handleDisplayError('Create or import a template first.');
      return;
    }
    try {
      await templates.updateTemplateColors(targets.value, edit);
      status.handleDisplayStatus(message);
    } catch {
      status.handleDisplayError('Could not save color filters.');
    }
  }

  function setColorsEnabled(colors, enabled) {
    if (!colors.length) return;
    const label =
      colors.length === 1 ? findColorByKey(colors[0].colorKey)?.name : colors.length + ' colors';
    return saveFilters(
      ({ disabledColors }) => {
        for (const { colorKey } of colors) {
          if (enabled) disabledColors.delete(colorKey);
          else disabledColors.add(colorKey);
        }
      },
      (enabled ? 'Enabled ' : 'Disabled ') + label
    );
  }

  function toggleColorEnabled(colorKey) {
    const color = colorData.value.find((entry) => entry.colorKey === colorKey);
    if (color) return setColorsEnabled([color], color.isDisabled);
  }

  function toggleColorEnhanced(key, reveal = false) {
    const active = colorData.value.find((entry) => entry.colorKey === key)?.isEnhanced;
    return saveFilters(
      ({ disabledColors, enhancedColors }) => {
        if (active) enhancedColors.delete(key);
        else {
          if (reveal) disabledColors.delete(key);
          enhancedColors.add(key);
        }
      },
      (active ? 'Disabled' : 'Enabled') + ' crosshairs for ' + findColorByKey(key)?.name
    );
  }

  function enhanceOnly(key) {
    return saveFilters(
      ({ disabledColors, enhancedColors }) => {
        disabledColors.delete(key);
        enhancedColors.clear();
        enhancedColors.add(key);
      },
      'Highlighting only ' + findColorByKey(key)?.name
    );
  }

  function disableAllEnhanced() {
    return saveFilters(
      ({ enhancedColors }) => enhancedColors.clear(),
      'Disabled all color crosshairs.'
    );
  }

  return {
    colorData,
    usedColors,
    overallProgress: aggregatedProgress,
    setColorsEnabled,
    toggleColorEnabled,
    toggleColorEnhanced,
    disableAllEnhanced,
    enhanceOnly,
  };
});
