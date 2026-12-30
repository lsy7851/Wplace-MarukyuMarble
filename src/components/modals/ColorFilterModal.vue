<template>
  <ModalPanel
    id="bm-color-filter-overlay"
    :open="modelValue"
    :aria-label="t('Template Color Filter')"
    class="mm-panel h-[686px] mm-landscape:min-[560px]:w-[620px]!"
    :class="settingsStore.mobileMode ? 'w-mm-detail' : 'w-mm-dialog'"
    @escape="!savingExclusions && handleClose()"
  >
    <div
      data-drag-handle
      :inert="savingExclusions"
      class="flex shrink-0 cursor-grab touch-none items-center gap-1 border-b border-mm-line py-1.5 pr-2 pl-2.5 select-none mm-landscape:py-1 max-[359px]:gap-0"
    >
      <MarbleIcon name="palette" class="mr-1 size-5 text-mm-action max-[390px]:hidden" />
      <h2
        class="mr-auto min-w-0 text-mm-title max-[390px]:text-mm-heading max-[359px]:text-mm-label"
      >
        {{ t('Manage colors') }}
      </h2>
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
      class="mm-scrollbar flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-2.5 pt-2 max-[390px]:px-1.5 mm-landscape:gap-1 mm-landscape:pt-1"
      :inert="savingExclusions"
    >
      <details class="shrink-0 rounded-mm-medium bg-mm-subtle px-1">
        <DisclosureHeader class="gap-1.5 py-0.5">
          <span>{{ t('Progress and crosshairs') }}</span>
          <ProgressBar
            class="ml-1 flex-1"
            :percentage="overallProgress.percentage"
            variant="inline"
          />
          <strong class="text-mm-on-selected tabular-nums">
            {{ overallProgress.totalRequired ? overallProgress.percentage + '%' : '—' }}
          </strong>
        </DisclosureHeader>
        <div class="flex flex-col items-start gap-0.5 px-1 pb-2">
          <div class="flex w-full items-center justify-between gap-1.5">
            <h3 class="truncate text-mm-label" :title="tracked[0]?.displayName">
              {{
                tracked.length === 1
                  ? tracked[0].displayName
                  : tracked.length
                    ? t('{n} active templates', { n: tracked.length })
                    : t('No active templates')
              }}
            </h3>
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
          <p v-if="overallProgress.totalRequired" class="mm-caption">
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
          <p v-else-if="overallProgress.excludedCount" class="mm-caption">
            {{ t('All colors excluded from progress') }}
          </p>
          <Checkbox
            id="bm-include-wrong-progress"
            v-model="includeWrongPixels"
            :disabled="savingIncludeWrong"
          >
            {{ t('Include wrong pixels in progress') }}
          </Checkbox>
          <Checkbox
            id="bm-enhance-wrong"
            v-model="enhanceWrongColors"
            :disabled="savingEnhanceWrong"
          >
            {{ t('Show crosshairs on wrong pixels') }}
          </Checkbox>
          <p class="mm-caption">
            {{
              t(
                'Visibility and highlights change immediately. Apply saves progress exclusions without closing.'
              )
            }}
            {{
              t(
                settingsStore.showLeftOnColor
                  ? 'Palette counts are on. Change them in Settings.'
                  : 'Palette counts are off. Change them in Settings.'
              )
            }}
          </p>
        </div>
      </details>
      <div class="grid shrink-0 gap-2 mm-landscape:min-[560px]:grid-cols-[0.94fr_1.06fr]">
        <div
          class="grid grid-cols-3 gap-1 max-[390px]:grid-cols-[1fr_1fr_1.25fr]"
          role="group"
          :aria-label="t('Color filters')"
        >
          <BaseButton
            v-for="option in scopes"
            :key="option.key"
            variant="toggle"
            compact
            class="px-0! tabular-nums max-[390px]:text-mm-caption!"
            :active="scope === option.key"
            :aria-label="option.label"
            @click="chooseScope(option.key)"
            >{{ option.title }}</BaseButton
          >
        </div>
        <div class="flex min-w-0 items-center gap-1.5 max-[390px]:gap-1">
          <BaseInput
            ref="search"
            v-model="searchQuery"
            class="flex-1 [&>input:placeholder-shown]:pr-1!"
            variant="compact"
            :aria-label="t('Search colors')"
            :placeholder="t('Search colors...')"
            autocomplete="off"
            @keydown="$event.key !== 'Escape' && $event.stopPropagation()"
            @keyup.stop
          >
            <template #suffix>
              <IconButton
                v-if="searchQuery"
                :title="t('Clear search')"
                icon="cross"
                class="absolute top-1/2 right-0 -translate-y-1/2"
                @click="clearSearch"
              />
            </template>
          </BaseInput>
          <select
            v-model="sortMode"
            :aria-label="t('Sort colors')"
            :disabled="savingSort"
            class="mm-field min-h-(--mm-compact)! min-w-0 flex-1 px-1"
          >
            <option value="default">{{ t('Palette order') }}</option>
            <option value="missing-desc">{{ t('Most remaining') }}</option>
            <option value="missing-asc">{{ t('Least remaining') }}</option>
            <option value="wrong-desc">{{ t('Most Wrong') }}</option>
            <option value="wrong-asc">{{ t('Least Wrong') }}</option>
            <option value="name-asc">{{ t('Name (A-Z)') }}</option>
            <option value="name-desc">{{ t('Name (Z-A)') }}</option>
            <option value="premium">{{ t('Premium First') }}</option>
            <option value="total-desc">{{ t('Most Total') }}</option>
            <option value="total-asc">{{ t('Least Total') }}</option>
            <option value="percentage-desc">{{ t('Highest %') }}</option>
            <option value="percentage-asc">{{ t('Lowest %') }}</option>
          </select>
          <DisclosureHeader
            class="w-auto! min-w-(--mm-compact)! shrink-0 justify-center"
            :expanded="bulkOpen"
            :aria-label="t('Show or hide matching colors')"
            :title="t('Show or hide matching colors')"
            @click="bulkOpen = !bulkOpen"
          >
            <span class="max-[390px]:hidden mm-landscape:hidden">{{ t('Batch') }}</span>
          </DisclosureHeader>
        </div>
      </div>
      <div v-if="bulkOpen" class="flex shrink-0 items-center gap-1">
        <span class="mm-caption mr-auto">{{ t('{n} matches', { n: filteredColors.length }) }}</span>
        <BaseButton
          compact
          variant="secondary"
          class="px-1! text-mm-caption!"
          :disabled="!filteredColors.length"
          @click="setColorsEnabled(filteredColors, true)"
          >{{ t('Show matches') }}</BaseButton
        >
        <BaseButton
          compact
          variant="secondary"
          class="px-1! text-mm-caption!"
          :disabled="!filteredColors.length"
          @click="setColorsEnabled(filteredColors, false)"
          >{{ t('Hide matches') }}</BaseButton
        >
      </div>
      <div
        ref="results"
        id="mm-color-results"
        class="mm-scrollbar @container/colors grid min-h-32 flex-1 scroll-pt-7 content-start overflow-y-auto mm-landscape:flex-none mm-landscape:overflow-visible"
        :class="
          viewMode === 'grid'
            ? 'grid-cols-[repeat(auto-fill,minmax(min(100%,176px),1fr))] gap-2'
            : 'grid-cols-[minmax(0,1fr)_repeat(4,max(var(--mm-compact),10%))] gap-x-1 max-[390px]:gap-x-0.5'
        "
      >
        <div
          v-if="viewMode === 'list'"
          class="mm-caption sticky top-0 z-10 col-span-full grid grid-cols-subgrid items-center rounded-mm-small bg-mm-subtle py-1 text-center font-semibold"
        >
          <span class="truncate pl-1 text-left">{{ t('Color · left') }}</span>
          <span>{{ t('Show') }}</span>
          <span>{{ t('Mark') }}</span>
          <span>{{ t('Only') }}</span>
          <span>{{ t('Count') }}</span>
        </div>
        <component
          :is="viewMode === 'list' ? ColorFilterRow : ColorFilterItem"
          v-for="color in filteredColors"
          :key="color.colorKey"
          :color="color"
          @toggle-enabled="toggleColorEnabled(color.colorKey)"
          @toggle-enhanced="toggleColorEnhanced(color.colorKey, viewMode === 'list')"
          @enhance-only="enhanceOnly(color.colorKey)"
          @toggle-excluded="toggleColorExcluded(color.colorKey)"
        />
        <p v-if="!filteredColors.length" class="mm-caption col-span-full py-4 text-center">
          {{ t('No matching colors') }}
        </p>
      </div>
      <div class="flex shrink-0 items-center justify-between gap-1 pb-1">
        <span role="status" class="mm-caption" :class="{ 'text-mm-warning!': changedCount }">
          {{
            changedCount
              ? t('Pending count changes · {n}', { n: changedCount })
              : t('Marked {marked} · Hidden {hidden} · Excluded {excluded}', {
                  marked: highlighted.length,
                  hidden: hiddenCount,
                  excluded: excluded.size,
                })
          }}
        </span>
        <BaseButton
          compact
          variant="quiet"
          class="shrink-0 px-1! text-mm-caption!"
          :disabled="!highlighted.length"
          :aria-label="t('Clear all highlights')"
          @click="disableAllEnhanced"
          >{{ t('Clear marks') }}</BaseButton
        >
      </div>
    </div>
    <p
      v-if="exclusionError"
      role="alert"
      class="shrink-0 px-3 text-center text-mm-caption text-mm-error"
    >
      {{ t('Could not save progress exclusions. Try again or close to discard your changes.') }}
    </p>
    <div class="shrink-0 border-t border-mm-line p-2 mm-landscape:py-1">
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
import { computed, ref, useTemplateRef, watch } from 'vue';
import { useToolStore } from '@/stores/toolStore.js';
import EditActions from '@/components/modals/EditActions.vue';
import ColorFilterRow from '@/components/color-filter/ColorFilterRow.vue';
import DisclosureHeader from '@/components/common/DisclosureHeader.vue';
import MarbleIcon from '@/components/common/MarbleIcon.vue';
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
const tools = useToolStore();
const search = useTemplateRef('search');
const results = useTemplateRef('results');
const scope = ref('all');
const bulkOpen = ref(false);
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
  // Older profiles stored the highlighted filter as a sort order.
  () => (preferences.sortMode === 'enhanced' ? 'default' : preferences.sortMode),
  preferences.updateSortMode
);
const [viewMode, savingView] = filterControl(
  () => (preferences.viewMode === 'grid' ? 'grid' : 'list'),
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
const excluded = computed(() => new Set(pendingExclusions.value ?? preferences.excludedColors));
const changedCount = computed(() => {
  if (!pendingExclusions.value) return 0;
  const changes = new Set(preferences.excludedColors);
  for (const key of excluded.value) {
    if (!changes.delete(key)) changes.add(key);
  }
  return changes.size;
});
const highlighted = computed(() => colorData.value.filter((color) => color.isEnhanced));
const hiddenCount = computed(() => colorData.value.filter((color) => color.isDisabled).length);
function colorScope(key, title, label, entries) {
  // Respect the current workspace's finished, locked and selected-color filters.
  const colors = entries.filter(tools.inView);
  const count = { n: colors.length };
  return { key, title: t(title, count), label: t(label, count), colors };
}
const scopes = computed(() => [
  colorScope('all', 'All {n}', 'All colors ({n})', colorData.value),
  colorScope('used', 'Used {n}', 'Used ({n})', usedColors.value),
  colorScope('enhanced', 'Marked {n}', 'Highlighted colors ({n})', highlighted.value),
]);
const filteredColors = computed(() => {
  const { colors } = scopes.value.find((option) => option.key === scope.value);
  return filterColors(colors, searchQuery.value, sortMode.value).map((color) => ({
    ...color,
    isExcluded: excluded.value.has(color.colorKey),
    isSolo:
      highlighted.value.length === 1 &&
      color.isEnhanced &&
      !color.mixedEnhancement &&
      !color.isDisabled &&
      !color.mixedVisibility,
  }));
});

watch([scope, searchQuery, sortMode, viewMode], () => {
  if (results.value) results.value.scrollTop = 0;
});

function chooseScope(value) {
  scope.value = value;
  if (preferences.sortMode === 'enhanced' && value !== 'enhanced') sortMode.value = 'default';
}

function clearSearch() {
  searchQuery.value = '';
  search.value.focus();
}

watch(
  () => props.modelValue,
  () => {
    pendingExclusions.value = null;
    exclusionError.value = false;
    searchQuery.value = '';
    bulkOpen.value = false;
    scope.value =
      preferences.sortMode === 'enhanced' ? 'enhanced' : usedColors.value.length ? 'used' : 'all';
  }
);

function toggleColorExcluded(key) {
  exclusionError.value = false;
  const colors = new Set(excluded.value);
  if (!colors.delete(key)) colors.add(key);
  pendingExclusions.value = [...colors];
  if (!changedCount.value) pendingExclusions.value = null;
  else status.handleDisplayStatus('Select Apply to save progress exclusions.');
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
