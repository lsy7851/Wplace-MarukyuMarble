<template>
  <BaseModal
    v-model="isOpen"
    :close-on-backdrop="false"
    :close-on-esc="true"
    :mobile-mode="mobileMode"
    title="Settings"
    @close="handleCancel">
    <!-- Scrollable Content -->
    <div class="pr-1">
      <!-- Instructions -->
      <p class="m-0 mb-5 text-sm text-mm-text-secondary text-center font-medium leading-[1.4]">
        Select the crosshair color that appears on highlighted template pixels:
      </p>

      <!-- Current Color Preview -->
      <div class="bg-linear-to-br from-mm-bg-dark to-mm-bg-darkest border border-mm-bg-border rounded-xl p-4 mb-5 text-center">
        <div class="text-sm mb-3 text-mm-text-muted font-semibold">Current Color:</div>
        <div class="flex justify-center">
          <CrosshairPreview
            :border="tempSettings.crosshairBorder"
            :color="tempSettings.crosshairColor"
            :enhanced-size="tempSettings.crosshairEnhancedSize" />
        </div>
      </div>

      <!-- Crosshair Color Selection -->
      <CrosshairColorSection v-model="tempSettings.crosshairColor" />

      <!-- Crosshair Alpha -->
      <CrosshairAlphaSection v-model="tempSettings.crosshairColor" />

      <!-- Border Options -->
      <div class="bg-linear-to-br from-mm-bg-dark to-mm-bg-darkest border border-mm-bg-border rounded-xl p-4 mb-4">
        <div class="text-sm font-semibold text-mm-text-muted mb-2">Corner Borders:</div>
        <div class="text-xs text-mm-text-secondary mb-3 leading-[1.4]">
          Add subtle borders around corner pixels of the crosshair
        </div>
        <Checkbox id="bm-crosshair-border" v-model="tempSettings.crosshairBorder">
          <span class="text-mm-text-muted font-semibold text-[13px]">{{
              tempSettings.crosshairBorder ? 'Enabled' : 'Disabled'
            }}</span>
        </Checkbox>
      </div>

      <!-- Overlay Elements Visibility -->
      <div class="bg-linear-to-br from-mm-bg-dark to-mm-bg-darkest border border-mm-bg-border rounded-xl p-4 mb-4">
        <div class="text-sm font-semibold text-mm-text-muted mb-2">Overlay Elements Visibility:</div>
        <div class="grid grid-cols-2 gap-2">
          <Checkbox
            v-for="item in visibilityItems"
            :key="item.key"
            v-model="item.visible"
            @change="updateVisibility(item.key, item.visible)">
            <span class="text-mm-text-secondary text-[10px]">{{ item.label }}</span>
          </Checkbox>
        </div>
      </div>

      <!-- Crosshair Size -->
      <div class="bg-linear-to-br from-mm-bg-dark to-mm-bg-darkest border border-mm-bg-border rounded-xl p-4 mb-4">
        <div class="text-sm font-semibold text-mm-text-muted mb-2">Crosshair Size:</div>
        <div class="text-xs text-mm-text-secondary mb-3 leading-[1.4]">
          Extend crosshair arms beyond the target pixel
        </div>
        <Checkbox id="bm-crosshair-size" v-model="tempSettings.crosshairEnhancedSize">
          <span class="text-mm-text-muted font-semibold text-[13px]">{{
              tempSettings.crosshairEnhancedSize ? 'Enabled' : 'Disabled'
            }}</span>
        </Checkbox>
      </div>

      <!-- Crosshair Radius (conditional) -->
      <Transition name="slide-fade">
        <div v-if="tempSettings.crosshairEnhancedSize" class="bg-mm-blue/5 border border-mm-blue/20 rounded-xl p-4 mb-4">
          <div class="text-sm font-semibold text-mm-text-muted mb-2">Crosshair Radius:</div>
          <div class="text-xs text-mm-text-secondary mb-3 leading-[1.4]">
            Control how far the crosshair extends from the center pixel
          </div>
          <div class="flex items-center gap-3">
            <input
              v-model.number="tempSettings.crosshairRadius"
              class="mm-slider min-w-0 flex-1 h-1.5 rounded-sm outline-none appearance-none bg-linear-to-r from-mm-bg-muted to-mm-bg-light cursor-pointer"
              max="32"
              aria-label="Crosshair radius"
              min="12"
              type="range" />
            <div
              class="text-sm font-semibold text-mm-text-primary min-w-12.5 text-center bg-mm-bg-border px-3 py-1.5 rounded-md border border-mm-bg-muted">
              {{ tempSettings.crosshairRadius }}px
            </div>
          </div>
        </div>
      </Transition>

      <!-- Mini Progress Tracker -->
      <div class="bg-linear-to-br from-mm-bg-dark to-mm-bg-darkest border border-mm-bg-border rounded-xl p-4 mb-4">
        <div class="text-sm font-semibold text-mm-text-muted mb-2">Mini Progress Tracker:</div>
        <div class="text-xs text-mm-text-secondary mb-3 leading-[1.4]">
          Show a compact progress tracker below the Color Filter button.
        </div>
        <Checkbox id="bm-mini-tracker-enabled" v-model="tempSettings.miniTrackerEnabled">
          <span class="text-mm-text-muted font-semibold text-[13px]">{{
              tempSettings.miniTrackerEnabled ? 'Enabled' : 'Disabled'
            }}</span>
        </Checkbox>
      </div>

      <div class="mb-4 rounded-xl border border-mm-bg-border bg-linear-to-br from-mm-bg-dark to-mm-bg-darkest p-4">
        <h3 class="mb-2 text-sm font-semibold text-mm-text-muted">Top Progress Bar</h3>
        <Checkbox id="bm-top-bar-enabled" v-model="tempSettings.topBarEnabled">
          <span class="text-[13px] text-mm-text-muted">Show progress at the top of the map</span>
        </Checkbox>
      </div>

      <!-- Mobile Mode -->
      <div class="bg-linear-to-br from-mm-bg-dark to-mm-bg-darkest border border-mm-bg-border rounded-xl p-4 mb-4">
        <div class="text-sm font-semibold text-mm-text-muted mb-2">📱 Mobile Mode:</div>
        <div class="text-xs text-mm-text-secondary mb-3 leading-[1.4]">
          Enable ultra-compact UI for mobile devices. Makes Color Filter extremely compact for better mobile experience.
        </div>
        <Checkbox v-model="tempSettings.mobileMode">
          <span class="text-mm-text-muted font-semibold text-[13px]">{{ tempSettings.mobileMode ? 'Enabled' : 'Disabled' }}</span>
        </Checkbox>
      </div>

      <!-- Collapse Mini Template -->
      <div class="bg-linear-to-br from-mm-bg-dark to-mm-bg-darkest border border-mm-bg-border rounded-xl p-4 mb-4">
        <div class="text-sm font-semibold text-mm-text-muted mb-2">Hide Tracker When Minimized</div>
        <div class="text-xs text-mm-text-secondary mb-3 leading-[1.4]">
          Hide the mini tracker when the overlay is minimized.
        </div>
        <Checkbox id="bm-collapse-min" v-model="tempSettings.collapseMinEnabled">
          <span class="text-mm-text-muted font-semibold text-[13px]">{{
              tempSettings.collapseMinEnabled ? 'Enabled' : 'Disabled'
            }}</span>
        </Checkbox>
      </div>

      <!-- Navigation Method -->
      <div class="bg-linear-to-br from-mm-bg-dark to-mm-bg-darkest border border-mm-bg-border rounded-xl p-4 mb-4">
        <h3 class="text-sm font-semibold text-mm-text-muted mb-2 m-0">Navigation Method</h3>
        <p class="text-xs text-mm-text-secondary mb-3 leading-[1.4] m-0">
          Choose how to navigate when clicking search results and favorites
        </p>
        <div class="flex gap-2 p-1 bg-mm-bg-darkest rounded-lg border border-mm-bg-muted">
          <BaseButton variant="toggle" :active="tempSettings.navigationMethod === 'flyto'" @click="tempSettings.navigationMethod = 'flyto'">FlyTo</BaseButton>
          <BaseButton variant="toggle" :active="tempSettings.navigationMethod === 'openurl'" @click="tempSettings.navigationMethod = 'openurl'">OpenURL</BaseButton>
        </div>
      </div>

      <!-- Drag Mode -->
      <div class="bg-linear-to-br from-mm-bg-dark to-mm-bg-darkest border border-mm-bg-border rounded-xl p-4 mb-4">
        <div class="text-sm font-semibold text-mm-text-muted mb-2">Drag Mode:</div>
        <p class="text-xs text-mm-text-secondary mb-3 leading-[1.4] m-0">
          Choose how to drag the overlay: full overlay (easier on mobile) or drag bar only (classic mode).
        </p>
        <div class="flex gap-2 p-1 bg-mm-bg-darkest rounded-lg border border-mm-bg-muted">
          <BaseButton variant="toggle" :active="tempSettings.dragMode" @click="tempSettings.dragMode = true">Full Overlay</BaseButton>
          <BaseButton variant="toggle" :active="!tempSettings.dragMode" @click="tempSettings.dragMode = false">Drag Bar Only</BaseButton>
        </div>
      </div>

      <div class="mb-4 rounded-xl border border-mm-bg-border bg-linear-to-br from-mm-bg-dark to-mm-bg-darkest p-4">
        <h3 class="mb-2 text-sm font-semibold text-mm-text-muted">Wplace Palette</h3>
        <Checkbox id="bm-show-left-on-color" v-model="tempSettings.showLeftOnColor">
          <span class="text-[13px] font-semibold text-mm-text-muted">Show remaining pixels on colors</span>
        </Checkbox>
        <p class="mt-2 text-xs text-mm-text-secondary">Hold X and click a Wplace color to highlight only that color.</p>
      </div>

      <!-- Smart Tile Cache -->
      <div class="bg-linear-to-br from-mm-bg-dark to-mm-bg-darkest border border-mm-bg-border rounded-xl p-4 mb-4">
        <h3 class="text-sm font-semibold text-mm-text-muted mb-2 m-0">Tile Cache</h3>
        <p class="text-xs text-mm-text-secondary mb-3 leading-[1.4] m-0">
          Cache processed tiles to reduce lag when revisiting areas. Automatically detects canvas changes.
        </p>
        <div id="bm-cache-stats" class="mb-3 rounded-md bg-mm-bg-darkest px-3 py-2 font-mono text-xs text-mm-text-muted">
          <div>Cache {{ cacheStats.enabled ? 'enabled' : 'disabled' }} · {{ cacheStats.size }}/{{ cacheStats.maxSize }} tiles</div>
          <div>Session hits {{ cacheStats.hits }} · misses {{ cacheStats.misses }}</div>
        </div>
        <div id="bm-cache-toggle" class="flex gap-2 p-1 bg-mm-bg-darkest rounded-lg border border-mm-bg-muted">
          <BaseButton variant="toggle" :active="!tempSettings.smartCacheEnabled" @click="tempSettings.smartCacheEnabled = false">OFF</BaseButton>
          <BaseButton variant="toggle" :active="tempSettings.smartCacheEnabled" @click="tempSettings.smartCacheEnabled = true">ON</BaseButton>
        </div>
      </div>
    </div>

    <!-- Footer with action buttons -->
    <template #footer>
      <div class="flex flex-wrap justify-end gap-3 w-full">
        <BaseButton variant="secondary" @click="handleCancel">Cancel</BaseButton>
        <BaseButton variant="success" :disabled="!hasChanges" @click="handleApply">Apply Settings</BaseButton>
      </div>
    </template>
  </BaseModal>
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
import BaseModal from './BaseModal.vue';
import CrosshairPreview from '@/components/settings/CrosshairPreview.vue';
import CrosshairColorSection from '@/components/settings/CrosshairColorSection.vue';
import CrosshairAlphaSection from '@/components/settings/CrosshairAlphaSection.vue';
import Checkbox from '@/components/common/Checkbox.vue';
import BaseButton from '@/components/common/BaseButton.vue';
import { useTileRefresh } from '@/composables/rendering/useTileRefresh.js';
import { useTileCache } from '@/composables/storage/useTileCache.js';
import { useSettingsStore } from '@/stores/settingsStore.js';

