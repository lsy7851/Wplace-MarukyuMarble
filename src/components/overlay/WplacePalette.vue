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
import TemplatePicker from '@/components/overlay/TemplatePicker.vue';
import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { useElementBounding, useEventListener, useMutationObserver } from '@vueuse/core';
import { useToolStore } from '@/stores/toolStore.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { useProgressTracking } from '@/composables/features/useProgressTracking.js';
import { usePaletteLayout } from '@/composables/ui/usePaletteLayout.js';
import {
  paintPanels,
  findPaintPanel,
  isVisibleControl,
  swatchSelector,
  swatchColor,
} from '@/utils/wplacePalette.js';
import { colorPalette, getColorKey } from '@/utils/colorPalette.js';

const settings = useSettingsStore();
const tools = useToolStore();
const templates = useTemplateStore();
const { pixelStats } = useProgressTracking();
const { dock } = usePaletteLayout();
const header = shallowRef(null);
const panels = shallowRef([]);
const buttons = shallowRef([]);
const raised = ref(false);

const hovered = shallowRef(null);
const bounds = useElementBounding(hovered);
const moveLabel = computed(() => t(raised.value ? 'Move palette down' : 'Move palette up'));

// Svelte can reuse a button while replacing all its children. In that case
// Vue must mount a new teleport, even though its target is the same node.
const mounts = new WeakMap();
function mountKey(target, child) {
  if (!mounts.has(target) || !target.querySelector(child)) mounts.set(target, Symbol());
  return mounts.get(target);
}

function syncPalette() {
  panels.value = paintPanels();
  const panel = findPaintPanel(panels.value);
  dock.value = panel;
  const surface = panel?.querySelector('.game-panel-surface') ?? panel;
  const target =
    surface?.querySelector('h2, [role="heading"]')?.parentElement ??
    surface?.querySelector('header') ??
    surface;
  // The host can drop just one of the two injected controls on a toolbar update.
  if (
    target &&
    templates.renderTemplates.length &&
    !target.querySelector(':scope > #mm-template-picker')
  )
    mounts.delete(target);
  header.value = target ? { target, id: mountKey(target, ':scope > #bm-button-move') } : null;

  const swatches = panel
    ? [...panel.querySelectorAll(swatchSelector)]
        .filter(isVisibleControl)
        .map((button) => ({ button, color: swatchColor(button) }))
    : [];
  tools.updatePalette(swatches);
  buttons.value =
    panel && settings.showLeftOnColor && tools.current.labels
      ? swatches.flatMap(({ button, color }) => {
          if (!color || color === colorPalette[0]) return [];
          const id = mountKey(button, ':scope > .bm-left-badge');
          const key = getColorKey(color.rgb);
          const relative =
            button.matches(':has(> .bm-left-badge[data-mm-relative])') ||
            getComputedStyle(button).position === 'static';
          return [{ button, id, key, relative }];
        })
      : [];
  if (!buttons.value.some(({ button }) => button === hovered.value)) hovered.value = null;
}

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 0 });
function shortCount(count) {
  if (count < 10000) return String(count);
  if (count >= 1e6 && count < 1e7) return Math.round(count / 1e5) / 10 + 'M';
  return compact.format(count);
}

const badges = computed(() =>
  buttons.value.flatMap((entry) => {
    const remaining = pixelStats.value[entry.key]?.needsCrosshair;
    return remaining > 0 ? [{ ...entry, remaining, label: shortCount(remaining) }] : [];
  })
);

