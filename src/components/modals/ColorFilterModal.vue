<template>
  <ModalPanel
    id="bm-color-filter-overlay"
    :open="modelValue"
    aria-label="Template Color Filter"
    :class="mobileMode ? 'w-[350px] text-xs' : 'w-[670px]'"
    class="before:absolute before:inset-0 before:rounded-[20px] before:pointer-events-none before:bg-[linear-gradient(135deg,rgba(59,130,246,0.1),rgba(16,185,129,0.05))] bg-mm-bg-darkest rounded-[20px] border border-mm-bg-border shadow-[0_25px_50px_-12px_rgba(0,0,0,0.7),0_0_0_1px_rgba(255,255,255,0.05)] backdrop-blur-lg">
    <!-- Header -->
    <div
      data-drag-handle
      :inert="savingExclusions"
      class="flex flex-col touch-none px-5 pt-4 pb-3 max-[520px]:px-3 max-[520px]:py-2 mm-landscape:py-2 border-b border-mm-bg-border bg-linear-to-br from-mm-bg-dark to-mm-bg-medium relative z-1 cursor-move select-none shrink-0">
      <!-- Drag Bar -->
      <div
        class="bg-linear-to-r from-mm-bg-muted via-mm-bg-light to-mm-bg-muted rounded h-1.5 cursor-grab w-full mb-2 opacity-80 transition-opacity duration-200 ease-in-out hover:opacity-100"></div>

      <!-- Title Container -->
      <div class="flex flex-wrap items-center justify-center gap-3 max-[520px]:gap-2 w-full">
        <h2
          class="m-0 text-[1.5em] max-[520px]:text-lg mm-landscape:text-lg font-bold font-[Inter,-apple-system,BlinkMacSystemFont,sans-serif] text-center flex-1 basis-60 pointer-events-none tracking-tight bg-linear-to-br from-mm-text-primary to-mm-text-muted bg-clip-text [-webkit-background-clip:text] [-webkit-text-fill-color:transparent]">
          Template Color Filter</h2>
        <div class="flex gap-3 max-[520px]:gap-2">
          <button
            :title="`Switch to ${viewMode === 'list' ? 'Grid' : 'List'} view`"
            :disabled="savingView"
            :class="headerButtonClasses"
            @click="toggleView">
            {{ viewMode === 'grid' ? '📋' : '⊞' }}
          </button>
          <button
            :class="[headerButtonClasses, compactOpen && 'ring-2 ring-mm-blue']"
            :aria-pressed="compactOpen"
            title="Toggle Compact Color List"
            @click="handleCompactList">
            📌
          </button>
          <button
            :class="headerButtonClasses"
            aria-label="Open settings"
            @click="handleSettings">
            <span v-html="settingsIcon"></span>
          </button>
          <button
            class="bg-linear-to-br from-mm-error to-mm-error-dark border border-mm-error/30 text-white font-semibold w-9 h-9 rounded-xl cursor-pointer text-base flex items-center justify-center transition-all duration-200 ease-in-out relative overflow-hidden hover:-translate-y-px hover:scale-105 hover:shadow-[0_6px_20px_rgba(239,68,68,0.4)]"
            aria-label="Close"
            @click="handleClose">
            ✕
          </button>
        </div>
      </div>
    </div>

    <!-- Content -->
    <div :inert="savingExclusions" class="mm-scrollbar p-5 max-[520px]:p-3 overflow-y-auto overscroll-contain relative z-1 max-h-[72dvh] min-h-0">
      <!-- Progress Summary -->
      <div
        class="bg-linear-to-br from-mm-bg-dark to-mm-bg-darkest border border-mm-bg-border rounded-2xl p-5 mb-6 text-mm-text-primary text-center relative overflow-hidden">
        <!-- Background Pattern -->
        <div
          class="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(59,130,246,0.1),transparent_50%),radial-gradient(circle_at_80%_80%,rgba(16,185,129,0.08),transparent_50%)] pointer-events-none"></div>

        <!-- Content -->
        <div class="relative z-1">
          <!-- Title with percentage -->
          <div class="text-[1.2em] font-bold mb-3 text-mm-text-primary">
            <span class="mr-2">📊</span>
            <span
              class="bg-linear-to-br from-mm-blue-light to-emerald-400 bg-clip-text [-webkit-background-clip:text] [-webkit-text-fill-color:transparent]">
                Template Progress: {{ overallProgress.percentage }}%
              </span>
          </div>

          <!-- Pixels painted info -->
          <div class="text-[0.95em] text-mm-text-muted mb-4 leading-relaxed">
            {{ overallProgress.totalPainted.toLocaleString() }} / {{ overallProgress.totalRequired.toLocaleString() }} pixels
            painted
            <span v-if="preferences.includeWrongPixels && overallProgress.totalWrong > 0" class="text-mm-text-secondary">
                (includes {{ overallProgress.totalWrong.toLocaleString() }} wrong)
              </span>
          </div>

          <!-- Progress Bar -->
          <ProgressBar :percentage="overallProgress.percentage" />

          <!-- Pixels Remaining -->
          <div class="text-[0.85em] text-mm-warning mt-3 font-semibold [text-shadow:0_1px_2px_rgba(0,0,0,0.5)]">
            {{ overallProgress.remaining.toLocaleString() }} Pixels Remaining
          </div>
        </div>
      </div>

      <!-- Include Wrong Color Pixels -->
      <div
        class="flex items-center gap-3 px-4 py-3 bg-linear-to-br from-mm-bg-dark to-mm-bg-darkest rounded-xl border border-mm-bg-border mb-6">
        <Checkbox
          id="bm-include-wrong-progress"
          v-model="includeWrongPixels"
          :disabled="savingIncludeWrong"
          size="lg">
          <span class="text-mm-text-primary text-[0.95em] font-medium flex-1 tracking-tight">
            Include Wrong Color Pixels in Progress
          </span>
        </Checkbox>
      </div>

      <!-- Instructions -->
      <p
        class="m-0 mb-5 px-4 py-3 bg-linear-to-br from-mm-blue/10 to-mm-success/5 border border-mm-blue/20 rounded-xl text-[0.9em] text-mm-text-muted text-center font-medium leading-relaxed">
        Click color name to toggle visibility. Use checkboxes for enhanced mode or progress exclusion.
      </p>

      <!-- Enhanced Mode Section -->
      <div class="bg-white/5 border border-white/10 rounded-lg p-3 mb-4">
        <div class="text-[0.95em] font-semibold text-mm-text-muted mb-2.5 text-center">
          🎯 Enhanced Mode Settings
          <span class="block mt-[2px] text-[0.8em] text-white/60">Larger crosshair for selected colors</span>
        </div>
        <div class="flex gap-2 mb-2">
          <BaseButton
            variant="bulk-enable"
            class="flex-1"
            @click="setColorsEnabled(colorData, true)">
            Enable All
          </BaseButton>
          <BaseButton
            variant="bulk-danger"
            class="flex-1"
            @click="setColorsEnabled(colorData, false)">
            Disable All
          </BaseButton>
        </div>
        <BaseButton
          variant="bulk-disable"
          class="w-full"
          @click="disableAllEnhanced">
          Disable all Enhanced
        </BaseButton>
        <div class="flex items-center gap-2 mt-2 p-2 bg-white/5 rounded-md">
          <Checkbox
            id="bm-enhance-wrong"
            v-model="enhanceWrongColors"
            :disabled="savingEnhanceWrong"
            accent-color="accent-mm-warning-accent">
            <span class="text-mm-text-primary text-[0.85em] font-medium flex-1">
              Enhance Wrong Colors (Crosshair)
            </span>
          </Checkbox>
        </div>
      </div>

      <!-- Search -->
      <div class="mb-4">
        <BaseInput
          v-model="searchQuery"
          placeholder="Search colors..." />
      </div>

      <!-- Filter/Sort -->
      <div class="flex items-center gap-3 mb-5">
        <label class="text-[0.95em] font-semibold text-mm-text-muted whitespace-nowrap">Sort by:</label>
        <select
          v-model="sortMode"
          :disabled="savingSort"
          class="min-w-0 flex-1 h-10 px-3 py-2 rounded-[10px] border border-mm-bg-border bg-mm-bg-dark text-mm-text-primary text-[0.9em] cursor-pointer outline-none transition-all duration-200 ease-in-out hover:border-mm-bg-muted focus:border-mm-blue focus:shadow-[0_0_0_3px_rgba(59,130,246,0.2)]">
          <option value="default">Default</option>
          <option value="name-asc">Name (A-Z)</option>
          <option value="name-desc">Name (Z-A)</option>
          <option value="premium">Premium First</option>
          <option value="enhanced">Enhanced Only</option>
          <option value="wrong-desc">Most Wrong</option>
          <option value="wrong-asc">Least Wrong</option>
          <option value="missing-desc">Most Missing</option>
          <option value="missing-asc">Least Missing</option>
          <option value="total-desc">Most Total</option>
          <option value="total-asc">Least Total</option>
          <option value="percentage-desc">Highest %</option>
          <option value="percentage-asc">Lowest %</option>
        </select>
      </div>

      <!-- Colors Display -->
      <div>
        <!-- Grid View -->
        <div
          v-if="viewMode === 'grid'"
          :class="[
            mobileMode ? 'gap-1.5' : 'gap-2',
          ]"
          class="grid mb-5 grid-cols-[repeat(auto-fill,minmax(min(100%,124px),1fr))]">
          <ColorFilterItem
            v-for="color in filteredColors"
            :key="color.colorKey"
            :color="color"
            @toggle-enabled="toggleColorEnabled(color.colorKey)"
            @toggle-enhanced="toggleColorEnhanced(color.colorKey)"
            @toggle-excluded="toggleColorExcluded(color.colorKey)" />
        </div>

        <!-- List View -->
        <div
          v-else
          class="@container flex flex-col gap-2.5">
          <ColorFilterItem
            v-for="color in filteredColors"
            :key="color.colorKey"
            :color="color"
            list-view
            @toggle-enabled="toggleColorEnabled(color.colorKey)"
            @toggle-enhanced="toggleColorEnhanced(color.colorKey)"
            @toggle-excluded="toggleColorExcluded(color.colorKey)" />
        </div>
      </div>
    </div>

    <!-- Footer -->
    <p v-if="exclusionError" role="alert" class="shrink-0 px-3 text-center text-sm text-red-300">
      Could not save progress exclusions. Try again or close to discard your changes.
    </p>
    <div
      class="flex shrink-0 gap-3 justify-center items-center px-5 py-4 max-[520px]:gap-2 max-[520px]:p-3 mm-landscape:py-2 border-t border-mm-bg-border bg-linear-to-br from-mm-bg-dark to-mm-bg-medium relative z-1">
      <button
        :disabled="savingExclusions"
        :class="footerButtonClasses"
        class="border-mm-success-dark from-mm-success to-mm-success-dark hover:shadow-[0_8px_25px_rgba(16,185,129,0.4)] hover:from-mm-success-dark hover:to-mm-success-darker"
        @click="handleUpdateStats">
        🔄 Update Stats
      </button>
      <button
        :disabled="savingExclusions"
        :class="footerButtonClasses"
        class="border-mm-blue-dark from-mm-blue to-mm-blue-dark hover:shadow-[0_8px_25px_rgba(59,130,246,0.4)] hover:from-mm-blue-dark hover:to-mm-blue-darker"
        @click="handleApply">
        🎯 Apply Colors
      </button>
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

