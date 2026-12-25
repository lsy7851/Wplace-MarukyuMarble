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
});

const gutter = 8;
const panel = useTemplateRef('panel');
const viewport = useWindowSize({ type: 'visual' });
const size = useElementSize(panel, undefined, { box: 'border-box' });
const moved = ref(false);

const { position, isDragging } = useDraggable(panel, {
  preventDefault: true,
  onStart(_, event) {
    return !!event.target.closest('[data-drag-handle]') && !event.target.closest('button');
  },
  onMove() {
    moved.value = true;
  },
});

// Keep the requested position so a temporary resize doesn't permanently move a panel.
// Panels without an initial position stay centered until the first drag.
function offset(requested, available, measured) {
  const space = available - measured;
  return Math.max(gutter, Math.min(requested ?? space / 2, space - gutter));
}

const panelStyle = computed(() => {
  const { x, y } = (moved.value ? position.value : props.initialPosition) ?? {};
  const width = viewport.width.value;
  const height = viewport.height.value;
  return {
    left: `${offset(x, width, size.width.value)}px`,
    top: `${offset(y, height, size.height.value)}px`,
    maxWidth: `${width - 2 * gutter}px`,
    maxHeight: `${height - 2 * gutter}px`,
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
