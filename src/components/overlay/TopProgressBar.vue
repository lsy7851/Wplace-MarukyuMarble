<script setup>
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

import { t } from '@/i18n/index.js';
import { useProgressTracking } from '@/composables/features/useProgressTracking.js';

const { aggregatedProgress: progress, formatNumber } = useProgressTracking();
</script>

<template>
  <div
    id="bm-top-progress-bar"
    role="progressbar"
    :aria-label="t('Template progress')"
    :aria-valuenow="progress.percentage"
    :aria-valuetext="
      t('{done} of {total} pixels', { done: progress.totalPainted, total: progress.totalRequired })
    "
    class="mm-panel pointer-events-none fixed top-[5px] left-1/2 z-mm-hint flex max-w-[95vw] -translate-x-1/2 flex-wrap items-center justify-center gap-x-2 px-2.5 py-1.5 text-mm-label tabular-nums select-none"
  >
    <span class="text-mm-info">{{ formatNumber(progress.totalPainted) }}</span>
    <span class="text-mm-secondary">/</span>
    <span class="text-mm-secondary">{{ formatNumber(progress.totalRequired) }}</span>
    <span class="text-mm-text">• {{ progress.percentage.toFixed(2) }}%</span>
  </div>
</template>
