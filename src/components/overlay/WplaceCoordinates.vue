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

import { computed, shallowRef, watch, onScopeDispose } from 'vue';
import { useMutationObserver } from '@vueuse/core';
import { useCoordinateStore } from '@/stores/coordinateStore.js';
import { WPLACE_CONSTANTS } from '@/utils/coordinates.js';

const coords = useCoordinateStore();
const container = shallowRef(null);

// Wplace labels pixels relative to a group of four tiles on each axis.
const displayed = computed(() => {
  if (!coords.hasCoords) return null;
  const x = (coords.tileX % 4) * WPLACE_CONSTANTS.TILE_SIZE + coords.pixelX;
  const y = (coords.tileY % 4) * WPLACE_CONSTANTS.TILE_SIZE + coords.pixelY;
  return [x, y].join(',');
});

function matchPanel() {
  const labels = document.querySelectorAll('.selected-pixel button span');
  const match = [...labels].find((label) => {
    const pair = label.textContent.match(/\b(\d{1,4}),\s*(\d{1,4})\b/);
    return pair && pair[1] + ',' + pair[2] === displayed.value;
  });
  container.value = match?.closest('.selected-pixel')?.parentElement ?? null;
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
  { childList: true, characterData: true, subtree: true }
);
onScopeDispose(() => cancelAnimationFrame(frame));
</script>

<template>
  <Teleport v-if="container && coords.hasCoords" :to="container">
    <small id="bm-display-coords"
      >(Tl X: {{ coords.tileX }}, Tl Y: {{ coords.tileY }}, Px X: {{ coords.pixelX }}, Px Y:
      {{ coords.pixelY }})</small
    >
  </Teleport>
</template>
