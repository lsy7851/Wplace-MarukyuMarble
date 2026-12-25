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

defineProps({
  location: { type: Object, required: true },
  isFavorited: Boolean,
  showRemove: Boolean,
});
defineEmits(['click', 'toggle-favorite', 'remove']);
</script>

<template>
  <div
    class="flex items-center gap-3 rounded-lg border border-white/10 bg-mm-bg-darkest/40 p-3 transition-colors hover:bg-mm-bg-border/55"
  >
    <button
      type="button"
      class="min-w-0 flex-1 cursor-pointer text-left wrap-anywhere"
      :title="'Go to ' + location.primaryName"
      @click="$emit('click', location)"
    >
      <span class="mb-1 block text-sm font-semibold text-mm-text-primary">{{
        location.primaryName
      }}</span>
      <span v-if="location.secondaryInfo" class="mb-0.5 block text-xs text-mm-text-muted">{{
        location.secondaryInfo
      }}</span>
      <span
        v-if="!showRemove && location.fullAddress"
        class="block truncate text-[11px] text-mm-text-secondary"
        >{{ location.fullAddress }}</span
      >
    </button>
    <button
      v-if="showRemove"
      type="button"
      class="size-8 shrink-0 cursor-pointer text-2xl font-bold text-mm-text-secondary hover:text-mm-error"
      title="Remove from favorites"
      :aria-label="'Remove ' + location.primaryName + ' from favorites'"
      @click="$emit('remove', location)"
    >
      ×
    </button>
    <button
      v-else
      type="button"
      class="size-8 shrink-0 cursor-pointer text-xl transition-colors hover:text-mm-warning"
      :class="isFavorited ? 'text-mm-warning' : 'text-mm-text-secondary'"
      :aria-pressed="isFavorited"
      :aria-label="isFavorited ? 'Remove from favorites' : 'Add to favorites'"
      :title="isFavorited ? 'Remove from favorites' : 'Add to favorites'"
      @click="$emit('toggle-favorite', location)"
    >
      ★
    </button>
  </div>
</template>
