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
import { computed, ref, useTemplateRef } from 'vue';
import { useWindowSize } from '@vueuse/core';
import ModalPanel from '@/components/modals/ModalPanel.vue';
import BaseButton from '@/components/common/BaseButton.vue';
import IconButton from '@/components/common/IconButton.vue';
import Checkbox from '@/components/common/Checkbox.vue';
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
  const items = filterColors(
    colorData.value.filter(tools.inView),
    query.value,
    sortModes[sort.value] ?? sort.value
  );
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
    pinned
    id="bmcf-compact-list"
    avoid-palette
    :open="open"
    :initial-position="{ x: width - 264, y: 12 }"
    :aria-label="t('Color Toggle')"
    class="mm-panel w-64"
    @keydown.stop="handleKey"
    @keyup.stop
  >
    <div
      data-drag-handle
      class="flex shrink-0 touch-none cursor-move items-center gap-2 border-b border-mm-line bg-mm-subtle px-2 py-1.5 select-none"
    >
      <IconButton
        :title="t(collapsed ? 'Expand color list' : 'Collapse color list')"
        icon="right"
        :class="{ '[&>svg]:rotate-90': !collapsed }"
        :aria-expanded="!collapsed"
        :disabled="preferences.savingCompact"
        @click="preferences.updateCompactCollapsed(!collapsed)"
      />
      <h3 class="m-0 flex-1 text-sm font-semibold">{{ t('Color Toggle') }}</h3>
      <IconButton icon="cross" :title="t('Close')" @click="open = false" />
    </div>

    <div v-if="!collapsed" class="mm-scrollbar min-h-0 overflow-y-auto overscroll-contain">
      <div class="flex flex-col gap-2 border-b border-mm-line p-2">
        <BaseInput
          ref="search"
          v-model="query"
          variant="compact"
          :aria-label="t('Search pinned colors')"
          :placeholder="t('Search colors...')"
        >
          <template #suffix>
            <IconButton
              v-if="query"
              :title="t('Clear search')"
              icon="cross"
              class="absolute top-1/2 right-0 -translate-y-1/2"
              @click="query = ''"
            />
          </template>
        </BaseInput>
        <div class="flex gap-2 text-xs font-semibold">
          <BaseButton
            compact
            variant="secondary"
            class="flex-1"
            @click="setColorsEnabled(colorData, false)"
            >{{ t('Disable All') }}</BaseButton
          >
          <BaseButton
            compact
            variant="secondary"
            class="flex-1"
            @click="setColorsEnabled(colorData, true)"
            >{{ t('Enable All') }}</BaseButton
          >
        </div>
        <label class="flex items-center gap-2 text-xs text-mm-secondary">
          {{ t('Sort') }}
          <select v-model="sort" class="mm-field min-w-0 flex-1 px-2">
            <option value="default">{{ t('Default') }}</option>
            <option value="name">{{ t('Name') }}</option>
            <option value="premium">{{ t('Premium') }}</option>
            <option value="most-missing">{{ t('Most Missing') }}</option>
            <option value="less-missing">{{ t('Least Missing') }}</option>
            <option value="remaining">{{ t('Remaining') }}</option>
            <option value="progress">{{ t('Progress %') }}</option>
            <option value="most-painted">{{ t('Most Painted') }}</option>
            <option value="less-painted">{{ t('Least Painted') }}</option>
            <option value="enhanced">{{ t('Enhanced Only') }}</option>
          </select>
        </label>
      </div>
      <div class="mm-scrollbar max-h-80 overflow-y-auto p-1.5">
        <div
          v-for="color in colors"
          :key="color.colorKey"
          :data-color-rgb="color.colorKey"
          class="mb-1 flex items-center gap-1 rounded-mm-small pr-2 hover:bg-mm-hover"
          :class="{ 'opacity-60': color.isDisabled }"
        >
          <button
            :aria-label="t('Show {color}', { color: t(color.colorInfo.name) })"
            :aria-pressed="color.mixedVisibility ? 'mixed' : !color.isDisabled"
            class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 p-1.5 text-left"
            @click="toggleColorEnabled(color.colorKey)"
          >
            <ColorSwatch :rgb="color.colorInfo.rgb" size="sm" />
            <span class="min-w-0">
              <span
                class="block truncate text-xs font-semibold"
                :class="{ 'line-through': color.isDisabled }"
              >
                {{ t(color.colorInfo.name) }}
              </span>
              <span v-if="color.stats.totalRequired" class="mm-caption block">
                {{ color.stats.painted.toLocaleString() }}/{{
                  color.stats.totalRequired.toLocaleString()
                }}
                ({{ color.stats.percentage }}%) ·
                {{ t('{n} left', { n: color.stats.needsCrosshair.toLocaleString() }) }}
              </span>
              <span v-else class="mm-caption block">{{
                t(color.held ? 'On hold due to overlap' : 'Not Used')
              }}</span>
            </span>
          </button>
          <PalettePicker :color="color" />
          <Checkbox
            :input-label="t('Enhance {color}', { color: t(color.colorInfo.name) })"
            :checked="color.isEnhanced"
            :indeterminate="color.mixedEnhancement"
            :disabled="color.isDisabled"
            @change="toggleColorEnhanced(color.colorKey)"
          />
        </div>
        <p v-if="!colors.length" class="p-2 text-center text-xs text-mm-secondary">
          {{ t('No matching colors') }}
        </p>
      </div>
    </div>
  </ModalPanel>
</template>
