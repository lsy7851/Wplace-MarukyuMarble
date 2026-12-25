<template>
  <div class="rounded-xl border border-mm-bg-border bg-linear-to-br from-mm-bg-dark to-mm-bg-darkest p-4.5">
    <h3 class="m-0 mb-4 text-base font-semibold tracking-tight text-mm-text-muted">Crosshair Transparency</h3>

    <div class="flex flex-col gap-3">
      <input
        aria-label="Crosshair opacity"
        :value="alpha"
        type="range"
        min="50"
        max="255"
        class="mm-slider mm-alpha-slider w-full h-[6px] rounded-[3px] outline-none appearance-none bg-[linear-gradient(90deg,#475569,#94a3b8)] cursor-pointer"
        @input="updateAlpha" />

      <div class="mt-1 text-center text-lg font-bold tracking-tight text-mm-text-primary">{{ percentage }}%</div>
    </div>
  </div>
</template>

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
import { computed } from 'vue';

const props = defineProps({
  modelValue: {
    type: Object,
    required: true,
  },
});

const emit = defineEmits(['update:modelValue']);

// Get current alpha value
const alpha = computed(() => props.modelValue.alpha || 255);

// Calculate percentage
const percentage = computed(() => Math.round((alpha.value / 255) * 100));

// Update alpha value
function updateAlpha(event) {
  const newAlpha = parseInt(event.target.value);

  emit('update:modelValue', {
    ...props.modelValue,
    alpha: newAlpha,
  });
}
</script>
