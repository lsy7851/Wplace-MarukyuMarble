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

import { useProgressTracking } from '@/composables/features/useProgressTracking.js';

const { aggregatedProgress: progress, formatNumber } = useProgressTracking();
</script>

<template>
  <div
    id="bm-top-progress-bar"
    role="progressbar"
    aria-label="Template progress"
    :aria-valuenow="progress.percentage"
    :aria-valuetext="`${progress.totalPainted} of ${progress.totalRequired} pixels`"
    class="pointer-events-none fixed top-[5px] left-1/2 z-9001 flex max-w-[95vw] -translate-x-1/2 flex-wrap items-center justify-center gap-x-3 rounded-xl border border-mm-bg-muted bg-linear-to-br from-mm-bg-dark to-mm-bg-medium px-5 py-2 font-sans text-sm font-semibold tabular-nums shadow-lg select-none max-[450px]:gap-x-2 max-[450px]:px-3 max-[450px]:py-1.5 max-[450px]:text-xs">
    <span class="text-blue-400">{{ formatNumber(progress.totalPainted) }}</span>
    <span class="text-mm-text-secondary">/</span>
    <span class="text-mm-text-muted">{{ formatNumber(progress.totalRequired) }}</span>
    <span class="text-amber-400">• {{ progress.percentage.toFixed(2) }}%</span>
  </div>
</template>