// Props
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  mobileMode: {
    type: Boolean,
    default: false,
  },
});

// Emits
const emit = defineEmits([ 'update:modelValue' ]);

// Store
const settingsStore = useSettingsStore();
const { stats: cacheStats } = useTileCache();
const { refreshTiles } = useTileRefresh();

// Local state
const isOpen = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value),
});

// Temporary settings (not saved until Apply is clicked)
const tempSettings = ref({});

// Original settings when modal opened (for change detection and Cancel restoration)
const originalSettings = ref({});

// Visibility keys that should be applied immediately
const visibilityKeys = [
  'showInformationHeader',
  'showTemplateHeader',
  'showUsername',
  'showDroplets',
  'showNextLevel',
  'showFullCharge',
  'showColorMenu',
];

// Visibility items configuration (now using store-based state via tempSettings)
const visibilityItemsConfig = [
  { storeKey: 'showInformationHeader', label: 'Information Header', elementId: null },
  { storeKey: 'showTemplateHeader', label: 'Template Header', elementId: null },
  { storeKey: 'showUsername', label: 'Username', elementId: 'bm-user-name' },
  { storeKey: 'showDroplets', label: 'Droplets', elementId: 'bm-user-droplets' },
  { storeKey: 'showNextLevel', label: 'Next Level', elementId: 'bm-user-nextlevel' },
  { storeKey: 'showFullCharge', label: 'Full Charge', elementId: 'bm-user-fullcharge' },
  { storeKey: 'showColorMenu', label: 'Color Menu (Beta Test)', elementId: 'bm-color-menu' },
];