const headerButtonClasses = 'bg-linear-to-br from-mm-bg-muted to-mm-bg-border border border-mm-bg-light text-mm-text-muted w-9 h-9 rounded-xl cursor-pointer text-base flex items-center justify-center transition-all duration-200 ease-in-out relative overflow-hidden hover:-translate-y-px hover:scale-105 hover:from-mm-bg-light hover:to-mm-bg-muted hover:shadow-[0_6px_20px_rgba(71,85,105,0.3)]';
const footerButtonClasses = [
  'inline-flex items-center justify-center h-10 px-4.5 min-w-30 rounded-xl border text-[0.9em] font-semibold whitespace-nowrap cursor-pointer transition-all duration-200 ease-in-out relative overflow-hidden bg-linear-to-br text-white hover:-translate-y-0.5',
  'before:absolute before:inset-0 before:rounded-[12px] before:bg-[linear-gradient(135deg,rgba(255,255,255,0.1),rgba(255,255,255,0.05))] before:opacity-0 before:transition-opacity before:duration-200 before:ease-[ease] hover:before:opacity-100',
  'max-[520px]:min-w-0 max-[520px]:flex-1 max-[520px]:px-1 max-[520px]:h-9 max-[520px]:text-[13px]',
];

// Props
const props = defineProps({
  compactOpen: Boolean,
  modelValue: {
    type: Boolean,
    default: false,
  },
});

