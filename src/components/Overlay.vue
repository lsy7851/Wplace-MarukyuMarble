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
import { computed, ref, useTemplateRef } from 'vue';
import { useElementSize, useMediaQuery } from '@vueuse/core';
import FloatingPanel from '@/components/common/FloatingPanel.vue';
import * as icons from '@@/old-src/icons.js';
import DragBar from './overlay/DragBar.vue';
import Title from './overlay/Title.vue';
import UserInfo from './overlay/UserInfo.vue';
import Header from './overlay/Header.vue';
import ColorMenu from './overlay/ColorMenu.vue';
import CoordinatesInput from './overlay/CoordinatesInput.vue';
import TemplateButtons from './overlay/TemplateButtons.vue';
import TopProgressBar from '@/components/overlay/TopProgressBar.vue';
import { useTemplateStore } from '@/stores/templateStore.js';
import MiniProgressTracker from './overlay/MiniProgressTracker.vue';
import StatusDisplay from './overlay/StatusDisplay.vue';
import ActionButtons from './overlay/ActionButtons.vue';
import FavoritesModal from './modals/FavoritesModal.vue';
import SettingsModal from './modals/SettingsModal.vue';
import PixelLocationsModal from '@/components/modals/PixelLocationsModal.vue';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { usePaletteLayout } from '@/composables/ui/usePaletteLayout.js';

const narrowScreen = useMediaQuery('(max-width: 480px)');
const minimized = ref(false);
const version = '0.91.2';
const showSettingsModal = ref(false);
const showFavorites = ref(false);
const showLocations = ref(false);
const pixelKind = ref('wrong');

function openPixelLocations(kind) {
  pixelKind.value = kind;
  showLocations.value = true;
}

// Settings store
const settingsStore = useSettingsStore();
const templates = useTemplateStore();
const topBar = useTemplateRef('topBar');
const topSize = useElementSize(topBar, undefined, { box: 'border-box' });
const { viewport, spaceFor } = usePaletteLayout();
const barArea = computed(() => {
  const width = topSize.width.value;
  return spaceFor((viewport.width.value - width) / 2, width);
});
// Leave room for the overlay handle when a tall palette fills a short screen.
const barFits = computed(() => barArea.value.bottom - barArea.value.top >= topSize.height.value + 72);
const showTopBar = computed(() => settingsStore.topBarEnabled && templates.templates.length > 0);
const topSpace = computed(() => showTopBar.value && barFits.value
  ? { width: topSize.width.value, height: topSize.height.value, top: barArea.value.top }
  : null);

// Visibility settings from store
const showTemplateHeader = computed(() => settingsStore.showTemplateHeader);

// Mobile mode from store
const mobileMode = computed(() => settingsStore.mobileMode);
</script>

<template>
  <TopProgressBar
    v-if="showTopBar"
    ref="topBar"
    :class="{ invisible: !barFits }"
    :style="{ marginTop: `${barArea.top}px` }" />
  <FloatingPanel
    id="bm-overlay"
    avoid-palette
    :top-bar="topSpace"
    :full-drag="settingsStore.dragMode"
    :initial-position="{ x: narrowScreen ? 8 : 80, y: 10 }"
    class="z-9000 bg-linear-to-br from-mm-bg-darkest to-mm-bg-dark rounded-2xl border border-mm-bg-border shadow-[0_25px_50px_-12px_rgba(0,0,0,0.7),0_0_0_1px_rgba(255,255,255,0.05)] backdrop-blur-lg"
    :class="minimized ? 'w-[72px] p-1.5' : 'w-80 p-2'">
    <div id="bm-contain-header" class="shrink-0" :class="{ 'cursor-grab touch-none select-none': settingsStore.dragMode }">
      <DragBar :minimized="minimized" />
      <Title v-model:minimized="minimized" />
    </div>

    <div id="bm-overlay-body" class="mm-scrollbar min-h-0 overflow-y-auto overscroll-contain">
      <Header
        v-if="settingsStore.showInformationHeader"
        :class="{ 'hidden!': minimized }"
        :icons="icons.informationIcon"
        headerText="Information" />
      <UserInfo :class="{ 'hidden!': minimized }" />
      <Header
        v-if="showTemplateHeader"
        :class="{ 'hidden!': minimized }"
        :icons="icons.templateIcon"
        headerText="Template" />
      <div id="bm-contain-automation">
        <CoordinatesInput :class="{ 'hidden!': minimized }" />
        <ColorMenu :minimized="minimized" @request-maximize="minimized = false" />
        <TemplateButtons
          :minimized="minimized"
          :icons="icons"
          @open-settings="showSettingsModal = true" />
        <MiniProgressTracker :minimized="minimized" />
        <StatusDisplay :class="{ 'hidden!': minimized }" :version="version" />
      </div>
    </div>

    <ActionButtons
      :minimized="minimized"
      :icons="icons"
      :version="version"
      @open-settings="showSettingsModal = true"
      @open-favorites="showFavorites = true"
      @open-pixels="openPixelLocations" />
  </FloatingPanel>

  <FavoritesModal v-model="showFavorites" :mobile-mode="mobileMode" />
  <SettingsModal v-model="showSettingsModal" :mobile-mode="mobileMode" />
  <PixelLocationsModal v-model="showLocations" :kind="pixelKind" :mobile-mode="mobileMode" />
</template>
