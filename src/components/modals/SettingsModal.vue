<template>
  <BaseModal
    :model-value="isOpen"
    :close-on-backdrop="false"
    :close-on-esc="!saving"
    :show-close="!saving"
    :mobile-mode="mobileMode"
    title="Settings"
    @close="handleCancel">
    <!-- Scrollable Content -->
    <div class="pr-1" :inert="saving">
      <SkirkPreferences :disabled="hasChanges" @imported="onPreferencesImported" />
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
            :model-value="tempSettings[item.key]"
            @update:model-value="updateVisibility(item.key, $event)">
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
      <Transition
        enter-active-class="transition-all duration-300 ease-[ease-out]"
        leave-active-class="transition-all duration-300 ease-[cubic-bezier(1,0.5,0.8,1)]"
        enter-from-class="-translate-y-[10px] opacity-0"
        leave-to-class="-translate-y-[10px] opacity-0">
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
          Choose how to open favorites and other map locations.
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

      <div class="mb-4 rounded-xl border border-mm-bg-border bg-linear-to-br from-mm-bg-dark to-mm-bg-darkest p-4">
        <h3 class="mb-2 text-sm font-semibold text-mm-text-muted">Debug Console Logging</h3>
        <Checkbox id="bm-debug-logging" v-model="tempSettings.debugLoggingEnabled">
          <span class="text-[13px] text-mm-text-muted">Log tile processing times in the browser console</span>
        </Checkbox>
      </div>
      <div class="mb-4 rounded-xl border border-mm-bg-border bg-linear-to-br from-mm-bg-dark to-mm-bg-darkest p-4">
        <h3 class="mb-2 text-sm font-semibold text-mm-text-muted">Smart Template Detection</h3>
        <Checkbox id="bm-smart-detection" v-model="tempSettings.smartDetectionEnabled">
          <span class="text-[13px] text-mm-text-muted">Focus on a single visible template</span>
        </Checkbox>
        <p class="mt-2 text-xs text-mm-text-secondary">Progress, colors, pixel locations and screenshots follow the visible template. Otherwise, progress covers all enabled templates.</p>
      </div>
      <section class="mb-4 rounded-xl border border-mm-bg-border bg-linear-to-br from-mm-bg-dark to-mm-bg-darkest p-4">
        <label for="bm-template-render-mode" class="mb-2 block text-sm font-semibold text-mm-text-muted">
          Template Rendering
        </label>
        <select
          id="bm-template-render-mode"
          :value="tempSettings.templateRenderMode"
          aria-describedby="bm-template-render-help"
          class="w-full min-w-0 cursor-pointer rounded-md border border-mm-bg-muted bg-mm-bg-darkest px-2 py-2 text-[13px] text-mm-text-primary focus:border-mm-blue"
          @change="updateRenderMode($event.target.value)">
          <option value="auto">Automatic</option>
          <option value="independent">Independent tiles only</option>
          <option value="composite">Composite only</option>
        </select>
        <p id="bm-template-render-help" class="mt-2 text-xs leading-snug text-mm-text-secondary">
          <template v-if="tempSettings.templateRenderMode === 'independent'">
            Keep every visible template tile separate from the board. Large views can use a lot of memory.
          </template>
          <template v-else-if="tempSettings.templateRenderMode === 'composite'">
            Draw templates into local copies of the board tiles. Your renderer and tile limit are saved for later.
          </template>
          <template v-else>
            Keep tiles separate up to the limit below. Draw extra tiles into local copies of the board.
          </template>
        </p>
        <label for="bm-template-renderer" class="mt-3 mb-2 block text-[13px] text-mm-text-muted">
          Independent renderer
        </label>
        <select
          id="bm-template-renderer"
          v-model="tempSettings.templateRenderer"
          :disabled="tempSettings.templateRenderMode === 'composite'"
          aria-describedby="bm-template-renderer-help"
          class="w-full min-w-0 cursor-pointer rounded-md border border-mm-bg-muted bg-mm-bg-darkest px-2 py-2 text-[13px] text-mm-text-primary focus:border-mm-blue disabled:cursor-default disabled:opacity-50">
          <option value="canvas">Canvas 2D (A)</option>
          <option value="webgl">WebGL 2 (C)</option>
        </select>
        <p id="bm-template-renderer-help" class="mt-2 text-xs leading-snug text-mm-text-secondary">
          <template v-if="tempSettings.templateRenderMode === 'composite'">
            Choose Automatic or Independent tiles only to use this renderer.
          </template>
          <template v-else-if="tempSettings.templateRenderer === 'webgl'">
            Share one GPU layer to save memory. Unsupported tiles and devices use Canvas 2D.
          </template>
          <template v-else>
            Use a canvas per tile for a faster first view of simple templates.
          </template>
        </p>
        <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
          <label for="bm-canvas-tile-limit" class="text-[13px] text-mm-text-muted">
            Independent tile limit ({{ CANVAS_TILE_LIMIT.min }}–{{ CANVAS_TILE_LIMIT.max }})
          </label>
          <input
            id="bm-canvas-tile-limit"
            v-model.number="tempSettings.canvasTileLimit"
            type="number"
            inputmode="numeric"
            required
            step="1"
            :min="CANVAS_TILE_LIMIT.min"
            :max="CANVAS_TILE_LIMIT.max"
            :disabled="tempSettings.templateRenderMode !== 'auto'"
            :aria-invalid="invalidLimit"
            :aria-describedby="invalidLimit ? 'bm-tile-limit-error' : undefined"
            class="w-20 rounded-md border border-mm-bg-muted bg-mm-bg-darkest px-2 py-1.5 text-sm text-mm-text-primary focus:border-mm-blue disabled:opacity-50 aria-invalid:border-red-300" />
        </div>
        <p v-if="invalidLimit" id="bm-tile-limit-error" role="alert" class="mt-2 text-xs text-red-300">
          Enter a whole number from {{ CANVAS_TILE_LIMIT.min }} to {{ CANVAS_TILE_LIMIT.max }}.
        </p>
      </section>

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
        <BaseButton variant="secondary" :disabled="saving" @click="handleCancel">Cancel</BaseButton>
        <BaseButton variant="success" :disabled="!hasChanges || invalidLimit || saving" @click="handleApply">Apply Settings</BaseButton>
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
import SkirkPreferences from '@/components/settings/SkirkPreferences.vue';
import Checkbox from '@/components/common/Checkbox.vue';
import BaseButton from '@/components/common/BaseButton.vue';
import { useTileRefresh } from '@/composables/rendering/useTileRefresh.js';
import { useTileCache } from '@/composables/storage/useTileCache.js';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { CANVAS_TILE_LIMIT, isCanvasTileLimit } from '@/utils/renderingOptions.js';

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
const saving = ref(false);

