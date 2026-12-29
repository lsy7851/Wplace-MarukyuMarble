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

import { markerColor } from '@/i18n/index.js';
import { computed } from 'vue';
import { shapeOffsets } from '@/composables/rendering/crosshairShape.js';

const props = defineProps({
  color: { type: Object, required: true },
  shape: { type: String, default: 'cross' },
  border: Boolean,
  enhancedSize: Boolean,
});

const size = computed(() => (props.enhancedSize ? 5 : 3));
const pixels = computed(() => {
  const center = Math.floor(size.value / 2);
  const { rgb, alpha } = props.color;
  const color = `rgba(${rgb.join(',')}, ${alpha / 255})`;
  const points = shapeOffsets(props.shape, center);
  const colored = new Set();
  for (let i = 0; i < points.length; i += 2) {
    colored.add((center + points[i + 1]) * size.value + center + points[i]);
  }
  return Array.from({ length: size.value ** 2 }, (_, index) => {
    const x = Math.abs((index % size.value) - center);
    const y = Math.abs(Math.floor(index / size.value) - center);
    if (!x && !y) return 'black';
    if (colored.has(index)) return color;
    if (x === 1 && y === 1 && props.border) return 'rgba(0,100,255,0.784)';
    return 'transparent';
  });
});
</script>

<template>
  <div class="flex flex-col items-center gap-3">
    <div
      id="bm-crosshair-preview"
      class="grid size-15 gap-px overflow-hidden rounded-xl border-2 border-mm-edge bg-[#475569] shadow-md"
      :class="enhancedSize ? 'grid-cols-5 grid-rows-5' : 'grid-cols-3 grid-rows-3'"
      aria-hidden="true"
    >
      <div
        v-for="(background, index) in pixels"
        :key="index"
        :style="{ background }"
        :class="{ 'border-2 border-white/40': background === 'black' }"
      />
    </div>
    <div class="text-base font-bold tracking-tight text-mm-text">{{ markerColor(color.name) }}</div>
  </div>
</template>
