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
  minimized: Boolean,
});

const emits = defineEmits([ 'update:minimized' ]);

const minimized = computed({
  get: () => props.minimized,
  set: (value) => {
    emits('update:minimized', value);
  },
});

const toggleMinimized = () => {
  minimized.value = !minimized.value;
};
</script>
<template>
  <div
    id="bm-title-container"
    class="flex items-center justify-center gap-2">
    <button
      type="button"
      aria-controls="bm-overlay-body"
      :aria-expanded="!minimized"
      :aria-label="minimized ? 'Expand Marukyu Marble' : 'Minimize Marukyu Marble'"
      class="relative shrink-0 cursor-pointer size-10.5 text-[42px] leading-10.5 mm-landscape:size-8 mm-landscape:text-[32px] mm-landscape:leading-8 transition-transform duration-200 ease-in-out hover:scale-110"
      @click="toggleMinimized"
      :title="minimized ? 'Click to maximize' : 'Click to minimize'">
      ⑨
      <span
        aria-hidden="true"
        class="absolute -right-0.5 -bottom-0.5 hidden max-[480px]:flex size-4.5 items-center justify-center rounded-full border-2 border-mm-bg-darkest bg-mm-blue-dark text-sm font-bold leading-none text-white">
        {{ minimized ? '+' : '−' }}
      </span>
    </button>
    <h1 v-show="!minimized" class="font-black text-2xl max-[340px]:text-xl mm-landscape:text-xl">Marukyu Marble</h1>
  </div>
</template>
