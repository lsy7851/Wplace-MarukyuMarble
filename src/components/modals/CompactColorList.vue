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

import PalettePicker from '@/components/color-filter/PalettePicker.vue';
import { computed, ref, useTemplateRef } from 'vue';
import { useWindowSize } from '@vueuse/core';
import ModalPanel from '@/components/modals/ModalPanel.vue';
import BaseInput from '@/components/common/BaseInput.vue';
import ColorSwatch from '@/components/common/ColorSwatch.vue';
import { filterColors, useColorFilter } from '@/composables/features/useColorFilter.js';
import { useColorFilterStore } from '@/stores/colorFilterStore.js';
import { useSettingsStore } from '@/stores/settingsStore.js';

const open = defineModel({ type: Boolean, default: false });
const { width } = useWindowSize();
const { colorData, setColorsEnabled, toggleColorEnabled, toggleColorEnhanced } = useColorFilter();
const preferences = useColorFilterStore();
const settings = useSettingsStore();
const query = ref('');
const search = useTemplateRef('search');
const sort = computed({ get: () => settings.compactSort, set: settings.updateCompactSort });
const collapsed = computed(() => preferences.compactCollapsed);

// Keep the compact list's saved sort identifiers compatible with existing profiles.
const sortModes = {
  name: 'name-asc',
  'most-missing': 'missing-desc',
  'less-missing': 'missing-asc',
  remaining: 'missing-desc',
  progress: 'percentage-desc',
  'most-painted': 'painted-desc',
  'less-painted': 'painted-asc',
};

const colors = computed(() => {
  const items = filterColors(colorData.value, query.value, sortModes[sort.value] ?? sort.value);
  if (['most-missing', 'less-missing', 'less-painted'].includes(sort.value)) {
    items.sort((a, b) => Number(!a.stats.totalRequired) - Number(!b.stats.totalRequired));
  }
  return items;
});

function handleKey(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' && search.value) {
    event.preventDefault();
    search.value.focus();
    search.value.el.select();
  } else if (event.key === 'Escape' && event.target === search.value?.el) {
    query.value = '';
    search.value.blur();
  }
}
</script>

<template>
  <ModalPanel
    id="bmcf-compact-list"
    avoid-palette
    :open="open"
    :initial-position="{ x: width - 264, y: 12 }"
    aria-label="Color Toggle"
    class="w-64 rounded-xl border border-mm-bg-border bg-mm-bg-darkest text-mm-text-primary shadow-xl"
    @keydown.stop="handleKey"
    @keyup.stop>
    <div
      data-drag-handle
      class="flex shrink-0 touch-none cursor-move items-center gap-2 border-b border-mm-bg-border bg-mm-bg-medium px-2 py-1.5 select-none">
      <button
        class="size-7 cursor-pointer rounded-md text-xs hover:bg-white/10"
        :aria-label="collapsed ? 'Expand color list' : 'Collapse color list'"
        :aria-expanded="!collapsed"
        :disabled="preferences.savingCompact"
        @click="preferences.updateCompactCollapsed(!collapsed)">
        {{ collapsed ? '▶' : '▼' }}
      </button>
      <h3 class="m-0 flex-1 text-sm font-semibold">Color Toggle</h3>
      <button
        class="size-7 cursor-pointer rounded-md bg-mm-error text-sm text-white hover:brightness-110"
        aria-label="Close"
        @click="open = false">✕</button>
    </div>

    <div v-if="!collapsed" class="mm-scrollbar min-h-0 overflow-y-auto overscroll-contain">
      <div class="flex flex-col gap-2 border-b border-mm-bg-border p-2">
        <BaseInput ref="search" v-model="query" variant="compact" placeholder="Search colors...">
          <template #suffix>
            <button
              v-if="query"
              aria-label="Clear search"
              class="absolute top-1/2 right-1 size-6 -translate-y-1/2 cursor-pointer text-mm-text-secondary"
              @click="query = ''">✕</button>
          </template>
        </BaseInput>
        <div class="flex gap-2 text-xs font-semibold">
          <button
            class="min-h-8 flex-1 cursor-pointer rounded-md bg-mm-red text-white hover:brightness-110"
            @click="setColorsEnabled(colorData, false)">Disable All</button>
          <button
            class="min-h-8 flex-1 cursor-pointer rounded-md bg-mm-success-dark text-white hover:brightness-110"
            @click="setColorsEnabled(colorData, true)">Enable All</button>
        </div>
        <label class="flex items-center gap-2 text-xs text-mm-text-muted">
          Sort
          <select
            v-model="sort"
            class="min-h-8 min-w-0 flex-1 rounded-md border border-mm-bg-muted bg-mm-bg-dark px-2 text-mm-text-primary">
            <option value="default">Default</option>
            <option value="name">Name</option>
            <option value="premium">Premium</option>
            <option value="most-missing">Most Missing</option>
            <option value="less-missing">Least Missing</option>
            <option value="remaining">Remaining</option>
            <option value="progress">Progress %</option>
            <option value="most-painted">Most Painted</option>
            <option value="less-painted">Least Painted</option>
            <option value="enhanced">Enhanced Only</option>
          </select>
        </label>
      </div>
      <div class="mm-scrollbar max-h-80 overflow-y-auto p-1.5">
        <div
          v-for="color in colors"
          :key="color.colorKey"
          :data-color-rgb="color.colorKey"
          class="mb-1 flex items-center gap-1 rounded-md bg-white/5 pr-2 hover:bg-white/10"
          :class="{ 'opacity-60': color.isDisabled }">
          <button
            :aria-label="`Show ${color.colorInfo.name}`"
            :aria-pressed="!color.isDisabled"
            class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 p-1.5 text-left"
            @click="toggleColorEnabled(color.colorKey)">
            <ColorSwatch :rgb="color.colorInfo.rgb" size="sm" />
            <span class="min-w-0">
              <span class="block truncate text-xs font-semibold" :class="{ 'line-through': color.isDisabled }">
                {{ color.colorInfo.name }}
              </span>
              <span v-if="color.stats.totalRequired" class="block text-[10px] text-mm-text-muted">
                {{ color.stats.painted.toLocaleString() }}/{{ color.stats.totalRequired.toLocaleString() }}
                ({{ color.stats.percentage }}%) · {{ color.stats.needsCrosshair.toLocaleString() }} left
              </span>
              <span v-else class="block text-[10px] text-mm-text-secondary">Not Used</span>
            </span>
          </button>
          <PalettePicker :color="color" />
          <input
            type="checkbox"
            :aria-label="`Enhance ${color.colorInfo.name}`"
            :checked="color.isEnhanced"
            :disabled="color.isDisabled"
            class="size-4 shrink-0 cursor-pointer accent-yellow-400 disabled:cursor-not-allowed"
            @change="toggleColorEnhanced(color.colorKey)" />
        </div>
        <p v-if="!colors.length" class="p-2 text-center text-xs text-mm-text-muted">No matching colors</p>
      </div>
    </div>
  </ModalPanel>
</template>
