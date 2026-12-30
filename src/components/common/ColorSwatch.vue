<script setup>
/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * Modified work Copyright (c) 2025 lsy7851 and Marukyu Marble Contributors
 */
import { useToolStore } from '@/stores/toolStore.js';
import { colorPalette, findColorByRGB } from '@/utils/colorPalette.js';
import { computed } from 'vue';

const tools = useToolStore();
const number = computed(() => colorPalette.indexOf(findColorByRGB(props.rgb)));
const props = defineProps({
  rgb: {
    type: Array,
    required: true,
  },
  size: {
    type: String,
    default: 'md',
    validator: (v) => ['sm', 'md', 'lg'].includes(v),
  },
});

const sizeClass = computed(() => {
  switch (props.size) {
    case 'sm':
      return 'w-3.5 h-3.5 rounded-[3px] border border-mm-halo-outer/30';
    case 'lg':
      return 'size-8 rounded-md border border-mm-halo-outer/30';
    default:
      return 'w-6 h-6 rounded border-2 border-mm-halo-outer/30';
  }
});

const bgStyle = computed(() => ({
  background: `rgb(${props.rgb[0]}, ${props.rgb[1]}, ${props.rgb[2]})`,
}));
</script>

<template>
  <span :class="['inline-block shrink-0 ring-1 ring-mm-halo-inner/60', sizeClass]" :style="bgStyle"
    ><span
      v-if="tools.current.contrast && number > 0"
      class="grid h-full place-items-center text-[10px] font-bold text-white [text-shadow:0_1px_2px_black,0_-1px_2px_black,1px_0_2px_black,-1px_0_2px_black]"
      >{{ number }}</span
    ></span
  >
</template>
