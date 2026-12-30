<template>
  <BaseModal
    :model-value="isOpen"
    :close-on-esc="!saving"
    :show-close="!saving"
    :mobile-mode="mobileMode"
    :title="t('Settings')"
    @close="handleCancel"
  >
    <div
      class="flex flex-col gap-2.5 divide-y divide-mm-line text-mm-body [&>section]:pb-2.5"
      :inert="saving"
    >
      <label class="flex items-center justify-between gap-2 text-mm-label">
        {{ t('Language') }}
        <select id="bm-language" v-model="tempSettings.language" class="mm-field max-w-44 px-2">
          <option value="en" lang="en">English</option>
          <option value="ko" lang="ko">한국어</option>
        </select>
      </label>
      <section class="flex flex-col items-start">
        <h3 class="mb-2 text-mm-heading">{{ t('Work') }}</h3>
        <Checkbox id="bm-show-left-on-color" v-model="tempSettings.showLeftOnColor">{{
          t('Show remaining pixels on the Wplace palette')
        }}</Checkbox>
        <p v-if="tools.current.keys.highlight === 'KeyX'" class="mm-caption mb-2 pl-[26px]">
          {{ t('Hold X and click a Wplace color to highlight only that color.') }}
        </p>
        <Checkbox id="bm-smart-detection" v-model="tempSettings.smartDetectionEnabled">{{
          t('Focus on a single visible template')
        }}</Checkbox>
        <p class="mm-caption mb-2 pl-[26px]">
          {{
            t(
              'When only one active template is in view, Work shows its progress, colors and pixel counts. Correction always includes all active templates.'
            )
          }}
        </p>
        <Checkbox id="bm-mini-tracker-enabled" v-model="tempSettings.miniTrackerEnabled">{{
          t('Show progress on Work, Correction and the logo')
        }}</Checkbox>
        <Checkbox id="bm-top-bar-enabled" v-model="tempSettings.topBarEnabled">{{
          t('Show progress at the top of the map')
        }}</Checkbox>
        <Checkbox
          v-if="tempSettings.miniTrackerEnabled"
          id="bm-collapse-min"
          v-model="tempSettings.collapseMinEnabled"
          >{{ t('Hide progress numbers when minimized') }}</Checkbox
        >
      </section>
      <section>
        <h3 class="mb-2 text-mm-heading">{{ t('Layout') }}</h3>
        <Checkbox id="bm-mobile-mode" v-model="tempSettings.mobileMode">{{
          t('Mobile mode')
        }}</Checkbox>
        <p class="mm-caption mb-2 pl-[26px]">
          {{ t('Use larger touch targets and narrower dialogs.') }}
        </p>
        <div class="flex flex-col items-start">
          <Checkbox
            v-for="item in visibilityItems"
            :key="item.key"
            :model-value="tempSettings[item.key]"
            @update:model-value="updateVisibility(item.key, $event)"
          >
            {{ t(item.label) }}
          </Checkbox>
        </div>
        <h4 class="mt-3 mb-2 text-mm-label">{{ t('Drag mode') }}</h4>
        <div class="flex gap-1 rounded-mm-medium bg-mm-subtle p-1">
          <BaseButton
            variant="toggle"
            :active="tempSettings.dragMode"
            @click="tempSettings.dragMode = true"
            >{{ t('Full Overlay') }}</BaseButton
          >
          <BaseButton
            variant="toggle"
            :active="!tempSettings.dragMode"
            @click="tempSettings.dragMode = false"
            >{{ t('Drag Bar Only') }}</BaseButton
          >
        </div>
        <h4 class="mt-3 mb-2 text-mm-label">{{ t('Navigation method') }}</h4>
        <div class="flex gap-1 rounded-mm-medium bg-mm-subtle p-1">
          <BaseButton
            variant="toggle"
            :active="tempSettings.navigationMethod === 'flyto'"
            @click="tempSettings.navigationMethod = 'flyto'"
            >{{ t('FlyTo') }}</BaseButton
          >
          <BaseButton
            variant="toggle"
            :active="tempSettings.navigationMethod === 'openurl'"
            @click="tempSettings.navigationMethod = 'openurl'"
            >{{ t('OpenURL') }}</BaseButton
          >
        </div>
      </section>
      <section class="flex flex-col gap-2">
        <h3 class="text-mm-heading">{{ t('Crosshairs') }}</h3>
        <div
          role="group"
          :aria-label="t('Crosshair shape')"
          class="flex gap-1 rounded-mm-medium bg-mm-subtle p-1"
        >
          <BaseButton
            v-for="(label, shape) in shapeLabels"
            :key="shape"
            variant="toggle"
            compact
            :active="tempSettings.crosshairShape === shape"
            @click="tempSettings.crosshairShape = shape"
            >{{ t(label) }}</BaseButton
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
          <Checkbox id="bm-crosshair-border" v-model="tempSettings.crosshairBorder">{{
            t('Show corner borders')
          }}</Checkbox>
          <Checkbox id="bm-crosshair-over-art" v-model="tempSettings.crosshairOverArt">{{
            t('Show crosshairs over painted pixels')
          }}</Checkbox>
          <Checkbox id="bm-crosshair-size" v-model="tempSettings.crosshairEnhancedSize">{{
            t('Extend crosshair arms')
          }}</Checkbox>
        </div>
        <label
          v-if="tempSettings.crosshairEnhancedSize"
          class="flex items-center gap-3 text-mm-label tabular-nums"
        >
          {{ t('Radius') }}
          <input
            v-model.number="tempSettings.crosshairRadius"
            class="mm-slider h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-mm-line"
            :max="CROSSHAIR_RADIUS.max"
            :aria-label="t('Crosshair radius')"
            :min="CROSSHAIR_RADIUS.min"
            type="range"
          />
          <span>{{ tempSettings.crosshairRadius }}px</span>
        </label>
      </section>
      <section>
        <h3 class="mb-2 text-mm-heading">{{ t('Performance') }}</h3>
        <label
          for="bm-template-render-mode"
          class="mb-2 block text-sm font-semibold text-mm-secondary"
        >
          {{ t('Template Rendering') }}
        </label>
        <select
          id="bm-template-render-mode"
          :value="tempSettings.templateRenderMode"
          aria-describedby="bm-template-render-help"
          class="mm-field px-2"
          @change="updateRenderMode($event.target.value)"
        >
          <option value="auto">{{ t('Automatic') }}</option>
          <option value="independent">{{ t('Independent tiles only') }}</option>
          <option value="composite">{{ t('Composite only') }}</option>
        </select>
        <p id="bm-template-render-help" class="mt-2 text-xs leading-snug text-mm-secondary">
          <template v-if="tempSettings.templateRenderMode === 'independent'">
            {{
              t(
                'Keep every visible template tile separate from the board. Large views can use a lot of memory.'
              )
            }}
          </template>
          <template v-else-if="tempSettings.templateRenderMode === 'composite'">
            {{
              t(
                'Draw templates into local copies of the board tiles. Your renderer and tile limit are saved for later.'
              )
            }}
          </template>
          <template v-else>
            {{
              t(
                'Keep tiles separate up to the limit below. Draw extra tiles into local copies of the board.'
              )
            }}
          </template>
        </p>
        <label for="bm-template-renderer" class="mt-3 mb-2 block text-mm-label text-mm-secondary">
          {{ t('Independent renderer') }}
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
            {{ t('Choose Automatic or Independent tiles only to use this renderer.') }}
          </template>
          <template v-else-if="tempSettings.templateRenderer === 'webgl'">
            {{
              t('Share one GPU layer to save memory. Unsupported tiles and devices use Canvas 2D.')
            }}
          </template>
          <template v-else>
            {{ t('Use a canvas per tile for a faster first view of simple templates.') }}
          </template>
        </p>
        <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
          <label for="bm-canvas-tile-limit" class="text-mm-label text-mm-secondary">
            {{ t('Independent tile limit ({min}–{max})', CANVAS_TILE_LIMIT) }}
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
          {{ t('Enter a whole number from {min} to {max}.', CANVAS_TILE_LIMIT) }}
        </p>

        <h4 class="mt-2.5 mb-1 text-mm-label">{{ t('Tile Cache') }}</h4>
        <p class="mm-caption mb-2">
          {{
            t(
              'Reuse processed tiles when revisiting areas. Canvas changes are detected automatically.'
            )
          }}
        </p>
        <div id="bm-cache-toggle" class="flex gap-1 rounded-mm-medium bg-mm-subtle p-1">
          <BaseButton
            variant="toggle"
            :active="!tempSettings.smartCacheEnabled"
            @click="tempSettings.smartCacheEnabled = false"
            >{{ t('OFF') }}</BaseButton
          >
          <BaseButton
            variant="toggle"
            :active="tempSettings.smartCacheEnabled"
            @click="tempSettings.smartCacheEnabled = true"
            >{{ t('ON') }}</BaseButton
          >
        </div>
        <div id="bm-cache-stats" class="mm-caption my-2 font-mono">
          <div>
            {{
              t(
                cacheStats.enabled
                  ? 'Cache enabled · {size}/{maxSize} tiles'
                  : 'Cache disabled · {size}/{maxSize} tiles',
                cacheStats
              )
            }}
          </div>
          <div>{{ t('Session hits {hits} · misses {misses}', cacheStats) }}</div>
        </div>
        <Checkbox id="bm-debug-logging" v-model="tempSettings.debugLoggingEnabled">{{
          t('Log actions and tile processing times in the browser console')
        }}</Checkbox>
      </section>
      <section><ToolSettings v-if="profiles" v-model="profiles" /></section>
      <section>
        <h3 class="mb-2 text-mm-heading">{{ t('Extension data') }}</h3>
        <SkirkPreferences :disabled="hasChanges" @imported="onPreferencesImported" />
        <p class="mm-caption mb-2">
          {{
            t(
              'Clearing data deletes your templates, browser sync copy, favorites, color filters and synced settings. Shared files are kept.'
            )
          }}
        </p>
        <BaseButton
          id="bm-button-clear-storage"
          variant="secondary"
          class="text-mm-error! hover:bg-mm-error-bg!"
          @click="handleClearStorage"
          >{{ t('Clear extension data') }}</BaseButton
        >
        <p class="mm-caption mt-4">Marukyu Marble v{{ version }}</p>
      </section>
    </div>
    <template #footer>
      <EditActions
        :busy="saving"
        :disabled="!hasChanges || invalidLimit"
        @close="handleCancel"
        @apply="handleApply(false)"
        @save="handleApply(true)"
      />
    </template>
  </BaseModal>
