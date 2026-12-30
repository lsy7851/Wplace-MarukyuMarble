<template>
  <ModalPanel
    id="bm-color-filter-overlay"
    :open="modelValue"
    :aria-label="t('Template Color Filter')"
    class="mm-panel"
    :class="settingsStore.mobileMode ? 'w-mm-detail' : 'w-mm-dialog'"
    @escape="!savingExclusions && handleClose()"
  >
    <div
      data-drag-handle
      :inert="savingExclusions"
      class="flex shrink-0 cursor-grab touch-none flex-wrap items-center gap-1 border-b border-mm-line py-1.5 pr-2 pl-2.5 select-none mm-landscape:py-1"
    >
      <h2 class="mr-auto text-mm-title max-[390px]:text-mm-heading">{{ t('Colors') }}</h2>
      <IconButton
        :title="t(viewMode === 'list' ? 'Switch to Grid view' : 'Switch to List view')"
        :icon="viewMode === 'list' ? 'overview' : 'list'"
        :disabled="savingView"
        @click="toggleView"
      />
      <IconButton
        :title="t('Toggle Compact Color List')"
        icon="anchor"
        :active="compactOpen"
        @click="handleCompactList"
      />
      <IconButton :title="t('Open settings')" icon="sliders" @click="handleSettings" />
      <IconButton :title="t('Close')" icon="cross" @click="handleClose" />
    </div>
    <div
      class="mm-scrollbar flex min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain p-2.5 [&>*]:shrink-0"
      :inert="savingExclusions"
    >
      <section class="flex flex-col gap-1.5 rounded-mm-medium bg-mm-subtle p-2">
        <div class="flex items-center justify-between gap-2">
          <h3 class="truncate text-mm-label" :title="tracked[0]?.displayName">
            {{
              tracked.length === 1
                ? tracked[0].displayName
                : tracked.length
                  ? t('{n} active templates', { n: tracked.length })
                  : t('No active templates')
            }}
          </h3>
          <strong v-if="overallProgress.totalRequired" class="text-mm-heading tabular-nums"
            >{{ overallProgress.percentage }}%</strong
          >
          <BaseButton
            variant="secondary"
            compact
            class="shrink-0"
            :disabled="savingExclusions"
            @click="handleUpdateStats"
          >
            {{ t('Update Stats') }}
          </BaseButton>
        </div>
        <template v-if="overallProgress.totalRequired">
          <ProgressBar :percentage="overallProgress.percentage" />
          <p class="mm-caption">
            {{
              t('{done} / {total} pixels painted', {
                done: overallProgress.totalPainted.toLocaleString(),
                total: overallProgress.totalRequired.toLocaleString(),
              })
            }}
            <span v-if="preferences.includeWrongPixels && overallProgress.totalWrong"
              >({{ t('{n} wrong', { n: overallProgress.totalWrong.toLocaleString() }) }})</span
            >
            · {{ t('{n} left', { n: overallProgress.remaining.toLocaleString() }) }}
          </p>
        </template>
        <p v-else-if="overallProgress.excludedCount" class="mm-caption">
          {{ t('All colors excluded from progress') }}
        </p>
      </section>
      <section class="flex flex-col items-start gap-0.5 border-b border-mm-line pb-2">
        <h3 class="text-mm-label">{{ t('Progress and crosshairs') }}</h3>
        <p class="mm-caption">
          {{
            t(
              'Visibility and highlights change immediately. Apply saves progress exclusions without closing.'
            )
          }}
        </p>
        <Checkbox
          id="bm-include-wrong-progress"
          v-model="includeWrongPixels"
          :disabled="savingIncludeWrong"
        >
          {{ t('Include wrong pixels in progress') }}
        </Checkbox>
        <Checkbox id="bm-enhance-wrong" v-model="enhanceWrongColors" :disabled="savingEnhanceWrong">
          {{ t('Show crosshairs on wrong pixels') }}
        </Checkbox>
        <BaseButton variant="secondary" compact @click="disableAllEnhanced">{{
          t('Disable all Enhanced')
        }}</BaseButton>
        <p class="mm-caption mt-1">
          {{
            t(
              settingsStore.showLeftOnColor
                ? 'Palette counts are on. Change them in Settings.'
                : 'Palette counts are off. Change them in Settings.'
            )
          }}
        </p>
      </section>
      <div class="grid grid-cols-2 gap-2">
        <BaseButton
          variant="toggle"
          compact
          :active="!showFullPalette"
          @click="showFullPalette = false"
          >{{ t('Used ({n})', { n: usedColors.length }) }}</BaseButton
        >
        <BaseButton
          variant="toggle"
          compact
          :active="showFullPalette"
          @click="showFullPalette = true"
          >{{ t('All colors ({n})', { n: colorData.length }) }}</BaseButton
        >
        <BaseInput
          v-model="searchQuery"
          :aria-label="t('Search colors')"
          :placeholder="t('Search colors...')"
          @keydown="$event.key !== 'Escape' && $event.stopPropagation()"
          @keyup.stop
        />
        <select
          v-model="sortMode"
          :aria-label="t('Sort colors')"
          :disabled="savingSort"
          class="mm-field min-w-0 px-2"
        >
          <option value="default">{{ t('Default') }}</option>
          <option value="name-asc">{{ t('Name (A-Z)') }}</option>
          <option value="name-desc">{{ t('Name (Z-A)') }}</option>
          <option value="premium">{{ t('Premium First') }}</option>
          <option value="enhanced">{{ t('Enhanced Only') }}</option>
          <option value="wrong-desc">{{ t('Most Wrong') }}</option>
          <option value="wrong-asc">{{ t('Least Wrong') }}</option>
          <option value="missing-desc">{{ t('Most Missing') }}</option>
          <option value="missing-asc">{{ t('Least Missing') }}</option>
          <option value="total-desc">{{ t('Most Total') }}</option>
          <option value="total-asc">{{ t('Least Total') }}</option>
          <option value="percentage-desc">{{ t('Highest %') }}</option>
          <option value="percentage-asc">{{ t('Lowest %') }}</option>
        </select>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-1">
        <span class="mm-caption">{{ t('{n} matches', { n: filteredColors.length }) }}</span>
        <div class="flex gap-1">
          <BaseButton
            variant="quiet"
            compact
            :disabled="!filteredColors.length"
            @click="setColorsEnabled(filteredColors, true)"
            >{{ t('Show matches') }}</BaseButton
          >
          <BaseButton
            variant="quiet"
            compact
            :disabled="!filteredColors.length"
            @click="setColorsEnabled(filteredColors, false)"
            >{{ t('Hide matches') }}</BaseButton
          >
        </div>
      </div>
      <div
        :class="
          viewMode === 'grid'
            ? 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,176px),1fr))] gap-2'
            : 'flex flex-col divide-y divide-mm-line'
        "
      >
        <ColorFilterItem
          v-for="color in filteredColors"
          :key="color.colorKey"
          :color="color"
          :list-view="viewMode === 'list'"
          @toggle-enabled="toggleColorEnabled(color.colorKey)"
          @toggle-enhanced="toggleColorEnhanced(color.colorKey)"
          @enhance-only="enhanceOnly(color.colorKey)"
          @toggle-excluded="toggleColorExcluded(color.colorKey)"
        />
        <p v-if="!filteredColors.length" class="mm-caption col-span-full py-2 text-center">
          {{ t('No matching colors') }}
        </p>
      </div>
    </div>
    <p
      v-if="exclusionError"
      role="alert"
      class="shrink-0 px-3 text-center text-mm-caption text-mm-error"
    >
      {{ t('Could not save progress exclusions. Try again or close to discard your changes.') }}
    </p>
    <div
      class="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-mm-line p-2 mm-landscape:py-1"
    >
      <span v-if="pendingExclusions && !exclusionError" class="mm-caption mr-auto">{{
        t('Unsaved exclusions')
      }}</span>
      <EditActions
        :busy="savingExclusions"
        @close="handleClose"
        @apply="handleApply(false)"
        @save="handleApply(true)"
      />
    </div>
  </ModalPanel>