// Computed visibility items that sync with tempSettings
const visibilityItems = computed(() =>
  visibilityItemsConfig.map(item => ({
    key: item.storeKey,
    label: item.label,
    elementId: item.elementId,
    get visible() {
      return tempSettings.value[item.storeKey] ?? true;
    },
    set visible(value) {
      tempSettings.value[item.storeKey] = value;
    },
  })),
);

// Update visibility setting (applies immediately for visual feedback)
function updateVisibility(key, visible) {
  tempSettings.value[key] = visible;

  // Apply immediately to store for instant visual feedback
  if (visibilityKeys.includes(key) && settingsStore[key] !== undefined) {
    settingsStore[key] = visible;
  }
}

// Deep clone helper
function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

// Watch modal open/close to sync temp settings
watch(isOpen, (newVal) => {
  if (newVal) {
    // Modal opened - copy current settings to temp and save original for comparison
    const currentSettings = settingsStore.getCurrentSettings();
    tempSettings.value = deepClone(currentSettings);
    originalSettings.value = deepClone(currentSettings);
  }
});

// Check if settings have changed (compare with original, not current store)
const hasChanges = computed(() => {
  if (!tempSettings.value || Object.keys(tempSettings.value).length === 0) {
    return false;
  }

  return JSON.stringify(tempSettings.value) !== JSON.stringify(originalSettings.value);
});

