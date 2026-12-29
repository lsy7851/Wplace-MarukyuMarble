<template>
  <BaseModal
    :model-value="isOpen"
    :close-on-esc="!saving"
    :show-close="!saving"
    :mobile-mode="mobileMode"
    title="Settings"
    @close="handleCancel"
  >
    <div
      class="flex flex-col gap-4 divide-y divide-mm-line text-mm-body [&>section]:pb-4"
      :inert="saving"
    >
      <section class="flex flex-col items-start">
        <h3 class="mb-2 text-mm-heading">Work</h3>
        <Checkbox id="bm-show-left-on-color" v-model="tempSettings.showLeftOnColor"
          >Show remaining pixels on the Wplace palette</Checkbox
        >
        <p class="mm-caption mb-2 pl-[26px]">
          Hold X and click a Wplace color to highlight only that color.
        </p>
        <Checkbox id="bm-smart-detection" v-model="tempSettings.smartDetectionEnabled"
          >Focus on a single visible template</Checkbox
        >
        <p class="mm-caption mb-2 pl-[26px]">
          Progress, colors and pixel locations follow the only active template in view. Otherwise,
          they cover all active templates.
        </p>
        <Checkbox id="bm-mini-tracker-enabled" v-model="tempSettings.miniTrackerEnabled"
          >Show progress on the Work tab and logo</Checkbox
        >
        <Checkbox id="bm-top-bar-enabled" v-model="tempSettings.topBarEnabled"
          >Show progress at the top of the map</Checkbox
        >
        <Checkbox id="bm-collapse-min" v-model="tempSettings.collapseMinEnabled"
          >Hide progress numbers when minimized</Checkbox
        >
      </section>
      <section>
        <h3 class="mb-2 text-mm-heading">Layout</h3>
        <Checkbox id="bm-mobile-mode" v-model="tempSettings.mobileMode">Mobile mode</Checkbox>
        <p class="mm-caption mb-2 pl-[26px]">Use larger touch targets and narrower dialogs.</p>
        <div class="grid grid-cols-2 gap-x-2 text-mm-label">
          <Checkbox
            v-for="item in visibilityItems"
            :key="item.key"
            :model-value="tempSettings[item.key]"
            @update:model-value="updateVisibility(item.key, $event)"
          >
            {{ item.label }}
          </Checkbox>
        </div>
        <h4 class="mt-3 mb-2 text-mm-label">Drag mode</h4>
        <div class="flex gap-1 rounded-mm-medium bg-mm-subtle p-1">
          <BaseButton
            variant="toggle"
            :active="tempSettings.dragMode"
            @click="tempSettings.dragMode = true"
            >Full Overlay</BaseButton
          >
          <BaseButton
            variant="toggle"
            :active="!tempSettings.dragMode"
            @click="tempSettings.dragMode = false"
            >Drag Bar Only</BaseButton
          >
        </div>
        <h4 class="mt-3 mb-2 text-mm-label">Navigation method</h4>
        <div class="flex gap-1 rounded-mm-medium bg-mm-subtle p-1">
          <BaseButton
            variant="toggle"
            :active="tempSettings.navigationMethod === 'flyto'"
            @click="tempSettings.navigationMethod = 'flyto'"
            >FlyTo</BaseButton
          >
          <BaseButton
            variant="toggle"
            :active="tempSettings.navigationMethod === 'openurl'"
            @click="tempSettings.navigationMethod = 'openurl'"
            >OpenURL</BaseButton
          >
        </div>
      </section>
      <section class="flex flex-col gap-3">
        <h3 class="text-mm-heading">Crosshairs</h3>
        <div
          role="group"
          aria-label="Crosshair shape"
          class="flex gap-1 rounded-mm-medium bg-mm-subtle p-1"
        >
          <BaseButton
            v-for="(label, shape) in shapeLabels"
            :key="shape"
            variant="toggle"
            compact
            :active="tempSettings.crosshairShape === shape"
            @click="tempSettings.crosshairShape = shape"
            >{{ label }}</BaseButton
          >
        </div>
        <CrosshairPreview
          :shape="tempSettings.crosshairShape"
          :border="tempSettings.crosshairBorder"
          :color="tempSettings.crosshairColor"
          :enhanced-size="tempSettings.crosshairEnhancedSize"
        />
        <CrosshairColorSection v-model="tempSettings.crosshairColor" />
        <CrosshairAlphaSection v-model="tempSettings.crosshairColor" />
        <div class="flex flex-col items-start">
          <Checkbox id="bm-crosshair-border" v-model="tempSettings.crosshairBorder"
            >Show corner borders</Checkbox
          >
          <Checkbox id="bm-crosshair-over-art" v-model="tempSettings.crosshairOverArt"
            >Show crosshairs over painted pixels</Checkbox
          >
          <Checkbox id="bm-crosshair-size" v-model="tempSettings.crosshairEnhancedSize"
            >Extend crosshair arms</Checkbox
          >
        </div>
        <label
          v-if="tempSettings.crosshairEnhancedSize"
          class="flex items-center gap-3 text-mm-label tabular-nums"
        >
          Radius
          <input
            v-model.number="tempSettings.crosshairRadius"
            class="mm-slider h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-mm-line"
            :max="CROSSHAIR_RADIUS.max"
            aria-label="Crosshair radius"
            :min="CROSSHAIR_RADIUS.min"
            type="range"
          />
          <span>{{ tempSettings.crosshairRadius }}px</span>
        </label>
      </section>
      <section>
        <h3 class="mb-2 text-mm-heading">Performance</h3>
        <label
          for="bm-template-render-mode"
          class="mb-2 block text-sm font-semibold text-mm-secondary"
        >
          Template Rendering
        </label>
        <select
          id="bm-template-render-mode"
          :value="tempSettings.templateRenderMode"
          aria-describedby="bm-template-render-help"
          class="mm-field px-2"
          @change="updateRenderMode($event.target.value)"
        >
          <option value="auto">Automatic</option>
          <option value="independent">Independent tiles only</option>
          <option value="composite">Composite only</option>
        </select>
        <p id="bm-template-render-help" class="mt-2 text-xs leading-snug text-mm-secondary">
          <template v-if="tempSettings.templateRenderMode === 'independent'">
            Keep every visible template tile separate from the board. Large views can use a lot of
            memory.
          </template>
          <template v-else-if="tempSettings.templateRenderMode === 'composite'">
            Draw templates into local copies of the board tiles. Your renderer and tile limit are
            saved for later.
          </template>
          <template v-else>
            Keep tiles separate up to the limit below. Draw extra tiles into local copies of the
            board.
          </template>
        </p>
        <label for="bm-template-renderer" class="mt-3 mb-2 block text-mm-label text-mm-secondary">
          Independent renderer
        </label>
        <select
          id="bm-template-renderer"
          v-model="tempSettings.templateRenderer"
          :disabled="tempSettings.templateRenderMode === 'composite'"
          aria-describedby="bm-template-renderer-help"
          class="mm-field px-2"
        >
          <option value="canvas">Canvas 2D (A)</option>
          <option value="webgl">WebGL 2 (C)</option>
        </select>
        <p id="bm-template-renderer-help" class="mt-2 text-xs leading-snug text-mm-secondary">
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
          <label for="bm-canvas-tile-limit" class="text-mm-label text-mm-secondary">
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
            class="mm-field max-w-20 px-2"
          />
        </div>
        <p
          v-if="invalidLimit"
          id="bm-tile-limit-error"
          role="alert"
          class="mt-2 text-xs text-mm-error"
        >
          Enter a whole number from {{ CANVAS_TILE_LIMIT.min }} to {{ CANVAS_TILE_LIMIT.max }}.
        </p>

        <h4 class="mt-4 mb-1 text-mm-label">Tile Cache</h4>
        <p class="mm-caption mb-2">
          Reuse processed tiles when revisiting areas. Canvas changes are detected automatically.
        </p>
        <div id="bm-cache-toggle" class="flex gap-1 rounded-mm-medium bg-mm-subtle p-1">
          <BaseButton
            variant="toggle"
            :active="!tempSettings.smartCacheEnabled"
            @click="tempSettings.smartCacheEnabled = false"
            >OFF</BaseButton
          >
          <BaseButton
            variant="toggle"
            :active="tempSettings.smartCacheEnabled"
            @click="tempSettings.smartCacheEnabled = true"
            >ON</BaseButton
          >
        </div>
        <div id="bm-cache-stats" class="mm-caption my-2 font-mono">
          <div>
            Cache {{ cacheStats.enabled ? 'enabled' : 'disabled' }} · {{ cacheStats.size }}/{{
              cacheStats.maxSize
            }}
            tiles
          </div>
          <div>Session hits {{ cacheStats.hits }} · misses {{ cacheStats.misses }}</div>
        </div>
        <Checkbox id="bm-debug-logging" v-model="tempSettings.debugLoggingEnabled"
          >Log actions and tile processing times in the browser console</Checkbox
        >
      </section>
      <section>
        <h3 class="mb-2 text-mm-heading">Extension data</h3>
        <SkirkPreferences :disabled="hasChanges" @imported="onPreferencesImported" />
        <p class="mm-caption mb-2">
          Clearing data deletes your templates, favorites, color filters and synced settings.
        </p>
        <BaseButton
          id="bm-button-clear-storage"
          variant="secondary"
          class="text-mm-error! hover:bg-mm-error-bg!"
          @click="handleClearStorage"
          >Clear extension data</BaseButton
        >
        <p class="mm-caption mt-4">Marukyu Marble v{{ version }}</p>
      </section>
    </div>
    <template #footer>
      <BaseButton variant="secondary" :disabled="saving" @click="handleCancel">Cancel</BaseButton>
      <BaseButton
        variant="primary"
        :disabled="!hasChanges || invalidLimit || saving"
        @click="handleApply"
        >Apply Settings</BaseButton
      >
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
import BaseModal from '@/components/modals/BaseModal.vue';
import { chromeStorageCompat } from '@/utils/storageCompat.js';
import { useIndexedDB } from '@/composables/storage/useIndexedDB.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { version } from '@@/package.json';
import CrosshairPreview from '@/components/settings/CrosshairPreview.vue';
import CrosshairColorSection from '@/components/settings/CrosshairColorSection.vue';
import CrosshairAlphaSection from '@/components/settings/CrosshairAlphaSection.vue';
import SkirkPreferences from '@/components/settings/SkirkPreferences.vue';
import Checkbox from '@/components/common/Checkbox.vue';
import BaseButton from '@/components/common/BaseButton.vue';
import { useTileRefresh } from '@/composables/rendering/useTileRefresh.js';
import { useTileCache } from '@/composables/storage/useTileCache.js';
import { useSettingsStore } from '@/stores/settingsStore.js';
import {
  CANVAS_TILE_LIMIT,
  CROSSHAIR_RADIUS,
  isCanvasTileLimit,
} from '@/utils/renderingOptions.js';

