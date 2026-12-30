<script setup>
// SPDX-License-Identifier: MPL-2.0
import { computed } from 'vue';
import { t } from '@/i18n/index.js';
import BaseButton from '@/components/common/BaseButton.vue';
import MarbleIcon from '@/components/common/MarbleIcon.vue';

const mode = defineModel({ type: String, required: true });
const props = defineProps({
  report: { type: Object, required: true },
  disabled: Boolean,
});
defineEmits(['convert']);

const options = [
  ['nearest', 'Closest color'],
  ['transparent', 'Transparent'],
  ['original', 'Keep original'],
];

const warning = computed(
  () => mode.value === 'original' || (mode.value === 'transparent' && !props.report.supportedPixels)
);
const explanation = computed(() => {
  if (mode.value === 'original')
    return t('These colors cannot be painted in Wplace. Progress may never reach 100%.');
  if (mode.value === 'transparent')
    return props.report.supportedPixels
      ? t('Only unsupported pixels become transparent and are excluded from progress.')
      : t('Making these pixels transparent leaves nothing to paint.');
  return props.report.hasPartialAlpha
    ? t('Unsupported pixels become opaque and use the nearest Wplace color, including paid colors.')
    : t('Only unsupported colors change. Both free and paid Wplace colors are used.');
});
</script>

<template>
  <fieldset
    id="bm-import-colors"
    class="min-w-0 border-b border-mm-line pb-1"
    :disabled="disabled"
    aria-describedby="bm-import-colors-description"
  >
    <legend class="mb-1.5 flex items-center gap-1.5 text-mm-label text-mm-warning">
      <MarbleIcon name="palette" />
      {{
        t('Pixels outside the Wplace palette · {n}', {
          n: report.unsupportedPixels.toLocaleString(),
        })
      }}
    </legend>
    <div class="grid grid-cols-3 gap-1.5">
      <label
        v-for="[value, label] of options"
        :key="value"
        class="relative flex min-w-0 flex-col gap-1 rounded-mm-small border p-1 text-center text-mm-caption wrap-anywhere"
        :class="[
          mode === value
            ? 'border-mm-action bg-mm-selected text-mm-on-selected'
            : 'border-mm-line hover:bg-mm-hover',
          disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        ]"
      >
        <img
          :src="report.previews[value]"
          alt=""
          class="h-14 w-full rounded-[3px] bg-[conic-gradient(var(--color-mm-line)_25%,var(--color-mm-surface)_0_50%,var(--color-mm-line)_0_75%,var(--color-mm-surface)_0)] bg-size-[12px_12px] object-contain [image-rendering:pixelated]"
        />
        <input
          v-model="mode"
          type="radio"
          name="mm-import-color"
          :value="value"
          class="absolute top-2 left-2 size-4 cursor-[inherit] rounded-full bg-mm-surface accent-mm-action"
          @keydown.stop
          @keyup.stop
        />
        {{ t(label) }}
      </label>
    </div>
    <p
      id="bm-import-colors-description"
      role="status"
      class="mt-1.5 text-mm-caption"
      :class="warning ? 'text-mm-warning' : 'text-mm-secondary'"
    >
      {{ explanation }}
    </p>
    <div class="mt-1 flex flex-wrap items-center justify-between gap-x-1">
      <BaseButton
        id="bm-button-convert"
        compact
        variant="quiet"
        :title="t('Open external color converter')"
        :disabled="disabled"
        @click="$emit('convert')"
      >
        {{ t('Color converter') }} <MarbleIcon class="-rotate-45" name="arrow" />
      </BaseButton>
      <span class="mm-caption">{{ t('After conversion, use Change image.') }}</span>
    </div>
  </fieldset>
</template>
