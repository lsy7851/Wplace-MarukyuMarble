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
import { computed, ref } from 'vue';
import { filterColors, useColorFilter } from '@/composables/features/useColorFilter.js';
import { useSettingsStore } from '@/stores/settingsStore.js';

// Props
const props = defineProps({
  minimized: Boolean,
});

const emit = defineEmits([ 'request-maximize' ]);

// Use color filter composable
const colorFilter = useColorFilter();

// Settings store
const settingsStore = useSettingsStore();

// Visibility from store
const searchQuery = ref('');
const sortMode = computed({
  get: () => settingsStore.templateColorSort,
  set: settingsStore.updateTemplateColorSort,
});
const filteredColors = computed(() => filterColors(colorFilter.usedColors.value, searchQuery.value, sortMode.value));

const showColorMenu = computed(() => settingsStore.showColorMenu);

// Mobile mode from store
const mobileMode = computed(() => settingsStore.mobileMode);

// Handle button click when minimized
function onMinimizedButtonClick() {
  emit('request-maximize');
}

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
  if (event.isPrimary && event.currentTarget.hasPointerCapture(event.pointerId) && resizeHeight.value !== null) {
    settingsStore.updateColorMenuHeight(resizeHeight.value);
    resizeHeight.value = null;
  }
}

// Toggle all visible colors
function toggleAllColors() {
  colorFilter.setColorsEnabled(filteredColors.value, filteredColors.value.every(color => color.isDisabled));
}

// Handle color item click (toggle enabled/disabled)
function onColorClick(colorKey, event) {
  // Don't toggle if clicking on checkbox
  if (event.target.type === 'checkbox') return;
  colorFilter.toggleColorEnabled(colorKey);
}

// Handle enhanced checkbox change
function onEnhancedChange(colorKey) {
  colorFilter.toggleColorEnhanced(colorKey);
}
</script>

