<script setup>
/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { computed, ref, useTemplateRef } from 'vue';
import { useDraggable, useElementSize, useWindowSize } from '@vueuse/core';

const props = defineProps({
  initialPosition: Object,
  topBar: Object,
  fullDrag: Boolean,
});

const gutter = 8;
const panel = useTemplateRef('panel');
const viewport = useWindowSize({ type: 'visual' });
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

const panelStyle = computed(() => {
  const { x, y } = (moved.value ? position.value : props.initialPosition) ?? {};
  const width = viewport.width.value;
  const height = viewport.height.value;
  const left = offset(x, width, size.width.value);
  const bar = props.topBar;
  const overlapsBar = bar && left < (width + bar.width) / 2 &&
    left + size.width.value > (width - bar.width) / 2;
  const minimum = overlapsBar ? bar.height + 2 * gutter : gutter;
  return {
    left: `${left}px`,
    top: `${offset(y, height, size.height.value, minimum)}px`,
    maxWidth: `${width - 2 * gutter}px`,
    maxHeight: `${height - minimum - gutter}px`,
  };
});
</script>

<template>
  <div
    ref="panel"
    class="fixed flex flex-col font-sans tracking-tight text-mm-text-primary"
    :class="{ 'cursor-grabbing **:cursor-grabbing!': isDragging }"
    :style="panelStyle">
    <slot />
  </div>
</template>
