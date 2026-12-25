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

import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { useMutationObserver, useStyleTag } from '@vueuse/core';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { useProgressTracking } from '@/composables/features/useProgressTracking.js';
import { colorPalette, getColorKey } from '@/utils/colorPalette.js';
import paletteStyles from '@/palette.css?inline';

// These controls live on Wplace's own palette, outside the extension shadow root.
useStyleTag(paletteStyles, { id: 'mm-native-palette-styles' });
const settings = useSettingsStore();
const { pixelStats } = useProgressTracking();
const dock = shallowRef(null);
const header = shallowRef(null);
const buttons = shallowRef([]);
const raised = ref(false);
const selector = 'button[id^="color-"]';

function findDock(black) {
  for (let el = black?.parentElement; el && el !== document.body; el = el.parentElement) {
    if (![...el.classList].some(name => name.startsWith('bottom-')) && !el.style.bottom) continue;
    const title = el.querySelector('h2');
    if (title) return { panel: el, header: title.parentElement };
  }
  return null;
}

function syncPalette() {
  const panel = findDock(document.querySelector('button#color-1'));
  dock.value = panel?.panel ?? null;
  header.value = panel?.header ?? null;
  buttons.value = settings.showLeftOnColor
    ? Array.from(document.querySelectorAll(selector)).flatMap(button => {
        const index = Number(button.id.match(/^color-(\d+)$/)?.[1]);
        if (!index || !colorPalette[index]) return [];
        const key = getColorKey(colorPalette[index].rgb);
        const relative = button.matches(':has(> .bm-left-badge[data-mm-relative])') ||
          getComputedStyle(button).position === 'static';
        return [{ button, key, relative }];
      })
    : [];
}

const badges = computed(() => buttons.value.flatMap(entry => {
  const remaining = pixelStats.value[entry.key]?.needsCrosshair;
  return remaining > 0 ? [{ ...entry, remaining }] : [];
}));

watch([dock, raised], ([panel, moveUp], _, onCleanup) => {
  if (!panel || !moveUp) return;
  panel.classList.add('mm-palette-raised');
  onCleanup(() => panel.classList.remove('mm-palette-raised'));
});
watch(() => settings.showLeftOnColor, syncPalette);
onMounted(syncPalette);

let frame;
function touchesPalette(node) {
  return node.nodeType === Node.ELEMENT_NODE &&
    (node.matches(selector + ', h2') || node.querySelector(selector + ', h2'));
}

useMutationObserver(document.body, records => {
  if (frame) return;
  if (!dock.value && !buttons.value.length && !document.getElementById('color-1')) return;
  const changed = records.some(record =>
    [...record.addedNodes, ...record.removedNodes].some(touchesPalette));
  if (!changed) return;
  frame = requestAnimationFrame(() => {
    frame = undefined;
    syncPalette();
  });
}, { childList: true, subtree: true });
onScopeDispose(() => cancelAnimationFrame(frame));
</script>

<template>
  <Teleport v-if="header" :to="header">
    <button
      id="bm-button-move"
      type="button"
      class="btn btn-soft"
      :aria-label="raised ? 'Move palette down' : 'Move palette up'"
      @click.stop="raised = !raised">Move {{ raised ? '↓' : '↑' }}</button>
  </Teleport>

  <Teleport v-for="entry in badges" :key="entry.button.id" :to="entry.button">
    <span
      class="bm-left-badge"
      :data-mm-relative="entry.relative ? '' : null"
      aria-hidden="true">{{ entry.remaining.toLocaleString() }}</span>
  </Teleport>
</template>
