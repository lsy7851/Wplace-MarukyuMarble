<template>
  <div class="grid grid-cols-4 gap-1.5">
    <button
      v-for="color in predefinedColors"
      :key="color.name"
      type="button"
      class="color-button mm-quiet flex min-h-(--mm-control) flex-col items-center gap-1 rounded-mm-small border border-mm-line py-2 text-mm-caption aria-pressed:border-mm-action aria-pressed:bg-mm-selected aria-pressed:text-mm-on-selected"
      :aria-pressed="isColorSelected(color)"
      :title="'RGB(' + color.rgb.join(', ') + ')'"
      @click="selectColor(color)"
    >
      <ColorSwatch :rgb="color.rgb" />
      {{ markerColor(color.name) }}
    </button>
  </div>
  <div class="grid grid-cols-3 items-center gap-2">
    <label v-for="channel in ['r', 'g', 'b']" :key="channel" class="mm-caption flex flex-col gap-1">
      {{ channel.toUpperCase() }}
      <input
        v-model.number="customRgb[channel]"
        type="number"
        min="0"
        max="255"
        :placeholder="channel.toUpperCase()"
        class="mm-field mm-number px-2 tabular-nums"
        :class="{ 'border-mm-action': isCustomSelected }"
        @keydown="$event.key !== 'Escape' && $event.stopPropagation()"
        @keyup.stop
        @input="updateCustomColor"
      />
    </label>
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
import { markerColor } from '@/i18n/index.js';
import { ref, computed, watch } from 'vue';
import { CROSSHAIR_COLORS as predefinedColors } from '@/stores/settingsStore.js';
import ColorSwatch from '@/components/common/ColorSwatch.vue';

const props = defineProps({
  modelValue: {
    type: Object,
    required: true,
  },
});

const emit = defineEmits(['update:modelValue']);

// Custom RGB values
const customRgb = ref({
  r: props.modelValue.isCustom ? props.modelValue.rgb[0] : 255,
  g: props.modelValue.isCustom ? props.modelValue.rgb[1] : 255,
  b: props.modelValue.isCustom ? props.modelValue.rgb[2] : 255,
});

// Check if a color is selected
function isColorSelected(color) {
  return (
    JSON.stringify(color.rgb) === JSON.stringify(props.modelValue.rgb) && !props.modelValue.isCustom
  );
}

// Check if custom is selected
const isCustomSelected = computed(() => {
  return (
    props.modelValue.isCustom ||
    !predefinedColors.some((c) => JSON.stringify(c.rgb) === JSON.stringify(props.modelValue.rgb))
  );
});

function selectColor(color) {
  emit('update:modelValue', {
    ...color,
    isCustom: false,
    alpha: props.modelValue.alpha, // Preserve current alpha
  });
}

// Update custom color
function updateCustomColor() {
  const r = Math.max(0, Math.min(255, parseInt(customRgb.value.r) || 0));
  const g = Math.max(0, Math.min(255, parseInt(customRgb.value.g) || 0));
  const b = Math.max(0, Math.min(255, parseInt(customRgb.value.b) || 0));

  customRgb.value = { r, g, b };

  emit('update:modelValue', {
    name: `Custom RGB(${r}, ${g}, ${b})`,
    rgb: [r, g, b],
    alpha: props.modelValue.alpha,
    isCustom: true,
  });
}

// Watch for external changes to modelValue
watch(
  () => props.modelValue,
  (newVal) => {
    if (newVal.isCustom) {
      customRgb.value = {
        r: newVal.rgb[0],
        g: newVal.rgb[1],
        b: newVal.rgb[2],
      };
    }
  },
  { deep: true }
);
</script>
