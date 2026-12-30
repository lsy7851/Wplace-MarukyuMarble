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
import { computed, shallowRef, watch, onScopeDispose } from 'vue';
import { useMutationObserver } from '@vueuse/core';
import { useCoordinateStore } from '@/stores/coordinateStore.js';
import { isVisibleControl } from '@/utils/wplacePalette.js';
import { WPLACE_CONSTANTS } from '@/utils/coordinates.js';

const coords = useCoordinateStore();
const container = shallowRef(null);
const mount = shallowRef(Symbol());

// Wplace labels pixels relative to a group of four tiles on each axis.
const displayed = computed(() => {
  if (!coords.hasCoords) return null;
  const x = (coords.tileX % 4) * WPLACE_CONSTANTS.TILE_SIZE + coords.pixelX;
  const y = (coords.tileY % 4) * WPLACE_CONSTANTS.TILE_SIZE + coords.pixelY;
  return [x, y].join(',');
});

function matchPanel() {
  // Pixel and Legacy may wrap either part of the pair separately. Check the
  // whole control, including accessible labels on icon-only copy buttons.
  const labels = document.querySelectorAll('.selected-pixel :is(button, [role="button"])');
  const match = [...labels].find((label) => {
    if (!isVisibleControl(label)) return false;
    return [label.textContent, label.getAttribute('aria-label')].some((text) => {
      const pair = text?.match(/\b(\d{1,4})\s*,\s*(\d{1,4})\b/);
      return pair && pair[1] + ',' + pair[2] === displayed.value;
    });
  });
  const target = match?.closest('.selected-pixel')?.parentElement ?? null;
  if (target && !target.querySelector(':scope > #bm-display-coords')) mount.value = Symbol();
  container.value = target;
}

watch(displayed, matchPanel, { immediate: true });

// Requests and Svelte panel updates can arrive in either order.
let frame;
useMutationObserver(
  document.body,
  (mutations) => {
    if (frame || !displayed.value) return;
    const changed = mutations.some(
      (record) =>
        [...record.removedNodes].some((node) => node.id === 'bm-display-coords') ||
        record.target.parentElement?.closest('.selected-pixel') ||
        record.target.matches?.('.selected-pixel') ||
        [...record.addedNodes, ...record.removedNodes].some(
          (node) => node.matches?.('.selected-pixel') || node.querySelector?.('.selected-pixel')
        )
    );
    if (!changed) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      matchPanel();
    });
  },
  {
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['aria-label', 'hidden', 'aria-hidden'],
    subtree: true,
  }
);
onScopeDispose(() => cancelAnimationFrame(frame));
</script>

<template>
  <Teleport v-if="container && coords.hasCoords" :key="mount" :to="container">
    <small id="bm-display-coords">{{
      t('(Tl X: {x}, Tl Y: {y}, Px X: {px}, Px Y: {py})', {
        x: coords.tileX,
        y: coords.tileY,
        px: coords.pixelX,
        py: coords.pixelY,
      })
    }}</small>
  </Teleport>
</template>
