<script setup>
import { useToolStore } from '@/stores/toolStore.js';
const tools = useToolStore();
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
import PalettePicker from '@/components/color-filter/PalettePicker.vue';
import { computed, ref } from 'vue';
import { filterColors, useColorFilter } from '@/composables/features/useColorFilter.js';
import { useSettingsStore } from '@/stores/settingsStore.js';

import ColorSwatch from '@/components/common/ColorSwatch.vue';
import MarbleIcon from '@/components/common/MarbleIcon.vue';
import IconButton from '@/components/common/IconButton.vue';
import Checkbox from '@/components/common/Checkbox.vue';

const expanded = ref(false);
const colorFilter = useColorFilter();
const hidden = computed(() =>
  colorFilter.usedColors.value.filter((c) => c.isDisabled || c.mixedVisibility)
);
const highlighted = computed(() => colorFilter.usedColors.value.filter((c) => c.isEnhanced));

// Settings store
const settingsStore = useSettingsStore();

// Visibility from store
const searchQuery = ref('');
const sortMode = computed({
  get: () => settingsStore.templateColorSort,
  set: settingsStore.updateTemplateColorSort,
});
const filteredColors = computed(() =>
  filterColors(colorFilter.usedColors.value.filter(tools.inView), searchQuery.value, sortMode.value)
);

const colorListRef = ref(null);
const resizeHeight = ref(null);
let startY;
let startHeight;

const listHeight = computed(() => {
  const height = resizeHeight.value ?? settingsStore.colorMenuHeight;
  return height ? `${height}px` : undefined;
});

function formatNumber(num) {
  return num.toLocaleString();
}

function onResizeStart(event) {
  if (event.button !== 0 || !event.isPrimary) return;
  event.currentTarget.setPointerCapture(event.pointerId);
  startY = event.clientY;
  startHeight = colorListRef.value.offsetHeight;
}

