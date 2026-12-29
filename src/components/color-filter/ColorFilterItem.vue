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

import BaseButton from '@/components/common/BaseButton.vue';
import MarbleIcon from '@/components/common/MarbleIcon.vue';
import PalettePicker from '@/components/color-filter/PalettePicker.vue';
import Checkbox from '@/components/common/Checkbox.vue';
import ColorSwatch from '@/components/common/ColorSwatch.vue';
import ProgressBar from '@/components/common/ProgressBar.vue';

// Props
defineProps({
  color: {
    type: Object,
    required: true,
  },
  listView: {
    type: Boolean,
    default: false,
  },
});

// Emits
const emit = defineEmits(['toggle-enabled', 'toggle-enhanced', 'toggle-excluded', 'enhance-only']);
</script>

<template>
  <div
    class="flex flex-wrap items-center gap-1 py-2"
    :class="listView ? 'px-1' : 'rounded-mm-medium border border-mm-line px-2'"
  >
    <button
      type="button"
      :aria-label="'Show ' + color.colorInfo.name"
      :aria-pressed="color.mixedVisibility ? 'mixed' : !color.isDisabled"
      class="mm-quiet flex min-h-(--mm-control) min-w-0 flex-1 basis-28 items-center gap-2 px-1 text-left"
      @click="emit('toggle-enabled')"
    >
      <span class="relative shrink-0">
        <ColorSwatch :rgb="color.colorInfo.rgb" size="lg" />
        <span
          v-if="color.isDisabled"
          class="absolute inset-0 grid place-items-center rounded-mm-small bg-mm-halo-outer/70 text-mm-halo-inner"
        >
          <MarbleIcon name="hide" />
        </span>
      </span>
      <span class="min-w-0">
        <span
          class="block truncate text-mm-label text-mm-text"
          :class="{ 'line-through': color.isDisabled }"
          >{{ color.colorInfo.name }}</span
        >
        <span class="mm-caption block">{{
          color.stats.totalRequired
            ? color.stats.needsCrosshair.toLocaleString() + ' left'
            : 'Not used'
        }}</span>
      </span>
    </button>
    <PalettePicker :color="color" />
    <span v-if="color.mixedVisibility || color.mixedEnhancement" class="mm-caption w-full px-1">
      {{ color.mixedVisibility ? 'Hidden on some templates' : 'Enhanced on some templates' }}
    </span>
    <div v-if="color.stats.totalRequired" class="mm-caption flex w-full items-center gap-1.5 px-1">
      <ProgressBar
        class="min-w-3 flex-1"
        :percentage="color.stats.percentage"
        :label="color.colorInfo.name"
        variant="inline"
      />
      <span
        >{{ color.stats.painted.toLocaleString() }}/{{
          color.stats.totalRequired.toLocaleString()
        }}
        ({{ color.stats.percentage }}%)</span
      >
    </div>
    <div class="flex w-full flex-wrap items-center justify-between gap-1 px-1 text-mm-caption">
      <Checkbox
        :id="(listView ? 'list-enhanced-' : 'enhanced-') + color.colorKey"
        :input-label="'Enhance ' + color.colorInfo.name"
        :checked="color.isEnhanced"
        :indeterminate="color.mixedEnhancement"
        :disabled="color.isDisabled"
        @change="emit('toggle-enhanced')"
        >Enhance</Checkbox
      >
      <BaseButton
        variant="quiet"
        compact
        :title="'Highlight only ' + color.colorInfo.name"
        @click="emit('enhance-only')"
        >Only</BaseButton
      >
    </div>
    <button
      type="button"
      class="mm-quiet flex min-h-(--mm-compact) w-full items-center gap-1.5 px-1 text-mm-caption"
      :class="{ 'text-mm-warning!': color.isExcluded }"
      :aria-label="'Count ' + color.colorInfo.name + ' in progress'"
      :aria-pressed="!color.isExcluded"
      :title="color.isExcluded ? 'Click to include in progress' : 'Click to exclude from progress'"
      @click="emit('toggle-excluded')"
    >
      <MarbleIcon :name="color.isExcluded ? 'minus' : 'checked'" />
      {{ color.isExcluded ? 'Excluded' : 'In progress total' }}
    </button>
  </div>
</template>