// Emits
const emit = defineEmits([ 'update:modelValue', 'toggle-compact-list', 'open-settings' ]);

// Settings icon SVG
const settingsIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M12 1v6m0 6v6m-6-6h6m6 0h-6M4.93 4.93l4.24 4.24m5.66 5.66l4.24 4.24M4.93 19.07l4.24-4.24m5.66-5.66l4.24-4.24"></path></svg>`;

const settingsStore = useSettingsStore();
const preferences = useColorFilterStore();
const status = useStatusStore();
const { refreshTiles } = useTileRefresh();
const mobileMode = computed(() => settingsStore.mobileMode);
const {
  colorData,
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
    set: async next => {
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

const [sortMode, savingSort] = filterControl(() => preferences.sortMode, preferences.updateSortMode);
const [viewMode, savingView] = filterControl(() => preferences.viewMode, preferences.updateViewMode);
const [includeWrongPixels, savingIncludeWrong] = filterControl(
  () => preferences.includeWrongPixels, preferences.updateIncludeWrongPixels
);
const [enhanceWrongColors, savingEnhanceWrong] = filterControl(
  () => settingsStore.enhanceWrongColors,
  async value => {
    await settingsStore.updateEnhanceWrongColors(value);
    refreshTiles({ overlayOnly: true });
  }
);

// Progress exclusions are staged until Apply Colors or Update Stats.
const pendingExclusions = ref(null);
const savingExclusions = computed(() => preferences.savingExclusions);
const exclusionError = ref(false);
const filteredColors = computed(() => {
  const excluded = pendingExclusions.value ?? preferences.excludedColors;
  return filterColors(colorData.value, searchQuery.value, sortMode.value).map(color => ({
    ...color,
    isExcluded: excluded.includes(color.colorKey),
  }));
});

watch(() => props.modelValue, () => {
  pendingExclusions.value = null;
  exclusionError.value = false;
  searchQuery.value = '';
});

function toggleColorExcluded(key) {
  exclusionError.value = false;
  const colors = new Set(pendingExclusions.value ?? preferences.excludedColors);
  if (!colors.delete(key)) colors.add(key);
  pendingExclusions.value = [...colors];
  status.handleDisplayStatus('Select Apply Colors or Update Stats to save progress exclusions.');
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

async function handleApply() {
  if (!(await applyExclusions())) return;
  refreshTiles({ overlayOnly: true, change: 'progress' });
  handleClose();
}

function toggleView() {
  viewMode.value = viewMode.value === 'grid' ? 'list' : 'grid';
}

function handleClose() {
  emit('update:modelValue', false);
}

async function handleUpdateStats() {
  if (!(await applyExclusions())) return;
  status.handleDisplayStatus(refreshTiles()
    ? 'Refreshing visible tile statistics…'
    : 'Statistics update as map tiles load.');
}

function handleCompactList() {
  emit('toggle-compact-list');
}

function handleSettings() {
  emit('open-settings');
}
</script>
