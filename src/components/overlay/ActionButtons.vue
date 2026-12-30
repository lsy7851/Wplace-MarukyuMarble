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
import DisclosureHeader from '@/components/common/DisclosureHeader.vue';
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
import { useScreenshot } from '@/composables/features/useScreenshot.js';

defineProps({ minimized: Boolean, pinned: Boolean });
defineEmits(['colors', 'pin']);
const settings = useSettingsStore();
const colorFilters = useColorFilterStore();
const statusStore = useStatusStore();
const { refreshTiles } = useTileRefresh();
const { paused: isPaused, stats: cacheStats } = useTileCache();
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
    <div class="flex w-full items-center gap-1.5" :class="{ 'flex-col gap-1!': minimized }">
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
        id="bm-button-error-map"
        :compact="minimized"
        :variant="minimized ? 'quiet' : 'secondary'"
        :class="minimized ? 'size-(--mm-compact) px-0!' : 'px-2!'"
        :active="settings.errorMapEnabled"
        :title="t('Toggle Error Map')"
        :aria-label="t('Error map')"
        @click="handleErrorMapToggle"
      >
        <MarbleIcon name="map" />
        <span v-if="!minimized" class="text-mm-label">{{ t('Error map') }}</span>
      </BaseButton>
    </div>
    <div v-show="!minimized" class="grid min-w-0 gap-1 border-t border-mm-line pt-1">
      <ColorMenu v-if="settings.showColorMenu && templates.enabledTemplates.length" />
      <DisclosureHeader
        id="bm-button-more"
        :expanded="more"
        aria-controls="bm-tools"
        @click="more = !more"
        >{{ t('More') }}</DisclosureHeader
      >
      <div
        v-show="more"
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
    </div>
  </div>
</template>