function onResizeMove(event) {
  if (!event.isPrimary || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
  resizeHeight.value = Math.max(60, Math.min(400, startHeight + event.clientY - startY));
}

function onResizeEnd(event) {
  if (
    event.isPrimary &&
    event.currentTarget.hasPointerCapture(event.pointerId) &&
    resizeHeight.value !== null
  ) {
    settingsStore.updateColorMenuHeight(resizeHeight.value);
    resizeHeight.value = null;
  }
}

const allHidden = computed(() => filteredColors.value.every((color) => color.isDisabled));
</script>

<template>
  <div id="bm-color-menu" class="border-t border-mm-line pt-2">
    <div v-if="hidden.length || highlighted.length" class="mb-1 flex flex-wrap gap-2">
      <button
        v-if="hidden.length"
        type="button"
        class="mm-quiet flex min-h-(--mm-compact) items-center gap-1 bg-mm-subtle px-2 text-mm-caption"
        :title="t('Show hidden colors')"
        @click="colorFilter.setColorsEnabled(hidden, true)"
      >
        <MarbleIcon name="hide" /> {{ t('{n} hidden', { n: hidden.length }) }}
        <MarbleIcon name="cross" />
      </button>
      <button
        v-if="highlighted.length"
        type="button"
        class="mm-quiet flex min-h-(--mm-compact) items-center gap-1 bg-mm-selected px-2 text-mm-caption text-mm-on-selected!"
        :title="t('Clear all highlights')"
        @click="colorFilter.disableAllEnhanced()"
      >
        <MarbleIcon name="target" /> {{ t('{n} enhanced', { n: highlighted.length }) }}
        <MarbleIcon name="cross" />
      </button>
    </div>
    <button
      type="button"
      class="mm-quiet flex min-h-(--mm-compact) w-full items-center gap-2 px-1 text-mm-label"
      id="bm-toggle-color-list"
      :aria-expanded="expanded"
      aria-controls="bm-color-list"
      @click="expanded = !expanded"
    >
      <MarbleIcon name="right" :class="{ 'rotate-90': expanded }" /> {{ t('Used colors') }}
      <span class="mm-caption ml-auto">{{ colorFilter.usedColors.value.length }}</span>
    </button>
    <div v-if="expanded" class="mt-2">
      <div class="mb-2 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-1.5">
        <input
          id="bm-color-search"
          v-model="searchQuery"
          autocomplete="off"
          class="mm-field min-w-0 px-2"
          :aria-label="t('Search used colors')"
          :placeholder="t('Search')"
          type="text"
          @keydown.stop
          @keyup.stop
          @keypress.stop
        />
        <select
          id="bm-color-sort"
          v-model="sortMode"
          :aria-label="t('Sort used colors')"
          class="mm-field min-w-0 px-1"
        >
          <option value="default">{{ t('Default') }}</option>
          <option value="premium">{{ t('Premium') }}</option>
          <option value="wrong-desc">{{ t('Most Wrong') }}</option>
          <option value="missing-desc">{{ t('Most Missing') }}</option>
          <option value="missing-asc">{{ t('Less Missing') }}</option>
          <option value="painted-desc">{{ t('Most Painted') }}</option>
          <option value="painted-asc">{{ t('Less Painted') }}</option>
          <option value="enhanced">{{ t('Enhanced Only') }}</option>
          <option value="name-asc">{{ t('Name A-Z') }}</option>
          <option value="name-desc">{{ t('Name Z-A') }}</option>
        </select>
        <IconButton
          id="bm-color-toggle-all"
          :disabled="!filteredColors.length"
          :icon="allHidden ? 'eye' : 'hide'"
          :title="
            t(allHidden ? 'Show {n} matching colors' : 'Hide {n} matching colors', {
              n: filteredColors.length,
            })
          "
          @click="colorFilter.setColorsEnabled(filteredColors, allHidden)"
        />
      </div>
      <div
        id="bm-color-list"
        data-no-drag
        ref="colorListRef"
        :style="{ maxHeight: listHeight }"
        class="mm-scrollbar flex max-h-44 flex-col divide-y divide-mm-line overflow-y-auto overscroll-contain"
      >
        <div
          v-for="color in filteredColors"
          :key="color.colorKey"
          class="flex shrink-0 items-center gap-2 py-1"
        >
          <Checkbox
            :checked="color.isEnhanced"
            :indeterminate="color.mixedEnhancement"
            :input-label="t('Enhance {color}', { color: t(color.colorInfo.name) })"
            :title="t('Enhanced mode (priority rendering)')"
            @change="colorFilter.toggleColorEnhanced(color.colorKey)"
          />
          <button
            type="button"
            class="mm-quiet flex min-h-(--mm-compact) min-w-0 flex-1 items-center gap-2 px-1 text-left"
            :aria-pressed="color.mixedVisibility ? 'mixed' : !color.isDisabled"
            :aria-label="t('Toggle {color}', { color: t(color.colorInfo.name) })"
            @click="colorFilter.toggleColorEnabled(color.colorKey)"
          >
            <ColorSwatch :rgb="color.colorInfo.rgb" />
            <span class="min-w-0">
              <span
                class="block truncate text-mm-label text-mm-text"
                :class="{ 'line-through': color.isDisabled }"
                >{{ t(color.colorInfo.name) }}</span
              >
              <span v-if="color.held" class="mm-caption block">{{
                t('On hold due to overlap')
              }}</span>
              <span v-else class="mm-caption block"
                >{{ formatNumber(color.stats.painted) }} /
                {{ formatNumber(color.stats.totalRequired) }} ({{ color.stats.percentage }}%)</span
              >
            </span>
            <b v-if="!color.held" class="ml-auto text-mm-label tabular-nums">{{
              formatNumber(color.stats.needsCrosshair)
            }}</b>
          </button>
          <PalettePicker :color="color" />
        </div>
        <p v-if="!filteredColors.length" class="mm-caption py-2 text-center">
          {{ t(searchQuery ? 'No colors match your search' : 'No template colors available') }}
        </p>
      </div>
      <div
        id="bm-color-menu-resize-handle"
        data-no-drag
        class="mt-1 flex h-4 cursor-ns-resize touch-none items-center justify-center rounded-mm-small select-none hover:bg-mm-hover"
        @pointerdown.prevent="onResizeStart"
        @pointermove="onResizeMove"
        @pointerup="onResizeEnd"
        @lostpointercapture="$event.isPrimary && (resizeHeight = null)"
      >
        <div class="h-1 w-9 rounded-full bg-mm-line"></div>
      </div>
    </div>
  </div>
</template>