<template>
  <!-- Minimized state: show only icon button -->
  <button
    v-if="minimized && showColorMenu"
    id="bm-color-filter-btn-minimized"
    class="w-14 h-9.5 text-[20px] flex items-center justify-center bg-linear-to-br from-mm-blue to-mm-blue-dark border-none rounded-lg cursor-pointer transition-all duration-200 ease-in-out mx-auto mt-1 hover:from-mm-blue-light hover:to-mm-blue"
    title="Expand color menu"
    @click="onMinimizedButtonClick">
    🎨
  </button>

  <!-- Normal state: show full menu -->
  <div
    v-if="!minimized && showColorMenu"
    id="bm-color-menu"
    class="bg-white/5 border border-white/10 mt-2 mm-short:mt-1 mm-short:py-2"
    :class="mobileMode ? 'p-[8px] rounded-[6px]' : 'p-3 rounded-lg'">
    <!-- Toolbar: Search, Sort, Toggle All -->
    <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center" :class="mobileMode ? 'gap-1 mb-1' : 'gap-1.5 mb-1.5'">
      <div>
        <input
          id="bm-color-search"
          v-model="searchQuery"
          autocomplete="off"
          class="w-full min-w-0 border border-white/20 rounded bg-white/10 text-white"
          :class="mobileMode ? 'py-[6px] px-[8px] text-[10px] min-h-[32px]' : 'py-1 px-2 text-[11px]'"
          placeholder="🔍 Search colors..."
          type="text"
          @keydown.stop
          @keyup.stop
          @keypress.stop />
      </div>
      <div>
        <select
          id="bm-color-sort"
          v-model="sortMode"
          class="w-full min-w-0 border border-white/20 rounded bg-white/10 text-white [&>option]:bg-[#2a2a2a] [&>option]:text-white"
          :class="mobileMode ? 'py-[6px] px-[4px] text-[10px] min-h-[32px]' : 'py-1 px-1.5 text-[11px]'">
          <option value="default">Default</option>
          <option value="premium">Premium 💧</option>
          <option value="wrong-desc">Most Wrong</option>
          <option value="missing-desc">Most Missing</option>
          <option value="missing-asc">Less Missing</option>
          <option value="painted-desc">Most Painted</option>
          <option value="painted-asc">Less Painted</option>
          <option value="enhanced">Enhanced Only</option>
          <option value="name-asc">Name A-Z</option>
          <option value="name-desc">Name Z-A</option>
        </select>
      </div>
      <div>
        <button
          id="bm-color-toggle-all"
          class="border border-white/20 rounded bg-white/10 text-white cursor-pointer whitespace-nowrap hover:bg-white/20"
          :class="mobileMode ? 'py-[6px] px-[10px] text-[10px] min-h-[32px]' : 'py-1 px-2 text-[11px]'"
          title="Enable/Disable All Colors"
          @click="toggleAllColors">
          ⚡
        </button>
      </div>
    </div>

    <!-- Color List -->
    <div
      id="bm-color-list" data-no-drag
      ref="colorListRef"
      :style="{ maxHeight: listHeight }"
      class="flex flex-col overflow-y-auto [@media(750px<height<=800px)]:max-h-25 [@media(max-height:750px)]:max-h-16 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.3)_transparent]"
      :class="mobileMode ? 'gap-[2px] max-h-[120px]' : 'gap-0.75 max-h-35'">
      <div
        v-for="color in filteredColors"
        :key="color.colorKey"
        class="flex shrink-0 items-center border border-white/10 bg-white/5 leading-[1.3] transition-all duration-200 cursor-pointer hover:bg-white/10"
        :class="[
          mobileMode
            ? 'py-[4px] px-[6px] gap-[4px] text-[10px] min-h-[24px] rounded-[3px]'
            : 'py-1.5 px-2 gap-1.5 text-[11px] min-h-7 rounded',
          color.isDisabled && 'opacity-50',
        ]"
        @click="onColorClick(color.colorKey, $event)">

        <!-- Enhanced checkbox -->
        <input
          :aria-label="`Enhance ${color.colorInfo.name}`"
          :checked="color.isEnhanced"
          class="cursor-pointer accent-yellow-400 shrink-0"
          :class="mobileMode ? 'size-[14px]' : 'size-4'"
          title="Enhanced mode (priority rendering)"
          type="checkbox"
          @change.stop="onEnhancedChange(color.colorKey)" />

        <!-- Color swatch -->
        <div
          :style="{ background: `rgb(${color.colorInfo.rgb.join(',')})` }"
          class="rounded-sm border border-white/20 shrink-0"
          :class="mobileMode ? 'size-[14px]' : 'size-4'">
        </div>

        <!-- Color info -->
        <div
          class="min-w-0 flex flex-1 flex-wrap items-center"
          :class="mobileMode ? 'gap-[3px] text-[9px] [&>span:last-child]:text-[8px]' : 'gap-1'">
          <span class="text-white font-medium" :class="{ 'text-[10px]': mobileMode }">{{ color.colorInfo.name }}</span>
          <span class="text-[#888]">
            {{ formatNumber(color.stats.painted) }} / {{ formatNumber(color.stats.totalRequired) }}
          </span>
          <span class="text-[#888]">({{ color.stats.percentage }}%)</span>
          <span class="text-mm-orange-light font-bold">{{ formatNumber(color.stats.needsCrosshair) }}</span>
          <PalettePicker :color="color" class="ml-auto" />
        </div>
      </div>

      <!-- No colors message -->
      <p
        v-if="filteredColors.length === 0"
        class="text-[#888] text-center"
        :class="mobileMode ? 'my-[4px] text-[9px]' : 'my-2 text-[10px]'">
        {{ searchQuery ? 'No colors match your search' : 'No template colors available' }}
      </p>
    </div>

    <!-- Resize Handle -->
    <div
      id="bm-color-menu-resize-handle" data-no-drag
      class="bg-white/5 touch-none select-none cursor-ns-resize rounded-b-md flex items-center justify-center transition-colors duration-200 hover:bg-white/10"
      :class="mobileMode ? 'h-[12px] mt-[2px]' : 'h-2 mt-1'"
      @pointerdown.prevent="onResizeStart"
      @pointermove="onResizeMove"
      @pointerup="onResizeEnd"
      @lostpointercapture="$event.isPrimary && (resizeHeight = null)">
      <div class="bg-white/30 rounded-sm" :class="mobileMode ? 'w-[40px] h-[4px]' : 'w-7.5 h-0.75'"></div>
    </div>
  </div>
</template>
