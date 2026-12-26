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

import { ref, useTemplateRef, watch } from 'vue';
import { useLocationFavoritesStore } from '@/stores/locationFavoritesStore.js';
import BaseInput from '@/components/common/BaseInput.vue';
import { pencilIcon, deleteIcon } from '@@/old-src/icons.js';

defineProps({ busy: Boolean });
defineEmits(['visit', 'remove', 'clear', 'rename']);
const store = useLocationFavoritesStore();
const collapsed = ref(false);
const list = useTemplateRef('destinations');
const positionKey = ({ lat, lon }) => [lat, lon].join(',');

// Show imported favorites even if the list was collapsed before the import.
watch(
  () => store.count,
  (count, previous) => {
    if (count > previous) collapsed.value = false;
  }
);

function focusFavorite(location) {
  list.value?.querySelector(`[data-position="${positionKey(location)}"]`)?.focus();
}
defineExpose({ focusFavorite });
</script>

<template>
  <div class="border-t border-white/10 pt-3 mm-landscape:pt-1">
    <p v-if="!store.count" class="py-2 text-center text-sm text-mm-text-muted">
      No saved locations yet
    </p>
    <template v-else>
      <div class="flex items-center justify-between gap-2">
        <button
          type="button"
          class="flex cursor-pointer items-center gap-2 text-sm font-semibold hover:text-mm-text-muted"
          :aria-expanded="!collapsed"
          @click="collapsed = !collapsed"
        >
          <span
            aria-hidden="true"
            class="text-xs transition-transform"
            :class="{ '-rotate-90': collapsed }"
            >▼</span
          >
          Saved
          <span class="rounded-full bg-mm-blue/20 px-2 py-0.5 text-xs text-blue-300">{{
            store.count
          }}</span>
        </button>
        <button
          type="button"
          :disabled="busy"
          class="cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-medium text-mm-text-muted hover:bg-mm-error-dark hover:text-white"
          @click="$emit('clear')"
        >
          Clear All
        </button>
      </div>
      <template v-if="!collapsed">
        <label for="bm-filter-favorites" class="sr-only">Filter favorites</label>
        <BaseInput
          v-model="store.filterQuery"
          id="bm-filter-favorites"
          class="my-2 mm-landscape:my-1 mm-landscape:[&_input]:py-1.5"
          placeholder="Filter favorites..."
          @keydown="$event.key !== 'Escape' && $event.stopPropagation()"
          @keyup.stop
        />
        <div
          ref="destinations"
          class="mm-location-scrollbar flex max-h-75 flex-col gap-2 overflow-y-auto mm-short:max-h-none"
        >
          <p
            v-if="!store.filteredFavorites.length"
            class="p-4 text-center text-sm text-mm-text-secondary"
          >
            No favorites match your filter
          </p>
          <div
            v-for="location in store.filteredFavorites"
            :key="positionKey(location)"
            class="flex items-center gap-1 rounded-lg border border-white/10 bg-mm-bg-darkest/50 pr-1.5 transition-colors hover:bg-mm-bg-border/55"
          >
            <button
              type="button"
              :data-position="positionKey(location)"
              :disabled="busy"
              class="min-w-0 flex-1 cursor-pointer rounded-lg p-3 text-left wrap-anywhere hover:text-blue-300"
              :title="'Go to ' + location.primaryName"
              :aria-label="'Go to ' + location.primaryName"
              @click="$emit('visit', location)"
            >
              <span class="block text-sm font-semibold">{{ location.primaryName }}</span>
              <span class="mt-0.5 block text-xs text-mm-text-muted">
                {{
                  location.secondaryInfo || location.lat.toFixed(6) + ', ' + location.lon.toFixed(6)
                }}
              </span>
              <span v-if="location.zoom != null" class="mt-1 block text-xs text-blue-300"
                >Zoom {{ Number(location.zoom.toFixed(3)) }}</span
              >
            </button>
            <button
              type="button"
              class="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-mm-text-muted hover:bg-mm-bg-muted hover:text-white"
              :disabled="busy"
              :aria-label="'Rename ' + location.primaryName"
              title="Rename favorite"
              @click="$emit('rename', location)"
            >
              <span aria-hidden="true" v-html="pencilIcon"></span>
            </button>
            <button
              type="button"
              class="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-mm-text-muted hover:bg-mm-error-dark hover:text-white"
              :disabled="busy"
              :aria-label="'Remove ' + location.primaryName + ' from favorites'"
              title="Remove from favorites"
              @click="$emit('remove', location)"
            >
              <span aria-hidden="true" v-html="deleteIcon"></span>
            </button>
          </div>
        </div>
      </template>
    </template>
  </div>
</template>
