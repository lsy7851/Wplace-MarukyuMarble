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
import { computed, ref } from 'vue';
import { useMediaQuery } from '@vueuse/core';
import FloatingPanel from '@/components/common/FloatingPanel.vue';
import * as icons from '@@/old-src/icons.js';
import DragBar from './overlay/DragBar.vue';
import Title from './overlay/Title.vue';
import UserInfo from './overlay/UserInfo.vue';
import Header from './overlay/Header.vue';
import ColorMenu from './overlay/ColorMenu.vue';
import CoordinatesInput from './overlay/CoordinatesInput.vue';
import TemplateButtons from './overlay/TemplateButtons.vue';
import MiniProgressTracker from './overlay/MiniProgressTracker.vue';
import StatusDisplay from './overlay/StatusDisplay.vue';
import ActionButtons from './overlay/ActionButtons.vue';
import LocationSearchModal from './modals/LocationSearchModal.vue';
import SettingsModal from './modals/SettingsModal.vue';
import WrongPixelsModal from './modals/WrongPixelsModal.vue';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { useTileCache } from '@/composables/storage/useTileCache.js';

const narrowScreen = useMediaQuery('(max-width: 480px)');
const minimized = ref(false);
const version = '0.91.2';
const showSettingsModal = ref(false);
const showWrongPixelsModal = ref(false);

// Settings store
const settingsStore = useSettingsStore();

// Visibility settings from store
const showTemplateHeader = computed(() => settingsStore.showTemplateHeader);

// Mobile mode from store
const mobileMode = computed(() => settingsStore.mobileMode);

// Tile cache for invalidation on settings change
const tileCache = useTileCache();

// Handle error map toggle
function handleErrorMapToggle() {
  tileCache.invalidateForSettingsChange();
}
</script>

<template>
  <FloatingPanel
    id="bm-overlay"
    :initial-position="{ x: narrowScreen ? 8 : 80, y: 10 }"
    class="z-9000 bg-linear-to-br from-mm-bg-darkest to-mm-bg-dark rounded-2xl border border-mm-bg-border shadow-[0_25px_50px_-12px_rgba(0,0,0,0.7),0_0_0_1px_rgba(255,255,255,0.05)] backdrop-blur-lg"
    :class="minimized ? 'w-[72px] p-1.5' : 'w-80 p-2'">
    <div id="bm-contain-header" class="shrink-0">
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
        <MiniProgressTracker :class="{ 'hidden!': minimized }" :minimized="minimized" />
        <StatusDisplay :class="{ 'hidden!': minimized }" :version="version" />
      </div>
    </div>

    <ActionButtons
      :class="{ 'hidden!': minimized }"
      :icons="icons"
      :version="version"
      @open-settings="showSettingsModal = true"
      @open-wrong-pixels="showWrongPixelsModal = true"
      @toggle-error-map="handleErrorMapToggle" />
  </FloatingPanel>

  <LocationSearchModal />
  <SettingsModal v-model="showSettingsModal" :mobile-mode="mobileMode" />
  <WrongPixelsModal v-model="showWrongPixelsModal" :mobile-mode="mobileMode" />
</template>
