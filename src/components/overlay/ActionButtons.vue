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
import { computed, ref } from 'vue';
import BaseButton from '@/components/common/BaseButton.vue';
import MarbleIcon from '@/components/common/MarbleIcon.vue';
import OverlayVisibility from '@/components/overlay/OverlayVisibility.vue';
import ColorMenu from '@/components/overlay/ColorMenu.vue';
import UserInfo from '@/components/overlay/UserInfo.vue';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { useColorFilterStore } from '@/stores/colorFilterStore.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useTileRefresh } from '@/composables/rendering/useTileRefresh.js';
import { useTileCache } from '@/composables/storage/useTileCache.js';
import { useDisplayedTemplates } from '@/composables/features/useDisplayedTemplates.js';
import { useProgressTracking } from '@/composables/features/useProgressTracking.js';
import { useScreenshot } from '@/composables/features/useScreenshot.js';

defineProps({ minimized: Boolean, pinned: Boolean });
defineEmits(['open-pixels', 'colors', 'pin']);
const settings = useSettingsStore();
const colorFilters = useColorFilterStore();
const statusStore = useStatusStore();
const { refreshTiles } = useTileRefresh();
const { paused: isPaused, stats: cacheStats } = useTileCache();
const { aggregatedProgress: progress, formatNumber } = useProgressTracking();
const more = ref(false);
const { focused } = useDisplayedTemplates();
const { saveTemplateScreenshot } = useScreenshot();
const templates = useTemplateStore();
const capturing = ref(false);

async function handleScreenshot() {
  if (capturing.value) return;
  capturing.value = true;
  try {
    await saveTemplateScreenshot(screenshotTarget.value);
  } catch (error) {
    statusStore.handleDisplayError('Screenshot failed. ' + error.message);
  } finally {
    capturing.value = false;
  }
}

const screenshotTarget = computed(
  () => focused.value ?? templates.enabledTemplates[0] ?? templates.templates[0]
);

async function handlePause() {
  const paused = !isPaused.value;
  try {
    const saving = settings.updateTileRefreshPaused(paused);
    if (!paused) refreshTiles();
    await saving;
    statusStore.handleDisplayStatus(
      paused
        ? `Tile refresh paused. Showing ${cacheStats.value.frozen} saved tiles.`
        : 'Tile refresh resumed.'
    );
  } catch {
    statusStore.handleDisplayError('Could not save the tile refresh setting.');
  }
}

async function handleErrorMapToggle() {
  try {
    const saving = settings.toggleErrorMapMode();
    refreshTiles({ overlayOnly: true, change: 'errors' });
    const enabled = await saving;
    statusStore.handleDisplayStatus(
      enabled ? 'Error Map enabled! Green=correct, Red=wrong pixels' : 'Error Map disabled'
    );
  } catch {
    statusStore.handleDisplayError('Could not save the error map setting.');
  }
}
</script>

