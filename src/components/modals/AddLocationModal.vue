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
import { computed, ref, watch } from 'vue';
import { useLocationFavoritesStore } from '@/stores/locationFavoritesStore.js';
import { parseWplaceUrl } from '@/utils/coordinates.js';
import BaseModal from './BaseModal.vue';
import BaseInput from '@/components/common/BaseInput.vue';
import BaseButton from '@/components/common/BaseButton.vue';

const open = defineModel({ type: Boolean, default: false });
const favorites = useLocationFavoritesStore();
const locationName = ref('');
const locationLink = ref('');
const saving = ref(false);
const parsed = computed(() => parseWplaceUrl(locationLink.value));
const duplicate = computed(
  () => parsed.value && favorites.isFavorited(parsed.value.lat, parsed.value.lng)
);

watch(open, () => {
  locationName.value = '';
  locationLink.value = '';
});

async function handleSave() {
  const name = locationName.value.trim();
  if (saving.value || !name || !parsed.value || duplicate.value) return;
  const { lat, lng, zoom } = parsed.value;
  saving.value = true;
  const saved = await favorites.addFavorite({
    lat,
    lon: lng,
    zoom,
    primaryName: name,
    secondaryInfo: `Custom Location (${lat}, ${lng})`,
  });
  saving.value = false;
  if (saved) open.value = false;
}
</script>

<template>
  <BaseModal
    v-model="open"
    title="Add Custom Location"
    :show-close="!saving"
    :close-on-esc="!saving"
  >
    <form class="flex flex-col gap-4" @submit.prevent="handleSave">
      <!-- Name Input -->
      <div class="flex flex-col gap-1.5">
        <label class="text-[13px] font-semibold text-mm-text-muted" for="location-name"
          >Name:</label
        >
        <BaseInput
          id="location-name"
          v-model="locationName"
          placeholder="e.g., My House, My Art, Work"
        />
      </div>

      <!-- Link Input -->
      <div class="flex flex-col gap-1.5">
        <label class="text-[13px] font-semibold text-mm-text-muted" for="location-link"
          >Paste wplace.live link:</label
        >
        <BaseInput
          id="location-link"
          v-model="locationLink"
          placeholder="https://wplace.live/?lat=-19.037&lng=-42.420&zoom=16"
        />
      </div>

      <!-- Coordinates (read-only) -->
      <div class="flex flex-row gap-3">
        <div class="min-w-0 flex-1 flex flex-col gap-1.5">
          <label class="text-[13px] font-semibold text-mm-text-muted" for="location-lat"
            >Latitude:</label
          >
          <BaseInput
            id="location-lat"
            :model-value="parsed?.lat ?? ''"
            placeholder="e.g., -23.5506507"
            readonly
          />
        </div>
        <div class="min-w-0 flex-1 flex flex-col gap-1.5">
          <label class="text-[13px] font-semibold text-mm-text-muted" for="location-lon"
            >Longitude:</label
          >
          <BaseInput
            id="location-lon"
            :model-value="parsed?.lng ?? ''"
            placeholder="e.g., -46.6333824"
            readonly
          />
        </div>
      </div>

      <p v-if="locationLink && !parsed" role="alert" class="text-sm text-red-300">
        Enter a Wplace link with a valid coordinates and zoom.
      </p>
      <p v-else-if="duplicate" role="alert" class="text-sm text-mm-warning">
        This location is already in your favorites.
      </p>
      <p v-else-if="favorites.error" role="alert" class="text-sm text-red-300">
        {{ favorites.error }}
      </p>
      <div class="mt-2 flex flex-wrap justify-end gap-3">
        <BaseButton variant="secondary" :disabled="saving" @click="open = false">Cancel</BaseButton>
        <BaseButton
          type="submit"
          variant="success"
          :disabled="saving || !parsed || !locationName.trim() || duplicate"
          >Save to Favorites</BaseButton
        >
      </div>
    </form>
  </BaseModal>
</template>