/**
 * Restore original visibility settings (called on Cancel)
 */
function restoreVisibility() {
  for (const key of visibilityKeys) {
    if (originalSettings.value[key] !== undefined) {
      settingsStore[key] = originalSettings.value[key];
    }
  }
}

/**
 * Handle Cancel button
 */
function handleCancel() {
  if (hasChanges.value) {
    if (confirm('Discard changes? Any unsaved settings will be lost.')) {
      restoreVisibility();
      isOpen.value = false;
    }
  } else {
    restoreVisibility();
    isOpen.value = false;
  }
}

/**
 * Handle Apply button
 */
async function handleApply() {
  try {
    const renderingChanged = ['crosshairColor', 'crosshairBorder', 'crosshairEnhancedSize', 'crosshairRadius']
      .some(key => JSON.stringify(tempSettings.value[key]) !== JSON.stringify(originalSettings.value[key]));
    const saving = settingsStore.applySettings(tempSettings.value);
    if (renderingChanged) refreshTiles();
    await saving;
    isOpen.value = false;
  } catch {
    alert('Failed to apply settings. Please try again.');
  }
}
</script>

<style scoped>
.slide-fade-enter-active {
  transition: all 0.3s ease-out;
}

.slide-fade-leave-active {
  transition: all 0.3s cubic-bezier(1, 0.5, 0.8, 1);
}

.slide-fade-enter-from,
.slide-fade-leave-to {
  transform: translateY(-10px);
  opacity: 0;
}
</style>
