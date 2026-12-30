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

import { t, locationDetail } from '@/i18n/index.js';
import { ref, useTemplateRef, watch } from 'vue';
import { useLocationFavoritesStore } from '@/stores/locationFavoritesStore.js';
import BaseInput from '@/components/common/BaseInput.vue';
import IconButton from '@/components/common/IconButton.vue';
import MarbleIcon from '@/components/common/MarbleIcon.vue';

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
  <div class="border-t border-mm-line pt-2 mm-landscape:pt-1">
    <p v-if="!store.count" class="py-2 text-center text-sm text-mm-secondary">
      {{ t('No saved locations yet') }}
    </p>
    <template v-else>
      <div class="flex items-center justify-between gap-2">
        <button
          type="button"
          class="mm-quiet inline-flex min-h-(--mm-compact) items-center gap-1 px-1 text-mm-label"
          :aria-expanded="!collapsed"
          @click="collapsed = !collapsed"
        >
          <MarbleIcon name="right" :class="{ 'rotate-90': !collapsed }" />
          {{ t('Saved') }}
          <span
            class="rounded-full bg-mm-selected px-2 py-0.5 text-mm-caption text-mm-on-selected"
            >{{ store.count }}</span
          >
        </button>
        <button
          type="button"
          :disabled="busy"
          class="min-h-(--mm-compact) cursor-pointer rounded-mm-small px-2 text-mm-label text-mm-error hover:bg-mm-error-bg"
          @click="$emit('clear')"
        >
          {{ t('Clear All') }}
        </button>
      </div>
      <template v-if="!collapsed">
        <label for="bm-filter-favorites" class="sr-only">{{ t('Filter favorites') }}</label>
        <BaseInput
          v-model="store.filterQuery"
          id="bm-filter-favorites"
          class="my-2 mm-landscape:my-1 mm-landscape:[&_input]:py-1.5"
          :placeholder="t('Filter favorites...')"
          @keydown="$event.key !== 'Escape' && $event.stopPropagation()"
          @keyup.stop
        />
        <div ref="destinations" class="flex flex-col divide-y divide-mm-line">
          <p
            v-if="!store.filteredFavorites.length"
            class="p-2 text-center text-sm text-mm-secondary"
          >
            {{ t('No favorites match your filter') }}
          </p>
          <div
            v-for="location in store.filteredFavorites"
            :key="positionKey(location)"
            class="flex items-center gap-1 py-1"
          >
            <button
              type="button"
              :data-position="positionKey(location)"
              :disabled="busy"
              class="min-w-0 flex-1 cursor-pointer rounded-mm-small p-2 text-left wrap-anywhere hover:bg-mm-hover"
              :title="t('Go to {name}', { name: location.primaryName })"
              :aria-label="t('Go to {name}', { name: location.primaryName })"
              @click="$emit('visit', location)"
            >
              <span class="block text-sm font-semibold">{{ location.primaryName }}</span>
              <span class="mt-0.5 block text-xs text-mm-secondary">
                {{
                  locationDetail(location.secondaryInfo) ||
                  location.lat.toFixed(6) + ', ' + location.lon.toFixed(6)
                }}
              </span>
              <span v-if="location.zoom != null" class="mm-caption mt-1 block"
                >{{ t('Zoom') }} {{ Number(location.zoom.toFixed(3)) }}</span
              >
            </button>
            <IconButton
              icon="edit"
              :disabled="busy"
              :title="t('Rename {name}', { name: location.primaryName })"
              @click="$emit('rename', location)"
            />
            <IconButton
              icon="trash"
              :disabled="busy"
              class="hover:bg-mm-error-bg! hover:text-mm-error!"
              :title="t('Remove {name} from favorites', { name: location.primaryName })"
              @click="$emit('remove', location)"
            />
          </div>
        </div>
      </template>
    </template>
  </div>
</template>