<template>
  <div
    id="bm-contain-buttons-action"
    class="flex w-full flex-col"
    :class="minimized ? 'items-center gap-1' : 'gap-2'"
  >
    <div :class="minimized ? 'flex flex-col gap-1' : 'grid grid-cols-3 gap-1.5'">
      <BaseButton
        v-for="item in [
          { kind: 'wrong', name: 'Wrong', icon: 'error', count: progress.foundWrong },
          { kind: 'missing', name: 'Missing', icon: 'blank', count: progress.foundMissing },
        ]"
        :id="'bm-button-' + item.kind + '-pixels'"
        :key="item.kind"
        compact
        :variant="minimized ? 'quiet' : 'secondary'"
        :class="minimized ? 'size-(--mm-compact) px-0!' : 'flex-col gap-0.5! px-0! py-1'"
        :title="
          t(
            item.kind === 'wrong'
              ? 'View Wrong Pixel Coordinates'
              : 'View Missing Pixel Coordinates'
          )
        "
        :aria-label="
          t(item.kind === 'wrong' ? 'Wrong pixels, {n} found' : 'Missing pixels, {n} found', {
            n: formatNumber(item.count),
          })
        "
        @click="$emit('open-pixels', item.kind)"
      >
        <span
          class="inline-flex items-center gap-1 tabular-nums"
          :class="{ 'text-mm-error': item.kind === 'wrong' && item.count }"
        >
          <MarbleIcon :name="item.icon" />
          <span v-if="!minimized">{{
            item.count || progress.totalObserved ? formatNumber(item.count) : '–'
          }}</span>
        </span>
        <span v-if="!minimized" class="text-mm-caption text-mm-secondary">{{ t(item.name) }}</span>
      </BaseButton>
      <BaseButton
        id="bm-button-error-map"
        compact
        :variant="minimized ? 'quiet' : 'secondary'"
        :class="minimized ? 'size-(--mm-compact) px-0!' : 'flex-col gap-0.5! px-0! py-1'"
        :active="settings.errorMapEnabled"
        :title="t('Toggle Error Map')"
        :aria-label="t('Error map')"
        @click="handleErrorMapToggle"
      >
        <MarbleIcon name="map" />
        <span v-if="!minimized" class="text-mm-caption">{{ t('Error map') }}</span>
      </BaseButton>
    </div>
    <OverlayVisibility v-if="minimized" />
    <div
      v-if="isPaused"
      class="flex items-center rounded-mm-small bg-mm-warning-bg text-mm-warning"
      :class="minimized ? '' : 'justify-between px-2 py-1'"
    >
      <span v-if="!minimized" class="text-mm-label">{{ t('Tile updates paused') }}</span>
      <BaseButton
        id="bm-button-pause-tiles"
        variant="quiet"
        compact
        :active="true"
        :title="t('Resume tile updates')"
        :aria-label="t('Resume tile updates')"
        @click="handlePause"
      >
        <MarbleIcon name="play" /><span v-if="!minimized">{{ t('Resume') }}</span>
      </BaseButton>
    </div>
    <div class="flex items-center gap-2">
      <BaseButton
        id="bm-button-color-filter"
        :disabled="colorFilters.savingExclusions"
        :compact="minimized"
        :variant="minimized ? 'quiet' : templates.enabledTemplates.length ? 'primary' : 'secondary'"
        :class="minimized ? 'size-(--mm-compact) px-0!' : 'flex-1'"
        :title="t('Manage colors')"
        :aria-label="t('Manage colors')"
        @click="$emit('colors')"
      >
        <MarbleIcon name="palette" />
        <span v-if="!minimized">{{ t('Manage colors') }}</span>
      </BaseButton>
      <BaseButton
        v-if="!minimized"
        id="bm-button-more"
        variant="secondary"
        :aria-expanded="more"
        aria-controls="bm-tools"
        @click="more = !more"
      >
        <MarbleIcon name="more" />{{ t('More') }}
      </BaseButton>
    </div>
    <div
      v-show="!minimized && more"
      id="bm-tools"
      class="flex flex-col gap-2 rounded-mm-medium border border-mm-line p-2"
    >
      <BaseButton
        v-if="!isPaused"
        id="bm-button-pause-tiles"
        variant="quiet"
        compact
        :active="false"
        :title="t('Pause tile updates')"
        class="justify-start!"
        @click="handlePause"
      >
        <MarbleIcon name="pause" /> {{ t('Pause tile updates') }}
      </BaseButton>
      <BaseButton
        id="bm-button-screenshot"
        :disabled="capturing"
        :aria-busy="capturing"
        variant="quiet"
        compact
        class="justify-start!"
        :title="t('Screenshot current template area (auto-detects coordinates)')"
        @click="handleScreenshot"
      >
        <MarbleIcon name="fit" />
        <span class="truncate"
          >{{ t(capturing ? 'Saving…' : 'Screenshot')
          }}{{ screenshotTarget ? ' · ' + screenshotTarget.displayName : '' }}</span
        >
      </BaseButton>
      <BaseButton
        variant="quiet"
        compact
        class="justify-start!"
        :active="pinned"
        @click="$emit('pin')"
      >
        <MarbleIcon name="anchor" /> {{ t(pinned ? 'Unpin color list' : 'Pin color list') }}
      </BaseButton>
      <UserInfo v-if="settings.showAccountDetails" />
    </div>
    <ColorMenu
      v-show="!minimized"
      v-if="settings.showColorMenu && templates.enabledTemplates.length"
    />
  </div>
</template>
