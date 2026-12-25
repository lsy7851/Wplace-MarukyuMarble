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
import { useLocationSearchStore } from '@/stores/locationSearchStore.js';
import { useLocationFavoritesStore } from '@/stores/locationFavoritesStore.js';
import { useNavigation } from '@/composables/ui/useNavigation.js';
import LocationItem from './LocationItem.vue';

const locationSearchStore = useLocationSearchStore();
const favoritesStore = useLocationFavoritesStore();
const { navigateToLocation } = useNavigation();

const results = computed(() => locationSearchStore.results);
const isLoading = computed(() => locationSearchStore.isLoading);
const error = computed(() => locationSearchStore.error);
const hasQuery = computed(() => locationSearchStore.hasQuery);
const hasResults = computed(() => locationSearchStore.hasResults);

async function handleLocationClick(location) {
  try {
    await navigateToLocation(Number(location.lat), Number(location.lon));
    locationSearchStore.close();
  } catch (e) {
    locationSearchStore.error = e.message;
  }
}

async function handleToggleFavorite(location) {
  await favoritesStore.toggleFavorite(location);
}

function isFavorited(location) {
  return favoritesStore.isFavorited(location.lat, location.lon);
}
</script>

<template>
  <div aria-live="polite" class="mm-location-scrollbar [--mm-scroll-size:8px] [&::-webkit-scrollbar-thumb:hover]:bg-mm-text-secondary/70 max-h-75 overflow-y-auto">
    <!-- Loading -->
    <div v-if="isLoading" class="p-6 text-center text-sm text-mm-blue">
      Searching...
    </div>

    <!-- Error -->
    <div v-else-if="error" class="p-6 text-center text-sm text-mm-error">
      {{ error }}
    </div>

    <!-- No results -->
    <div v-else-if="hasQuery && !hasResults" class="p-6 text-center text-sm text-mm-text-secondary">
      No results found
    </div>

    <!-- Results list -->
    <div v-else-if="hasResults" class="flex flex-col gap-2 overflow-x-hidden">
      <LocationItem
        v-for="(result, index) in results"
        :key="index"
        :location="result"
        :is-favorited="isFavorited(result)"
        @click="handleLocationClick"
        @toggle-favorite="handleToggleFavorite" />
    </div>
  </div>
</template>
