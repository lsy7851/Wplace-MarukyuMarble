<script setup>
/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { computed, ref, useTemplateRef } from 'vue';
import { useDraggable, useElementSize } from '@vueuse/core';
import { usePaletteLayout } from '@/composables/ui/usePaletteLayout.js';

const props = defineProps({
  initialPosition: Object,
  topBar: Object,
  avoidPalette: Boolean,
  fullDrag: Boolean,
});

const gutter = 8;
const panel = useTemplateRef('panel');
const { viewport, spaceFor } = usePaletteLayout();
const size = useElementSize(panel, undefined, { box: 'border-box' });
const moved = ref(false);

const { position, isDragging } = useDraggable(panel, {
  preventDefault: true,
  onStart(_, event) {
    const { target } = event;
    if (event.button !== 0 || !event.isPrimary) return false;
    if (target.closest('button, input, label, textarea, select, a, [role="button"], [contenteditable], [data-no-drag]')) return false;
    if (target.closest('[data-drag-handle]')) return true;
    if (!props.fullDrag) return false;
    if (layout.value.scrollPanel && panel.value.scrollHeight > panel.value.clientHeight) return false;

    // Preserve scrolling and custom controls inside the overlay on short screens.
    for (let node = target; node && node !== panel.value; node = node.parentElement) {
      const { cursor, overflowY, overflowX } = getComputedStyle(node);
      if (['pointer', 'ns-resize', 'row-resize', 'text'].includes(cursor)) return false;
      if (['auto', 'scroll'].includes(overflowY) && node.scrollHeight > node.clientHeight) return false;
      if (['auto', 'scroll'].includes(overflowX) && node.scrollWidth > node.clientWidth) return false;
    }
    return true;
  },
  onMove() {
    moved.value = true;
  },
});

// Keep the requested position so a temporary resize doesn't permanently move a panel.
// Panels without an initial position stay centered until the first drag.
function offset(requested, available, measured, minimum = gutter) {
  const space = available - measured;
  return Math.max(minimum, Math.min(requested ?? space / 2, space - gutter));
}

const layout = computed(() => {
  const { x, y } = (moved.value ? position.value : props.initialPosition) ?? {};
  const width = viewport.width.value;
  const height = viewport.height.value;
  const left = offset(x, width, size.width.value);
  const { top, bottom } = props.avoidPalette
    ? spaceFor(left, size.width.value)
    : { top: 0, bottom: height };
  const bar = props.topBar;
  const overlapsBar = bar && left < (width + bar.width) / 2 &&
    left + size.width.value > (width - bar.width) / 2;
  const minimum = Math.max(top + gutter, overlapsBar ? bar.top + bar.height + 2 * gutter : 0);
  const maxHeight = Math.max(0, bottom - minimum - gutter);
  return {
    // Scroll the entire panel if the fixed header and actions would crowd out its body.
    scrollPanel: props.avoidPalette && maxHeight < 240,
    style: {
      left: `${left}px`,
      top: `${offset(y, bottom, size.height.value, minimum)}px`,
      maxWidth: `${width - 2 * gutter}px`,
      maxHeight: `${maxHeight}px`,
      // If even a single control cannot fit, let the user close the palette.
      visibility: props.avoidPalette && maxHeight < 24 ? 'hidden' : undefined,
    },
  };
});
</script>

<template>
  <div
    ref="panel"
    class="fixed flex flex-col font-sans tracking-tight text-mm-text-primary"
    :class="{
      'cursor-grabbing **:cursor-grabbing!': isDragging,
      'mm-scrollbar overflow-y-auto! overscroll-contain [&>*]:shrink-0': layout.scrollPanel,
    }"
    :style="layout.style">
    <slot />
  </div>
</template>