</template>

<script setup>
import EditActions from '@/components/modals/EditActions.vue';
import ToolSettings from '@/components/settings/ToolSettings.vue';
import { useToolStore } from '@/stores/toolStore.js';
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
      t(
        'Clear all Marukyu Marble data? This deletes your templates, browser sync copy, settings, color filters and favorites. Shared files are kept. This cannot be undone.'
      )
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
    alert(t('Could not clear extension data.'));
    statusStore.handleDisplayError('Failed to clear storage: ' + error.message);
  }
};

// Discard only edits made since opening the dialog or the last successful apply.
const originalSettings = ref({});
const tools = useToolStore();
const profiles = ref(null);
const originalProfiles = ref('');
const profilesChanged = computed(
  () => !!profiles.value && JSON.stringify(profiles.value) !== originalProfiles.value
);

const visibilityItems = [
  { key: 'showAccountDetails', label: 'Show account details under More' },
  { key: 'showColorMenu', label: 'Show used colors on the Work tab' },
];

function updateVisibility(key, visible) {
  tempSettings.value[key] = visible;
  settingsStore[key] = visible;
}

watch(isOpen, (open) => {
  if (open) {
    resetDraft();
    profiles.value = null;
    tools.ready.then(() => {
      if (!isOpen.value) return;
      resetProfiles();
    });
  }
});