// Original settings when modal opened (for change detection and Cancel restoration)
const originalSettings = ref({});

const visibilityItems = [
  { key: 'showInformationHeader', label: 'Information Header' },
  { key: 'showTemplateHeader', label: 'Template Header' },
  { key: 'showUsername', label: 'Username' },
  { key: 'showDroplets', label: 'Droplets' },
  { key: 'showNextLevel', label: 'Next Level' },
  { key: 'showFullCharge', label: 'Full Charge' },
  { key: 'showColorMenu', label: 'Color Menu' },
];

function updateVisibility(key, visible) {
  tempSettings.value[key] = visible;
  settingsStore[key] = visible;
}

watch(isOpen, open => {
  if (open) {
    originalSettings.value = settingsStore.getCurrentSettings();
    tempSettings.value = JSON.parse(JSON.stringify(originalSettings.value));
  }
});

const changes = computed(() => Object.entries(tempSettings.value).filter(([key, value]) =>
  JSON.stringify(value) !== JSON.stringify(originalSettings.value[key])));
const hasChanges = computed(() => changes.value.length > 0);
const invalidLimit = computed(() => !isCanvasTileLimit(tempSettings.value.canvasTileLimit));

function updateRenderMode(mode) {
  // A disabled input must never strand the dialog with an invalid draft.
  if (invalidLimit.value) tempSettings.value.canvasTileLimit = originalSettings.value.canvasTileLimit;
  tempSettings.value.templateRenderMode = mode;
}

function onPreferencesImported() {
  refreshTiles({ overlayOnly: true });
  isOpen.value = false;
}

function handleCancel() {
  if (saving.value) return;
  if (hasChanges.value && !confirm('Discard changes? Any unsaved settings will be lost.')) return;
  for (const { key } of visibilityItems) {
    if (tempSettings.value[key] !== originalSettings.value[key]) {
      settingsStore[key] = originalSettings.value[key];
    }
  }
  isOpen.value = false;
}

async function handleApply() {
  if (saving.value || !hasChanges.value || invalidLimit.value) return;
  saving.value = true;
  try {
    const renderingChanged = changes.value.some(([key]) => key.startsWith('crosshair'));
    await settingsStore.applySettings(Object.fromEntries(changes.value));
    if (renderingChanged) refreshTiles({ overlayOnly: true, change: 'crosshair' });
    isOpen.value = false;
  } catch {
    alert('Failed to apply settings. Please try again.');
  } finally {
    saving.value = false;
  }
}
</script>