</template>

<script setup>
import EditActions from '@/components/modals/EditActions.vue';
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
import { computed, ref, watch } from 'vue';
import ModalPanel from '@/components/modals/ModalPanel.vue';
import ColorFilterItem from '@/components/color-filter/ColorFilterItem.vue';
import Checkbox from '@/components/common/Checkbox.vue';
import ProgressBar from '@/components/common/ProgressBar.vue';
import BaseInput from '@/components/common/BaseInput.vue';
import BaseButton from '@/components/common/BaseButton.vue';
import { filterColors, useColorFilter } from '@/composables/features/useColorFilter.js';
import { useColorFilterStore } from '@/stores/colorFilterStore.js';
import { useTileRefresh } from '@/composables/rendering/useTileRefresh.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { useSettingsStore } from '@/stores/settingsStore.js';

import IconButton from '@/components/common/IconButton.vue';
import { useDisplayedTemplates } from '@/composables/features/useDisplayedTemplates.js';

// Props
const props = defineProps({
  compactOpen: Boolean,
  modelValue: {
    type: Boolean,
    default: false,
  },
});

// Emits
const emit = defineEmits(['update:modelValue', 'toggle-compact-list', 'open-settings']);

const settingsStore = useSettingsStore();
const preferences = useColorFilterStore();
const status = useStatusStore();
const { refreshTiles } = useTileRefresh();
const { tracked } = useDisplayedTemplates();
const showFullPalette = ref(false);
const {
  colorData,
  usedColors,
  enhanceOnly,
  overallProgress,
  toggleColorEnabled,
  toggleColorEnhanced,
  setColorsEnabled,
  disableAllEnhanced,
} = useColorFilter();

