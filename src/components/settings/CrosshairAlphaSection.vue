<template>
  <label class="flex min-h-(--mm-compact) items-center gap-3 text-mm-label tabular-nums">
    {{ t('Opacity') }}
    <input
      :aria-label="t('Crosshair opacity')"
      :value="alpha"
      type="range"
      min="50"
      max="255"
      class="mm-slider h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-mm-line"
      @input="updateAlpha"
    />
    <span>{{ percentage }}%</span>
  </label>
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
import { t } from '@/i18n/index.js';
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
