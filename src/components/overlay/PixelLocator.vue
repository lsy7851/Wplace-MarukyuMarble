<script setup>
// SPDX-License-Identifier: MPL-2.0
import { usePixelLocator } from '@/composables/ui/usePixelLocator.js';

const { ring } = usePixelLocator();
</script>

<template>
  <div
    v-if="ring"
    id="bm-pixel-locator"
    :data-kind="ring.kind"
    aria-hidden="true"
    class="pointer-events-none fixed z-mm-locator -translate-x-1/2 -translate-y-1/2 rounded-[2px] border-[3px] shadow-[0_0_0_2px_white,0_0_0_4px_#0b162999,inset_0_0_0_1px_white,inset_0_0_0_3px_#0b162966]"
    :class="ring.kind === 'wrong' ? 'border-[#ef4444]' : 'border-[#1475e8]'"
    :style="{
      left: ring.x + 'px',
      top: ring.y + 'px',
      width: ring.size + 'px',
      height: ring.size + 'px',
    }"
  />
</template>
