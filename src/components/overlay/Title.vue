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
import { computed } from 'vue';
import IconButton from '@/components/common/IconButton.vue';
import { useProgressTracking } from '@/composables/features/useProgressTracking.js';
import { useSettingsStore } from '@/stores/settingsStore.js';

const minimized = defineModel('minimized', { type: Boolean, required: true });
defineEmits(['settings']);

const settings = useSettingsStore();
const { aggregatedProgress: progress, formatNumber } = useProgressTracking();
const toggleLabel = computed(() =>
  t(minimized.value ? 'Expand Marukyu Marble' : 'Minimize Marukyu Marble')
);
const logoProgress = computed(() =>
  settings.miniTrackerEnabled && progress.value.totalRequired ? progress.value : null
);
const progressDescription = computed(() => {
  const value = logoProgress.value;
  if (!value) return undefined;
  if (!value.totalObserved) return t('Waiting for map tiles');
  return t('{percent}% · {n} left', {
    percent: value.percentage,
    n: formatNumber(value.remaining),
  });
});
</script>

<template>
  <div id="bm-contain-header" class="shrink-0 select-none">
    <div
      id="bm-bar-drag"
      data-drag-handle
      class="flex h-3 w-full cursor-grab touch-none items-end justify-center"
    >
      <span class="h-1 w-9 rounded-full bg-mm-line"></span>
    </div>
    <div class="flex items-center gap-1" :class="minimized ? 'justify-center' : 'px-2 py-1'">
      <div
        id="bm-title-container"
        class="flex min-w-0 items-center gap-2"
        :class="{ 'flex-1': !minimized }"
      >
        <button
          type="button"
          class="mm-quiet grid size-(--mm-compact) shrink-0 place-items-center"
          aria-controls="bm-overlay-body"
          :aria-expanded="!minimized"
          :aria-label="toggleLabel"
          :aria-description="progressDescription"
          :title="progressDescription ? toggleLabel + ' — ' + progressDescription : toggleLabel"
          @click="minimized = !minimized"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 36 36"
            fill="none"
            class="text-mm-on-accent"
            :class="logoProgress ? 'size-7' : 'size-6'"
          >
            <rect width="36" height="36" rx="8" fill="var(--color-mm-accent)" />
            <g
              v-if="logoProgress"
              id="bm-logo-progress"
              transform="rotate(-90 18 18)"
              stroke="currentColor"
              stroke-width="3"
            >
              <circle cx="18" cy="18" r="13" stroke-opacity="0.22" />
              <circle
                cx="18"
                cy="18"
                r="13"
                pathLength="100"
                :stroke-dasharray="`${logoProgress.percentage} 100`"
                class="motion-safe:transition-[stroke-dasharray]"
              />
            </g>
            <g v-else>
              <path
                d="M22 6.7A12 12 0 1 0 29.36 14"
                stroke="currentColor"
                stroke-width="2.7"
                stroke-linecap="round"
              />
              <path fill="currentColor" d="M25 5h6v6h-6z" />
            </g>
            <path
              d="M22.5 15.8a4.7 4.7 0 1 1-9.4 0 4.7 4.7 0 1 1 9.4 0ZM22.5 16v1c0 5-2.3 7.6-6.5 8.3"
              stroke="currentColor"
              stroke-width="2.7"
              stroke-linecap="round"
            />
          </svg>
        </button>
        <h1 v-show="!minimized" class="truncate text-mm-title max-[340px]:text-mm-heading">
          Marukyu Marble
        </h1>
      </div>
      <template v-if="!minimized">
        <IconButton
          id="bm-button-settings-direct"
          :title="t('Settings')"
          icon="sliders"
          @click="$emit('settings')"
        />
        <IconButton :title="t('Collapse panel')" icon="minus" @click="minimized = true" />
      </template>
    </div>
  </div>
</template>
