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
import { useDisplayedTemplates } from '@/composables/features/useDisplayedTemplates.js';
import { useColorFilterStore } from '@/stores/colorFilterStore.js';

import { countPixels, summarizeProgress } from '@/utils/templateProgress.js';

export const useProgressTracking = createSharedComposable(() => {
  const { tracked, progress, deductions } = useDisplayedTemplates();
  const preferences = useColorFilterStore();
  const pixelStats = computed(() =>
    countPixels(
      tracked.value,
      progress.value.values(),
      preferences.includeWrongPixels,
      deductions.value
    )
  );
  const aggregatedProgress = computed(() =>
    summarizeProgress(pixelStats.value, preferences.excludedColors)
  );

  return { pixelStats, aggregatedProgress, formatNumber: (n) => n.toLocaleString() };
});
