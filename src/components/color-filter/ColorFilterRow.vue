<script setup>
// SPDX-License-Identifier: MPL-2.0
import { computed } from 'vue';
import ColorSwatch from '@/components/common/ColorSwatch.vue';
import MarbleIcon from '@/components/common/MarbleIcon.vue';
import PalettePicker from '@/components/color-filter/PalettePicker.vue';
import { t } from '@/i18n/index.js';
import { getHexColor } from '@/utils/colorPalette.js';

const props = defineProps({ color: { type: Object, required: true } });
const emit = defineEmits(['toggle-enabled', 'toggle-enhanced', 'enhance-only', 'toggle-excluded']);
const name = computed(() => t(props.color.colorInfo.name));
const remaining = computed(() => {
  const { stats, held } = props.color;
  return stats.totalRequired
    ? t('{n} left', { n: stats.needsCrosshair.toLocaleString() })
    : t(held ? 'On hold due to overlap' : 'Not used');
});
const detail = computed(() => {
  const { stats, colorInfo } = props.color;
  const description = [name.value, getHexColor(colorInfo.rgb).toUpperCase(), remaining.value];
  if (stats.totalRequired) {
    description.push(
      t('{done} / {total} pixels painted', {
        done: stats.painted.toLocaleString(),
        total: stats.totalRequired.toLocaleString(),
      }) +
        ' (' +
        stats.percentage +
        '%)',
      t('{n} wrong', { n: stats.wrong.toLocaleString() })
    );
  }
  if (!colorInfo.free) description.push(t('Select this color in the Wplace palette'));
  return description.join(' · ');
});
</script>

<template>
  <div
    :data-color-rgb="color.colorKey"
    class="col-span-full grid min-h-[43px] grid-cols-subgrid items-center border-b border-mm-line py-0.5 hover:bg-mm-subtle focus-within:bg-mm-subtle"
  >
    <PalettePicker :color="color">
      <span
        class="flex w-full min-w-0 items-center gap-2 pl-1 @max-[340px]/colors:gap-1 @max-[340px]/colors:pl-0.5"
        :title="detail"
      >
        <span class="relative flex shrink-0" :class="{ 'opacity-50': color.isDisabled }">
          <ColorSwatch :rgb="color.colorInfo.rgb" />
          <MarbleIcon
            v-if="!color.colorInfo.free"
            name="drop"
            class="absolute -right-1 -bottom-1 size-3.5 rounded-full bg-mm-surface p-px"
          />
        </span>
        <span class="min-w-0">
          <span
            class="block text-mm-label text-mm-text @max-[340px]/colors:text-mm-caption"
            :class="{ 'line-through': color.isDisabled }"
            >{{ name }}</span
          >
          <span
            v-if="color.stats.totalRequired"
            class="mm-caption hidden @max-[340px]/colors:block"
            >{{ color.stats.needsCrosshair.toLocaleString() }}</span
          >
          <span
            class="mm-caption block"
            :class="{ '@max-[340px]/colors:hidden': color.stats.totalRequired }"
            >{{ remaining }}</span
          >
        </span>
      </span>
    </PalettePicker>
    <button
      type="button"
      class="mm-quiet grid size-(--mm-compact) place-items-center justify-self-center"
      :class="{ 'text-mm-on-selected!': !color.isDisabled }"
      :aria-label="t('Show {color}', { color: name })"
      :aria-pressed="color.mixedVisibility ? 'mixed' : !color.isDisabled"
      :title="
        color.mixedVisibility
          ? t('Hidden on some templates')
          : t(color.isDisabled ? 'Show {color}' : 'Hide {color}', { color: name })
      "
      @click="emit('toggle-enabled')"
    >
      <MarbleIcon :name="color.mixedVisibility ? 'minus' : color.isDisabled ? 'hide' : 'eye'" />
    </button>
    <label
      class="mm-quiet relative grid size-(--mm-compact) place-items-center justify-self-center"
      :class="{ 'bg-mm-selected text-mm-on-selected!': color.isEnhanced }"
      :title="
        color.mixedEnhancement
          ? t('Enhanced on some templates')
          : t(color.isEnhanced ? 'Stop highlighting {color}' : 'Enhance {color}', { color: name })
      "
    >
      <input
        :id="'enhanced-' + color.colorKey"
        type="checkbox"
        class="absolute inset-0 size-full cursor-pointer appearance-none rounded-mm-small"
        :aria-label="t('Enhance {color}', { color: name })"
        :checked="color.isEnhanced"
        :indeterminate="color.mixedEnhancement"
        @change="emit('toggle-enhanced')"
      />
      <MarbleIcon
        :name="color.mixedEnhancement ? 'minus' : 'target'"
        class="pointer-events-none"
        :class="color.isEnhanced ? 'stroke-[2.5]' : 'text-mm-muted'"
      />
    </label>
    <button
      type="button"
      class="mm-quiet grid size-(--mm-compact) place-items-center justify-self-center"
      :class="{ 'bg-mm-selected text-mm-on-selected!': color.isSolo }"
      :title="t('Highlight only {color}', { color: name })"
      :aria-label="t('Highlight only {color}', { color: name })"
      :aria-pressed="color.isSolo"
      @click="emit('enhance-only')"
    >
      <MarbleIcon name="solo" />
    </button>
    <button
      type="button"
      class="mm-quiet grid size-(--mm-compact) place-items-center justify-self-center"
      :class="color.isExcluded ? 'text-mm-warning!' : 'text-mm-on-selected!'"
      :aria-label="t('Count {color} in progress', { color: name })"
      :aria-pressed="!color.isExcluded"
      :title="
        t(color.isExcluded ? 'Click to include in progress' : 'Click to exclude from progress')
      "
      @click="emit('toggle-excluded')"
    >
      <MarbleIcon :name="color.isExcluded ? 'excluded' : 'checked'" />
    </button>
  </div>
</template>
