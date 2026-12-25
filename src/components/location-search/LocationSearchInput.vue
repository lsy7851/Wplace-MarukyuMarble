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

import { ref, onMounted } from 'vue';
import BaseInput from '@/components/common/BaseInput.vue';
import { useLocationSearchStore } from '@/stores/locationSearchStore.js';
import { endpoint } from '@/utils/placeSearch.js';

const search = useLocationSearchStore();
const host = new URL(endpoint).hostname;
const inputRef = ref(null);

onMounted(() => inputRef.value?.focus());

function handleClear() {
  search.clearAll();
  inputRef.value?.focus();
}

function handleInput(event) {
  if (!event.isComposing) search.search(event.target.value);
}

function handleKeydown(event) {
  if (event.isComposing || event.keyCode === 229) {
    event.stopPropagation();
    return;
  }
  if (event.key === 'Escape') return;
  event.stopPropagation();
  if (event.key === 'Enter') {
    event.preventDefault();
    search.search(event.target.value, true);
  }
}
</script>

<template>
  <div class="mb-3">
    <BaseInput
      ref="inputRef"
      :model-value="search.query"
      class="[&_input]:pr-10"
      placeholder="Search for a place..."
      @input="handleInput"
      @compositionstart="search.cancelPending"
      @compositionend="handleInput"
      @keydown="handleKeydown"
      @keyup.stop
      @keypress.stop
    >
      <template #suffix>
        <button
          v-if="search.query"
          type="button"
          class="absolute right-2 top-1/2 flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border-none bg-mm-bg-light/30 text-base leading-none text-mm-text-muted hover:bg-mm-error/30 hover:text-red-300"
          title="Clear search"
          aria-label="Clear search"
          @click="handleClear"
        >
          ✕
        </button>
      </template>
    </BaseInput>
    <p class="mt-1 text-[11px] text-mm-text-secondary wrap-anywhere">
      Searches go to {{ host }} ·
      <a
        class="underline"
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noopener noreferrer"
        >© OpenStreetMap contributors</a
      >
    </p>
  </div>
</template>
