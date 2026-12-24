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
import { useDraggable } from '@vueuse/core';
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
import { storeToRefs } from 'pinia';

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

// Draggable setup
const overlayRef = useTemplateRef('overlayRef');
const dragBarRef = useTemplateRef('dragBarRef');

const { x, y, style: draggableStyle, isDragging } = useDraggable(overlayRef, {
  initialValue: { x: 80, y: 10 },
  preventDefault: true,
  handle: computed(() => dragBarRef.value?.$el),
});

// todo Implementing Later
setTimeout(() => {
  // updateColorMenuDisplay(true, true);
}, 2000);

// todo Implementing Later
setTimeout(() => {
  // initColorMenuResize()
}, 100);

// Tile cache for invalidation on settings change
const tileCache = useTileCache();

// Handle error map toggle
function handleErrorMapToggle() {
  tileCache.invalidateForSettingsChange();
}
</script>

<template>
  <div
    id="bm-overlay"
    ref="overlayRef"
    class="fixed bg-linear-to-br from-mm-bg-darkest to-mm-bg-dark text-mm-text-primary rounded-2xl border border-mm-bg-border shadow-[0_25px_50px_-12px_rgba(0,0,0,0.7),0_0_0_1px_rgba(255,255,255,0.05)] backdrop-blur-lg z-9000 transition-[opacity,background,box-shadow,width,height] duration-300 ease-in-out will-change-transform backface-hidden [-webkit-backface-visibility:hidden] transform-3d font-sans tracking-tight flex-col"
    :style="draggableStyle"
    :class="[
      minimized ? 'w-[72px] h-[76px] gap-0' : 'w-auto max-w-80 gap-2',
      mobileMode ? 'p-[8px]' : minimized ? 'p-[6px]' : 'p-2',
      isDragging && 'transition-none!',
    ]">
    <div id="bm-contain-header" :class="mobileMode ? 'mb-[0.25em]' : 'mb-2'">
      <DragBar ref="dragBarRef" :minimized="minimized" />
      <Title v-model:minimized="minimized" />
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
      <div
        id="bm-contain-automation"
        class="transition-[opacity,height] duration-200 ease-[ease]"
        :class="{ 'gap-[4px]': mobileMode }">
        <CoordinatesInput :class="{ 'hidden!': minimized }" />
        <ColorMenu :minimized="minimized" @request-maximize="minimized = false" />
        <TemplateButtons
          :minimized="minimized"
          :icons="icons" />
        <MiniProgressTracker
          :class="{ 'hidden!': minimized }"
          :minimized="minimized" />
        <StatusDisplay
          :class="{ 'hidden!': minimized }"
          :version="version" />
        <ActionButtons
          :class="{ 'hidden!': minimized }"
          :icons="icons"
          :version="version"
          @open-settings="showSettingsModal = true"
          @open-wrong-pixels="showWrongPixelsModal = true"
          @toggle-error-map="handleErrorMapToggle" />
      </div>
    </div>

    <!-- Location Search Modal -->
    <LocationSearchModal />

    <!-- Settings Modal -->
    <SettingsModal v-model="showSettingsModal" :mobile-mode="mobileMode" />

    <!-- Wrong Pixels Modal -->
    <WrongPixelsModal v-model="showWrongPixelsModal" :mobile-mode="mobileMode" />

  </div>
</template>
