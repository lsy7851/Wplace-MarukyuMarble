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
import { useTemplateStore } from '@/stores/templateStore.js';
import { useColorFilterStore } from '@/stores/colorFilterStore.js';

function percentage(painted, required) {
  if (!required) return 0;
  if (painted === required) return 100;
  return Math.min(99.99, Math.round((painted * 10000) / required) / 100);
}

export const useProgressTracking = createSharedComposable(() => {
  const templateStore = useTemplateStore();
  const preferences = useColorFilterStore();

  const pixelStats = computed(() => {
    // Palette totals include work in tiles that have not been visited yet.
    const stats = Object.create(null);
    for (const template of templateStore.templates) {
      if (!template.enabled) continue;
      for (const [key, value] of Object.entries(template.colorPalette)) {
        // #deface is a checkerboard marker, not a paint target.
        if (key === '222,250,206' || key === 'transparent') continue;
        const count = Number(value?.count ?? value);
        if (!Number.isFinite(count) || count <= 0) continue;
        const color = (stats[key] ??= { totalRequired: 0, painted: 0, wrong: 0 });
        color.totalRequired += count;
      }
    }

    // Each tile already combines all templates. Count each observation once.
    for (const tile of templateStore.tileProgress.values()) {
      for (const [key, observed] of Object.entries(tile.colorBreakdown)) {
        const color = stats[key];
        if (!color) continue;
        color.painted += observed.painted;
        color.wrong += observed.wrong;
      }
    }
    for (const color of Object.values(stats)) {
      if (preferences.includeWrongPixels) color.painted += color.wrong;
      color.painted = Math.min(color.totalRequired, color.painted);
      color.needsCrosshair = color.totalRequired - color.painted;
      color.percentage = percentage(color.painted, color.totalRequired);
    }
    return stats;
  });

  const aggregatedProgress = computed(() => {
    let totalRequired = 0;
    let totalPainted = 0;
    let totalWrong = 0;
    const excluded = new Set(preferences.excludedColors);
    for (const [key, color] of Object.entries(pixelStats.value)) {
      if (excluded.has(key)) continue;
      totalRequired += color.totalRequired;
      totalPainted += color.painted;
      totalWrong += color.wrong;
    }
    return {
      totalRequired,
      totalPainted,
      totalWrong,
      remaining: totalRequired - totalPainted,
      percentage: percentage(totalPainted, totalRequired),
    };
  });

  return { pixelStats, aggregatedProgress, formatNumber: (n) => n.toLocaleString() };
});