function resetDraft() {
  originalSettings.value = settingsStore.getCurrentSettings();
  tempSettings.value = JSON.parse(JSON.stringify(originalSettings.value));
}

function resetProfiles() {
  originalProfiles.value = JSON.stringify(tools.profiles);
  profiles.value = JSON.parse(originalProfiles.value);
}

const changes = computed(() =>
  Object.entries(tempSettings.value).filter(
    ([key, value]) => JSON.stringify(value) !== JSON.stringify(originalSettings.value[key])
  )
);
const hasChanges = computed(() => changes.value.length > 0 || profilesChanged.value);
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
  if (hasChanges.value && !confirm(t('Discard changes? Any unsaved settings will be lost.')))
    return;
  for (const { key } of visibilityItems) {
    if (tempSettings.value[key] !== originalSettings.value[key]) {
      settingsStore[key] = originalSettings.value[key];
    }
  }
  isOpen.value = false;
}

async function handleApply(close) {
  if (saving.value || !hasChanges.value || invalidLimit.value) return;
  saving.value = true;
  try {
    const renderingChanged = changes.value.some(([key]) => key.startsWith('crosshair'));
    if (profilesChanged.value) {
      await tools.save(profiles.value);
      resetProfiles();
    }
    if (changes.value.length) await settingsStore.applySettings(Object.fromEntries(changes.value));
    if (renderingChanged) refreshTiles({ overlayOnly: true, change: 'crosshair' });
    if (close) isOpen.value = false;
    else resetDraft();
  } catch {
    alert(t('Failed to apply settings. Please try again.'));
  } finally {
    saving.value = false;
  }
}
</script>