// Keep the full number clear of the host's clipped/scrolling palette. Do not
// replace the native title, accessible color name or pointer target.
const detail = computed(() =>
  badges.value.find(({ button, remaining }) => button === hovered.value && remaining >= 10000)
);
const detailPosition = computed(() => ({
  left:
    Math.max(60, Math.min(window.innerWidth - 60, bounds.left.value + bounds.width.value / 2)) +
    'px',
  top: (bounds.top.value > 36 ? bounds.top.value - 32 : bounds.bottom.value + 6) + 'px',
}));
useEventListener(
  dock,
  'click',
  (e) => {
    const button = e.target.closest?.(swatchSelector);
    if (!button || button.matches(':disabled,[aria-disabled="true"],[data-locked="true"]')) return;
    const c = swatchColor(button);
    if (c) tools.selected = colorPalette.indexOf(c);
  },
  true
);
watch(
  () => tools.current.labels,
  () => scheduleSync()
);
useEventListener(dock, ['pointerover', 'focusin'], (event) => {
  hovered.value = event.target.closest('button');
});
useEventListener(dock, ['pointerout', 'focusout'], (event) => {
  if (!hovered.value?.contains(event.relatedTarget)) hovered.value = null;
});

watch([dock, raised], ([panel, moveUp], _, onCleanup) => {
  if (!panel || !moveUp) return;
  panel.classList.add('mm-palette-raised');
  onCleanup(() => panel.classList.remove('mm-palette-raised'));
});
watch(() => settings.showLeftOnColor, syncPalette);
onMounted(syncPalette);

let frame;
function scheduleSync() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = undefined;
    syncPalette();
  });
}

// Keep frequently changing attributes (including map styles) out of the
// document-wide observer. Expansion can recolor existing swatch buttons.
useMutationObserver(panels, scheduleSync, {
  attributes: true,
  attributeFilter: [
    'style',
    'class',
    'id',
    'hidden',
    'inert',
    'aria-hidden',
    'aria-label',
    'aria-pressed',
    'aria-selected',
    'data-selected',
    'aria-disabled',
    'disabled',
    'data-locked',
    'title',
  ],
  subtree: true,
});

const watched =
  swatchSelector +
  ', h2, header, .game-paint-panel, .paint-panel, .paint-palette, .game-panel-surface';
function touchesPalette(node) {
  return (
    node.nodeType === Node.ELEMENT_NODE && (node.matches(watched) || node.querySelector(watched))
  );
}

useMutationObserver(
  document.body,
  (records) => {
    if (frame) return;
    for (const { target, addedNodes, removedNodes } of records) {
      if (target.closest?.('.bm-left-badge, #bm-button-move, #mm-template-picker')) continue;
      const removedControl = [...removedNodes].some((node) =>
        node.matches?.('.bm-left-badge, #bm-button-move, #mm-template-picker')
      );
      const changed = [...addedNodes, ...removedNodes].some(
        (node) =>
          touchesPalette(node) ||
          (node.nodeType === Node.ELEMENT_NODE &&
            !node.matches('.bm-left-badge') &&
            target.matches?.(swatchSelector))
      );
      if (removedControl || changed) {
        scheduleSync();
        return;
      }
    }
  },
  { childList: true, subtree: true }
);
onScopeDispose(() => cancelAnimationFrame(frame));
</script>

<template>
  <Teleport v-if="header" :key="header.id" :to="header.target">
    <button
      id="bm-button-move"
      type="button"
      :title="moveLabel"
      :aria-label="moveLabel"
      @click.stop="raised = !raised"
    >
      {{ raised ? '↓' : '↑' }}
    </button>
    <TemplatePicker />
  </Teleport>

  <Teleport v-for="entry in badges" :key="entry.id" :to="entry.button">
    <span class="bm-left-badge" :data-mm-relative="entry.relative ? '' : null" aria-hidden="true">
      <span>{{ entry.label }}</span>
    </span>
  </Teleport>
  <span
    v-if="detail"
    id="mm-palette-detail"
    class="pointer-events-none fixed z-mm-hint -translate-x-1/2 rounded-[3px] bg-[#102141] px-[6px] font-[Arial,sans-serif] text-[13px] leading-[24px] font-bold whitespace-nowrap text-white tabular-nums select-none"
    :style="detailPosition"
    aria-hidden="true"
  >
    {{ detail.remaining.toLocaleString() }}
  </span>
</template>
