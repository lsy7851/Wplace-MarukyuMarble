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
import { ref, watch, onMounted } from 'vue';
import { storeToRefs } from 'pinia';
import { useLocationFavoritesStore } from '@/stores/locationFavoritesStore.js';
import { useLocationSearchStore } from '@/stores/locationSearchStore.js';
import { useNavigation } from '@/composables/ui/useNavigation.js';
import BaseInput from '@/components/common/BaseInput.vue';
import LocationItem from '@/components/location-search/LocationItem.vue';

const favoritesStore = useLocationFavoritesStore();
const locationSearchStore = useLocationSearchStore();
const { navigateToLocation } = useNavigation();

const isCollapsed = ref(Boolean(locationSearchStore.query.trim()));
const {
  filteredFavorites: favorites,
  count,
  filterQuery,
  importable,
  error,
} = storeToRefs(favoritesStore);
const navigationError = ref('');

watch(
  () => locationSearchStore.query,
  (value) => {
    isCollapsed.value = Boolean(value.trim());
  }
);
onMounted(() => favoritesStore.loadFavorites());

function handleClearAll() {
  if (confirm('Clear all Marukyu Marble favorites?')) favoritesStore.clearAllFavorites();
}

async function handleLocationClick(location) {
  navigationError.value = '';
  try {
    await navigateToLocation(location.lat, location.lon, location.zoom);
    locationSearchStore.close();
  } catch (e) {
    navigationError.value = e.message;
  }
}

async function importFavorites() {
  if (
    !confirm(
      'Copy these locations to Marukyu Marble’s synced favorites? The Skirk Marble list will stay unchanged.'
    )
  )
    return;
  if (await favoritesStore.importFavorites()) {
    filterQuery.value = '';
    isCollapsed.value = false;
  }
}
</script>

<template>
  <button
    v-if="importable.length"
    type="button"
    class="mt-3 w-full cursor-pointer rounded-md border border-mm-bg-muted px-3 py-2 text-sm text-mm-blue-light hover:bg-mm-bg-muted"
    @click="importFavorites"
  >
    Import Skirk favorites ({{ importable.length }})
  </button>
  <p v-if="error || navigationError" role="alert" class="mt-2 text-sm text-red-300">
    {{ error || navigationError }}
  </p>
  <div v-if="count > 0" class="mt-4 border-t border-white/10 pt-3">
    <!-- Header -->
    <div class="mb-3 flex items-center justify-between">
      <button
        type="button"
        class="flex cursor-pointer select-none items-center gap-2 font-semibold hover:text-mm-text-muted"
        :aria-expanded="!isCollapsed"
        @click="isCollapsed = !isCollapsed"
      >
        <span
          class="text-xs transition-transform duration-200 ease-in-out"
          :class="{ '-rotate-90': isCollapsed }"
          >▼</span
        >
        <span>⭐ Favorites</span>
        <span class="rounded-xl bg-mm-blue/30 px-2 py-0.5 text-xs font-semibold text-blue-300">{{
          count
        }}</span>
      </button>
      <button
        class="cursor-pointer rounded-md border border-mm-bg-muted bg-mm-bg-border px-3 py-1.5 font-mono text-xs text-mm-text-primary transition-all duration-180 ease-in-out hover:border-mm-error-dark hover:bg-mm-error-dark"
        @click="handleClearAll"
      >
        Clear All
      </button>
    </div>

    <!-- Filter Input -->
    <BaseInput
      v-if="!isCollapsed"
      v-model="filterQuery"
      class="mb-3"
      placeholder="Filter favorites..."
    />

    <!-- Favorites List -->
    <div
      v-if="!isCollapsed"
      class="mm-location-scrollbar flex max-h-75 flex-col gap-2 overflow-y-auto"
    >
      <div v-if="favorites.length === 0" class="p-4 text-center text-[13px] text-mm-text-secondary">
        No favorites match your filter
      </div>
      <LocationItem
        v-for="favorite in favorites"
        :key="[favorite.lat, favorite.lon].join(',')"
        :location="favorite"
        :show-remove="true"
        @click="handleLocationClick"
        @remove="favoritesStore.removeFavorite(favorite.lat, favorite.lon)"
      />
    </div>
  </div>
</template>
