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
import { useMutationObserver } from '@vueuse/core';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { useProgressTracking } from '@/composables/features/useProgressTracking.js';
import { usePaletteLayout } from '@/composables/ui/usePaletteLayout.js';
import { swatchSelector, swatchColor } from '@/utils/wplacePalette.js';
import { colorPalette, getColorKey } from '@/utils/colorPalette.js';

const settings = useSettingsStore();
const { pixelStats } = useProgressTracking();
const { dock } = usePaletteLayout();
const header = shallowRef(null);
const buttons = shallowRef([]);
const raised = ref(false);

function findDock() {
  const panel = document.querySelector('.game-paint-panel');
  if (panel?.querySelector(swatchSelector)) {
    const surface = panel.querySelector('.game-panel-surface') ?? panel;
    const header =
      surface.querySelector('h2')?.parentElement ?? surface.querySelector('header') ?? surface;
    return { panel, header };
  }
  const black = document.getElementById('color-1');
  for (let el = black?.parentElement; el && el !== document.body; el = el.parentElement) {
    if (![...el.classList].some((name) => name.startsWith('bottom-')) && !el.style.bottom) continue;
    const title = el.querySelector('h2');
    if (title) return { panel: el, header: title.parentElement };
  }
  return null;
}

function syncPalette() {
  const panel = findDock();
  dock.value = panel?.panel ?? null;
  header.value = panel?.header ?? null;
  buttons.value = settings.showLeftOnColor
    ? Array.from(document.querySelectorAll(swatchSelector)).flatMap((button) => {
        const color = swatchColor(button);
        if (!color || color === colorPalette[0]) return [];
        const key = getColorKey(color.rgb);
        const relative =
          button.matches(':has(> .bm-left-badge[data-mm-relative])') ||
          getComputedStyle(button).position === 'static';
        return [{ button, key, relative }];
      })
    : [];
}

const badges = computed(() =>
  buttons.value.flatMap((entry) => {
    const remaining = pixelStats.value[entry.key]?.needsCrosshair;
    return remaining > 0 ? [{ ...entry, remaining }] : [];
  })
);

watch([dock, raised], ([panel, moveUp], _, onCleanup) => {
  if (!panel || !moveUp) return;
  panel.classList.add('mm-palette-raised');
  onCleanup(() => panel.classList.remove('mm-palette-raised'));
});
watch(() => settings.showLeftOnColor, syncPalette);
// An expanded palette can reuse the same swatch nodes in a different order.
useMutationObserver(
  dock,
  (records) => {
    if (records.some((record) => record.target.matches(swatchSelector))) scheduleSync();
  },
  { attributes: true, attributeFilter: ['style', 'id'], subtree: true }
);
onMounted(syncPalette);

let frame;
function scheduleSync() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = undefined;
    syncPalette();
  });
}

const watched = swatchSelector + ', h2, .game-paint-panel, .game-panel-surface, .game-color-swatch';
function touchesPalette(node) {
  return (
    node.nodeType === Node.ELEMENT_NODE && (node.matches(watched) || node.querySelector(watched))
  );
}

useMutationObserver(
  document.body,
  (records) => {
    if (frame) return;
    const changed = records.some((record) =>
      [...record.addedNodes, ...record.removedNodes].some(touchesPalette)
    );
    if (changed) scheduleSync();
  },
  { childList: true, subtree: true }
);
onScopeDispose(() => cancelAnimationFrame(frame));
</script>

<template>
  <Teleport v-if="header" :to="header">
    <button
      id="bm-button-move"
      type="button"
      class="btn btn-soft"
      :aria-label="raised ? 'Move palette down' : 'Move palette up'"
      @click.stop="raised = !raised"
    >
      Move {{ raised ? '↓' : '↑' }}
    </button>
  </Teleport>

  <Teleport v-for="(entry, index) in badges" :key="entry.button.id || index" :to="entry.button">
    <span class="bm-left-badge" :data-mm-relative="entry.relative ? '' : null" aria-hidden="true">{{
      entry.remaining.toLocaleString()
    }}</span>
  </Teleport>
</template>