const searchQuery = ref('');

// Native inputs change before storage replies. Keep that tentative value local so a
// rejected write resets the input without changing progress or the rendered board.
function filterControl(read, save) {
  const draft = ref();
  const saving = computed(() => draft.value !== undefined);
  const value = computed({
    get: () => draft.value ?? read(),
    set: async (next) => {
      if (saving.value) return;
      draft.value = next;
      try {
        await save(next);
      } catch {
        status.handleDisplayError('Could not save color filter preferences.');
      } finally {
        draft.value = undefined;
      }
    },
  });
  return [value, saving];
}

const [sortMode, savingSort] = filterControl(
  () => preferences.sortMode,
  preferences.updateSortMode
);
const [viewMode, savingView] = filterControl(
  () => preferences.viewMode,
  preferences.updateViewMode
);
const [includeWrongPixels, savingIncludeWrong] = filterControl(
  () => preferences.includeWrongPixels,
  preferences.updateIncludeWrongPixels
);
const [enhanceWrongColors, savingEnhanceWrong] = filterControl(
  () => settingsStore.enhanceWrongColors,
  async (value) => {
    await settingsStore.updateEnhanceWrongColors(value);
    refreshTiles({ overlayOnly: true });
  }
);

// Visibility and highlights are live. Exclusions wait for Apply, Save or a statistics refresh.
const pendingExclusions = ref(null);
const savingExclusions = computed(() => preferences.savingExclusions);
const exclusionError = ref(false);
const filteredColors = computed(() => {
  const excluded = pendingExclusions.value ?? preferences.excludedColors;
  const colors = showFullPalette.value ? colorData.value : usedColors.value;
  return filterColors(colors.filter(tools.inView), searchQuery.value, sortMode.value).map(
    (color) => ({
      ...color,
      isExcluded: excluded.includes(color.colorKey),
    })
  );
});

watch(
  () => props.modelValue,
  () => {
    pendingExclusions.value = null;
    exclusionError.value = false;
    searchQuery.value = '';
    showFullPalette.value = !usedColors.value.length;
  }
);

function toggleColorExcluded(key) {
  exclusionError.value = false;
  const colors = new Set(pendingExclusions.value ?? preferences.excludedColors);
  if (!colors.delete(key)) colors.add(key);
  pendingExclusions.value = [...colors];
  status.handleDisplayStatus('Select Apply to save progress exclusions.');
}

async function applyExclusions() {
  if (savingExclusions.value) return false;
  if (!pendingExclusions.value) return true;
  exclusionError.value = false;
  if (!(await preferences.updateExcludedColors(pendingExclusions.value))) {
    exclusionError.value = true;
    return false;
  }
  pendingExclusions.value = null;
  status.handleDisplayStatus('Progress exclusions saved.');
  return true;
}

async function handleApply(close) {
  if (!(await applyExclusions())) return;
  refreshTiles({ overlayOnly: true, change: 'progress' });
  if (close) handleClose();
}

function toggleView() {
  viewMode.value = viewMode.value === 'grid' ? 'list' : 'grid';
}

function handleClose() {
  if (!savingExclusions.value) emit('update:modelValue', false);
}

async function handleUpdateStats() {
  if (!(await applyExclusions())) return;
  status.handleDisplayStatus(
    refreshTiles() ? 'Refreshing visible tile statistics…' : 'Statistics update as map tiles load.'
  );
}

function handleCompactList() {
  emit('toggle-compact-list');
}

function handleSettings() {
  emit('open-settings');
}
</script>
