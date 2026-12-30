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
import { t, translateError } from '@/i18n/index.js';
import { computed, inject, nextTick, ref, useTemplateRef, watch, watchEffect } from 'vue';
import { useElementSize, useEventBus, useMediaQuery } from '@vueuse/core';
import FloatingPanel from '@/components/common/FloatingPanel.vue';
import Title from '@/components/overlay/Title.vue';
import WorkspaceTabs from '@/components/overlay/WorkspaceTabs.vue';
import TemplatesPanel from '@/components/overlay/TemplatesPanel.vue';
import PlacesPanel from '@/components/overlay/PlacesPanel.vue';
import TopProgressBar from '@/components/overlay/TopProgressBar.vue';
import TemplateOverview from '@/components/overlay/TemplateOverview.vue';
import ReviewPanel from '@/components/overlay/ReviewPanel.vue';
import IconButton from '@/components/common/IconButton.vue';
import { useToolStore } from '@/stores/toolStore.js';
import { useStatusStore } from '@/stores/statusStore.js';
import ActionButtons from '@/components/overlay/ActionButtons.vue';
import SettingsModal from '@/components/modals/SettingsModal.vue';
import PixelLocationsModal from '@/components/modals/PixelLocationsModal.vue';
import ColorFilterModal from '@/components/modals/ColorFilterModal.vue';
import CompactColorList from '@/components/modals/CompactColorList.vue';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { usePaletteLayout } from '@/composables/ui/usePaletteLayout.js';

const overlayRoot = inject('overlayRoot');
const status = useStatusStore();
const tools = useToolStore();
const active = ref('Work');
const body = useTemplateRef('body');
const coarse = useMediaQuery('(pointer: coarse)');
const showColors = ref(false);
const pinned = ref(false);
const narrowScreen = useMediaQuery('(max-width: 480px)');
const minimized = ref(false);
const correctionVisible = computed(() => active.value === 'Correction' && !minimized.value);
const showSettingsModal = ref(false);
const showLocations = ref(false);
const pixelKind = ref('wrong');

function openPixelLocations(kind) {
  pixelKind.value = kind;
  showLocations.value = true;
}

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
const barFits = computed(
  () => barArea.value.bottom - barArea.value.top >= topSize.height.value + 72
);
const showTopBar = computed(
  () => settingsStore.topBarEnabled && templates.enabledTemplates.length > 0
);
const topSpace = computed(() =>
  showTopBar.value && barFits.value
    ? { width: topSize.width.value, height: topSize.height.value, top: barArea.value.top }
    : null
);

watchEffect(() => {
  overlayRoot.lang = settingsStore.language;
  overlayRoot.dataset.input = settingsStore.mobileMode || coarse.value ? 'touch' : 'regular';
});

watch(
  [active, minimized],
  () => {
    body.value.scrollTop = 0;
  },
  { flush: 'post' }
);

// Collapsing the panel leaves the selected tab and its map tools active.
watch(active, (tab) => (tools.reviewing = tab === 'Correction'), {
  immediate: true,
  flush: 'sync',
});

useEventBus('mm-review-navigation').on((action) => {
  if (action !== 'correction') return;
  minimized.value = false;
  switchTab(active.value === 'Correction' ? 'Work' : 'Correction');
});

async function switchTab(tab) {
  active.value = tab;
  await nextTick();
  overlayRoot.querySelector('#bm-tab-' + tab)?.focus({ preventScroll: true });
}
</script>

<template>
  <TopProgressBar
    v-if="showTopBar"
    ref="topBar"
    :class="{ invisible: !barFits }"
    :style="{ marginTop: `${barArea.top}px` }"
  />
  <FloatingPanel
    id="bm-overlay"
    avoid-palette
    :top-bar="topSpace"
    :full-drag="settingsStore.dragMode"
    :initial-position="{ x: narrowScreen ? 8 : 80, y: 10 }"
    class="mm-panel z-mm-workspace"
    :class="
      minimized
        ? 'w-[72px]'
        : active === 'Work' || active === 'Correction'
          ? 'w-mm-panel'
          : 'w-mm-detail'
    "
  >
    <Title v-model:minimized="minimized" @settings="showSettingsModal = true" />
    <WorkspaceTabs v-show="!minimized" v-model="active" />
    <div
      id="bm-overlay-body"
      ref="body"
      class="mm-scrollbar min-h-0 overflow-y-auto overscroll-contain"
      :class="minimized ? 'p-1.5' : 'p-2'"
    >
      <div
        v-if="status.error && !minimized"
        id="bm-error-notice"
        class="mb-2 flex items-start gap-1 rounded-mm-medium bg-mm-error-bg p-1.5 text-mm-error"
      >
        <p role="alert" class="min-w-0 flex-1 p-1.5 text-mm-label wrap-anywhere">
          {{ translateError(status.error) }}
        </p>
        <IconButton icon="cross" :title="t('Dismiss error')" @click="status.clearError()" />
      </div>
      <section
        v-show="active === 'Work' || minimized"
        id="bm-pane-Work"
        :role="minimized ? undefined : 'tabpanel'"
        aria-labelledby="bm-tab-Work"
        class="flex flex-col"
        :class="minimized ? 'items-center gap-1' : 'gap-2'"
      >
        <TemplateOverview
          v-if="!correctionVisible"
          :minimized="minimized"
          @templates="switchTab('Templates')"
          @colors="showColors = true"
        />
        <ActionButtons
          :minimized="minimized"
          :pinned="pinned"
          @pin="pinned = !pinned"
          @open-pixels="openPixelLocations"
          @colors="showColors = true"
        />
      </section>
      <section
        v-show="correctionVisible"
        id="bm-pane-Correction"
        role="tabpanel"
        aria-labelledby="bm-tab-Correction"
        class="flex flex-col gap-2"
      >
        <TemplateOverview
          v-if="correctionVisible"
          @templates="switchTab('Templates')"
          @colors="showColors = true"
        />
        <ReviewPanel />
      </section>
      <section
        v-show="!minimized && active === 'Templates'"
        id="bm-pane-Templates"
        role="tabpanel"
        aria-labelledby="bm-tab-Templates"
      >
        <TemplatesPanel :active="active === 'Templates' && !minimized" @work="switchTab('Work')" />
      </section>
      <section
        v-show="!minimized && active === 'Places'"
        id="bm-pane-Places"
        role="tabpanel"
        aria-labelledby="bm-tab-Places"
      >
        <PlacesPanel
          :active="active === 'Places'"
          :mobile-mode="settingsStore.mobileMode"
          @work="switchTab('Work')"
        />
      </section>
    </div>
  </FloatingPanel>

  <ColorFilterModal
    v-model="showColors"
    :compact-open="pinned"
    @toggle-compact-list="pinned = !pinned"
    @open-settings="showSettingsModal = true"
  />
  <CompactColorList v-model="pinned" />
  <SettingsModal v-model="showSettingsModal" :mobile-mode="settingsStore.mobileMode" />
  <PixelLocationsModal
    v-model="showLocations"
    :kind="pixelKind"
    :mobile-mode="settingsStore.mobileMode"
  />
</template>
