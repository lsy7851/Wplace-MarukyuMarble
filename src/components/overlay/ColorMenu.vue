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
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useColorFilter } from '@/composables/features/useColorFilter.js';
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
const showColorMenu = computed(() => settingsStore.showColorMenu);

// Mobile mode from store
const mobileMode = computed(() => settingsStore.mobileMode);

// Handle button click when minimized
function onMinimizedButtonClick() {
  emit('request-maximize');
}

// Resize state
const colorListRef = ref(null);
const isResizing = ref(false);
const startY = ref(0);
const startHeight = ref(0);

// Auto-update interval
let autoUpdateInterval = null;

// Helper to format numbers with locale
function formatNumber(num) {
  return num.toLocaleString();
}

// Resize handlers
function onResizeStart(event) {
  isResizing.value = true;
  startY.value = event.clientY || event.touches?.[0]?.clientY || 0;
  startHeight.value = colorListRef.value?.offsetHeight || settingsStore.colorMenuHeight;

  document.body.style.cursor = 'ns-resize';
  document.body.style.userSelect = 'none';

  event.preventDefault();
  event.stopPropagation();
}

function onResizeMove(event) {
  if (!isResizing.value || !colorListRef.value) return;

  const clientY = event.clientY || event.touches?.[0]?.clientY || 0;
  const delta = clientY - startY.value;
  const newHeight = Math.max(60, Math.min(400, startHeight.value + delta));

  colorListRef.value.style.maxHeight = `${newHeight}px`;

  event.preventDefault();
  event.stopPropagation();
}

function onResizeEnd() {
  if (!isResizing.value) return;

  isResizing.value = false;
  document.body.style.cursor = '';
  document.body.style.userSelect = '';

  // Save height to store
  if (colorListRef.value) {
    const currentHeight = colorListRef.value.offsetHeight;
    settingsStore.updateColorMenuHeight(currentHeight);
  }
}