const shapeLabels = { cross: 'Cross', diagonal: 'X shape', circle: 'Circle' };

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
const emit = defineEmits(['update:modelValue']);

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
const statusStore = useStatusStore();
const handleClearStorage = async () => {
  if (
    !confirm(
      'Clear all Marukyu Marble data? This deletes your templates, synced settings, color filters and favorites. This cannot be undone.'
    )
  )
    return;
  saving.value = true;
  try {
    // Wplace and other userscripts share the origin's localStorage and sessionStorage.
    // Only the dedicated template database and our extension storage belong to us.
    await useIndexedDB().clearLibrary();
    await Promise.all([chromeStorageCompat.sync.clear(), chromeStorageCompat.local.clear()]);
    window.location.reload();
  } catch (error) {
    saving.value = false;
    alert('Could not clear extension data.');
    statusStore.handleDisplayError('Failed to clear storage: ' + error.message);
  }
};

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

watch(isOpen, (open) => {
  if (open) {
    originalSettings.value = settingsStore.getCurrentSettings();
    tempSettings.value = JSON.parse(JSON.stringify(originalSettings.value));
  }
});

const changes = computed(() =>
  Object.entries(tempSettings.value).filter(
    ([key, value]) => JSON.stringify(value) !== JSON.stringify(originalSettings.value[key])
  )
);
const hasChanges = computed(() => changes.value.length > 0);
const invalidLimit = computed(() => !isCanvasTileLimit(tempSettings.value.canvasTileLimit));

function updateRenderMode(mode) {
  // A disabled input must never strand the dialog with an invalid draft.
  if (invalidLimit.value)
    tempSettings.value.canvasTileLimit = originalSettings.value.canvasTileLimit;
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