// Toggle all visible colors
function toggleAllColors() {
  // Check if all filtered colors are disabled
  const allDisabled = colorFilter.filteredColors.value.every(c => c.isDisabled);

  if (allDisabled) {
    colorFilter.enableAllColors();
  } else {
    colorFilter.disableAllColors();
  }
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

// Apply saved height from store
function applySavedHeight() {
  if (colorListRef.value && settingsStore.colorMenuHeight) {
    colorListRef.value.style.maxHeight = `${settingsStore.colorMenuHeight}px`;
  }
}

// Start auto-update for statistics
function startAutoUpdate() {
  if (autoUpdateInterval) clearInterval(autoUpdateInterval);

  // Trigger reactivity update every 5 seconds
  // Note: pixelStats in useColorFilter is already computed and reactive
  // This interval is kept for legacy compatibility
  autoUpdateInterval = setInterval(() => {
    // Force a slight state change to trigger any stale watchers
    // The computed properties should handle this automatically
  }, 5000);
}

onMounted(() => {
  applySavedHeight();
  startAutoUpdate();

  // Add document-level event listeners for resize
  document.addEventListener('mousemove', onResizeMove);
  document.addEventListener('mouseup', onResizeEnd);
  document.addEventListener('touchmove', onResizeMove, { passive: false });
  document.addEventListener('touchend', onResizeEnd);
});

onUnmounted(() => {
  if (autoUpdateInterval) {
    clearInterval(autoUpdateInterval);
  }

  // Remove document-level event listeners
  document.removeEventListener('mousemove', onResizeMove);
  document.removeEventListener('mouseup', onResizeEnd);
  document.removeEventListener('touchmove', onResizeMove);
  document.removeEventListener('touchend', onResizeEnd);
});
</script>

<template>
  <!-- Minimized state: show only icon button -->
  <button
    v-if="minimized && showColorMenu"
    id="bm-color-filter-btn-minimized"
    class="w-14 h-9.5 text-[20px] flex items-center justify-center bg-linear-to-br from-mm-blue to-mm-blue-dark border-none rounded-lg cursor-pointer transition-all duration-200 ease-in-out mx-auto mt-1 hover:from-mm-blue-light hover:to-mm-blue hover:scale-105"
    title="Color Filter"
    @click="onMinimizedButtonClick">
    🎨
  </button>

  <!-- Normal state: show full menu -->
  <div
    v-if="!minimized && showColorMenu"
    id="bm-color-menu"
    class="bg-white/5 border border-white/10 mt-2"
    :class="mobileMode ? 'p-[8px] rounded-[6px]' : 'p-3 rounded-lg'">
    <!-- Toolbar: Search, Sort, Toggle All -->
    <div class="flex items-center" :class="mobileMode ? 'flex-wrap gap-[4px] mb-[4px]' : 'gap-1.5 mb-1.5'">
      <div>
        <input
          id="bm-color-search"
          v-model="colorFilter.searchQuery.value"
          autocomplete="off"
          class="flex-1 min-w-0 border border-white/20 rounded bg-white/10 text-white"
          :class="mobileMode ? 'py-[6px] px-[8px] text-[10px] max-w-[100px] min-h-[32px]' : 'py-1 px-2 text-[11px] max-w-30'"
          placeholder="🔍 Search colors..."
          type="text"
          @keydown.stop
          @keyup.stop
          @keypress.stop />
      </div>
      <div>
        <select
          id="bm-color-sort"
          v-model="colorFilter.sortMode.value"
          class="flex-1 border border-white/20 rounded bg-white/10 text-white [&>option]:bg-[#2a2a2a] [&>option]:text-white"
          :class="mobileMode ? 'py-[6px] px-[4px] text-[10px] min-w-[70px] min-h-[32px]' : 'py-1 px-1.5 text-[11px] min-w-20'">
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
      id="bm-color-list"
      ref="colorListRef"
      class="flex flex-col overflow-y-auto [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.3)_transparent]"
      :class="mobileMode ? 'gap-[2px] max-h-[120px]' : 'gap-0.75 max-h-35'">
      <div
        v-for="color in colorFilter.filteredColors.value"
        :key="color.colorKey"
        class="flex items-center border border-white/10 bg-white/5 leading-[1.3] transition-all duration-200 cursor-pointer hover:bg-white/10"
        :class="[
          mobileMode
            ? 'py-[4px] px-[6px] gap-[4px] text-[10px] min-h-[24px] rounded-[3px]'
            : 'py-1.5 px-2 gap-1.5 text-[11px] min-h-7 rounded',
          color.isDisabled && 'opacity-50',
        ]"
        @click="onColorClick(color.colorKey, $event)">

        <!-- Enhanced checkbox -->
        <input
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
          class="flex-1 overflow-hidden min-w-0 flex items-center whitespace-nowrap"
          :class="mobileMode ? 'gap-[3px] text-[9px] [&>span:last-child]:text-[8px]' : 'gap-1'">
          <span class="text-white font-medium" :class="{ 'text-[10px]': mobileMode }">{{ color.colorInfo.name }}</span>
          <span class="text-[#888]">
            {{ formatNumber(color.stats.painted) }} / {{ formatNumber(color.stats.totalRequired) }}
          </span>
          <span class="text-[#888]">({{ color.stats.percentage }}%)</span>
          <span class="text-mm-orange-light font-bold">{{ formatNumber(color.stats.needsCrosshair) }}</span>
          <span v-if="!color.colorInfo.free" class="text-[10px] opacity-70 ml-auto">💧</span>
        </div>
      </div>

      <!-- No colors message -->
      <p
        v-if="colorFilter.filteredColors.value.length === 0"
        class="text-[#888] text-center"
        :class="mobileMode ? 'my-[4px] text-[9px]' : 'my-2 text-[10px]'">
        {{ colorFilter.searchQuery.value ? 'No colors match your search' : 'No template colors available' }}
      </p>
    </div>

    <!-- Resize Handle -->
    <div
      id="bm-color-menu-resize-handle"
      class="bg-white/5 cursor-ns-resize rounded-b-md flex items-center justify-center transition-colors duration-200 hover:bg-white/10"
      :class="mobileMode ? 'h-[12px] mt-[2px]' : 'h-2 mt-1'"
      @mousedown="onResizeStart"
      @touchstart.prevent="onResizeStart">
      <div class="bg-white/30 rounded-sm" :class="mobileMode ? 'w-[40px] h-[4px]' : 'w-7.5 h-0.75'"></div>
    </div>
  </div>
</template>
