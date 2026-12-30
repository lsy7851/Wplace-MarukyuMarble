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

import { t, translateError } from '@/i18n/index.js';
import { nextTick, ref, useTemplateRef, watch } from 'vue';
import BaseModal from '@/components/modals/BaseModal.vue';
import BaseButton from '@/components/common/BaseButton.vue';
import FavoriteEditor from '@/components/favorites/FavoriteEditor.vue';
import FavoritesList from '@/components/favorites/FavoritesList.vue';
import { useLocationFavoritesStore } from '@/stores/locationFavoritesStore.js';
import { useCoordinateStore } from '@/stores/coordinateStore.js';
import { useNavigation } from '@/composables/ui/useNavigation.js';
import { isValidLatLng, isValidZoom, tileToLatLng } from '@/utils/coordinates.js';
import MarbleIcon from '@/components/common/MarbleIcon.vue';
import CoordinatesInput from '@/components/overlay/CoordinatesInput.vue';

const props = defineProps({ mobileMode: Boolean, active: Boolean });
const emit = defineEmits(['work']);
const showDestination = ref(false);
const store = useLocationFavoritesStore();
const coords = useCoordinateStore();
const { navigateToLocation } = useNavigation();
const list = useTemplateRef('list');
const draft = ref(null);
const busy = ref(false);
const error = ref('');
const titles = {
  view: 'Save current view',
  pixel: 'Save selected pixel',
  manual: 'Add location',
  rename: 'Rename favorite',
};

watch(
  () => props.active,
  (visible) => {
    // Editors are teleported above the workspace. Switching tabs must not
    // discard a location or replace its draft while a save is pending.
    if (!visible || draft.value || busy.value) return;
    error.value = '';
    store.loadFavorites();
  }
);

function edit(kind, location) {
  store.error = '';
  error.value = '';
  draft.value = { kind, location };
}

function close() {
  if (busy.value) return;
  if (draft.value) {
    draft.value = null;
    store.error = '';
  }
}

// Read the map at click time. Panning or selecting another pixel while
// typing a name must not change the location shown in the editor.
function capture(kind) {
  const map = window.mmmap;
  try {
    const zoom = map?.getZoom?.();
    if (kind === 'pixel' && coords.hasCoords) {
      const { tileX, tileY, pixelX, pixelY } = coords;
      const { lat, lng } = tileToLatLng(tileX, tileY, pixelX, pixelY);
      edit('pixel', {
        lat,
        lon: lng,
        zoom: isValidZoom(zoom) ? zoom : 19.5,
        secondaryInfo: `Tile ${tileX}, ${tileY} · Pixel ${pixelX}, ${pixelY}`,
      });
      return;
    }
    const center = map?.getCenter?.();
    if (kind === 'view' && isValidZoom(zoom) && center) {
      // MapLibre can return a longitude on a repeated copy of the world.
      const { lat, lng } = Math.abs(center.lng) > 180 && center.wrap ? center.wrap() : center;
      if (isValidLatLng(lat, lng)) {
        edit('view', { lat, lon: lng, zoom });
        return;
      }
    }
  } catch {
    // Wplace may be replacing its map while switching views.
  }
  error.value = 'The map is not ready. Wait for it to load and try again.';
}

async function run(action) {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  store.error = '';
  try {
    return await action();
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}

async function save(location) {
  const saved = await run(() =>
    draft.value.kind === 'rename'
      ? store.renameFavorite(draft.value.location, location.primaryName)
      : store.addFavorite(location)
  );
  if (!saved) return;
  store.filterQuery = '';
  draft.value = null;
  await nextTick();
  list.value?.focusFavorite(location);
}

function visit(location) {
  run(async () => {
    await navigateToLocation(location.lat, location.lon, location.zoom);
    emit('work');
  });
}

function importFavorites() {
  if (
    confirm(
      t(
        'Copy these locations to Marukyu Marble’s synced favorites? The Skirk Marble list will stay unchanged.'
      )
    )
  ) {
    run(async () => {
      if (await store.importFavorites()) store.filterQuery = '';
    });
  }
}

function clearFavorites() {
  if (confirm(t('Clear all {n} Marukyu Marble favorites?', { n: store.count })))
    run(store.clearAllFavorites);
}
</script>

<template>
  <div class="flex flex-col gap-2" :inert="!!draft">
    <p v-if="!draft && (store.error || error)" role="alert" class="wrap-anywhere text-mm-error">
      {{ translateError(store.error || error) }}
    </p>
    <p v-if="!store.isLoaded && !store.error" role="status" class="text-mm-secondary">
      {{ t('Loading favorites…') }}
    </p>
    <template v-if="store.isLoaded">
      <div class="grid grid-cols-2 gap-2">
        <BaseButton :aria-label="t('Save current view')" :disabled="busy" @click="capture('view')">
          <MarbleIcon name="location" /> {{ t('Save view') }}
        </BaseButton>
        <BaseButton
          variant="secondary"
          :aria-label="t('Save selected pixel')"
          :disabled="busy || !coords.hasCoords"
          @click="capture('pixel')"
        >
          <MarbleIcon name="pointer" /> {{ t('Save pixel') }}
        </BaseButton>
      </div>
      <p class="mm-caption text-center">
        <template v-if="coords.hasCoords">
          {{ t('Tile') }} {{ coords.tileX }}, {{ coords.tileY }} {{ t('· Pixel') }}
          {{ coords.pixelX }},
          {{ coords.pixelY }}
        </template>
        <template v-else>{{ t('Select a pixel on the map to save its position.') }}</template>
      </p>
      <div class="flex flex-col gap-1">
        <BaseButton
          variant="quiet"
          compact
          class="justify-start!"
          :disabled="busy"
          @click="edit('manual')"
        >
          <MarbleIcon name="plus" /> {{ t('Link or coordinates') }}
        </BaseButton>
        <BaseButton
          id="bm-go-coordinates"
          variant="quiet"
          compact
          class="justify-start!"
          :aria-expanded="showDestination"
          aria-controls="bm-destination"
          @click="showDestination = !showDestination"
        >
          <MarbleIcon name="target" /> {{ t('Go to coordinates') }}
          <MarbleIcon name="right" class="ml-auto" :class="{ 'rotate-90': showDestination }" />
        </BaseButton>
        <div
          id="bm-destination"
          v-show="showDestination"
          class="rounded-mm-medium bg-mm-subtle p-2"
        >
          <CoordinatesInput destination />
        </div>
      </div>
      <FavoritesList
        ref="list"
        :busy="busy"
        @visit="visit"
        @rename="edit('rename', $event)"
        @remove="run(() => store.removeFavorite($event.lat, $event.lon))"
        @clear="clearFavorites"
      />
      <BaseButton
        v-if="store.importable.length"
        variant="secondary"
        :disabled="busy"
        @click="importFavorites"
      >
        {{ t('Import Skirk favorites ({n})', { n: store.importable.length }) }}
      </BaseButton>
    </template>
    <BaseModal
      :model-value="!!draft"
      :title="draft ? t(titles[draft.kind]) : ''"
      :mobile-mode="mobileMode"
      :close-on-esc="!busy"
      :show-close="!busy"
      @close="close"
    >
      <FavoriteEditor v-if="draft" :draft="draft" :busy="busy" @cancel="close" @save="save" />
      <p v-if="error" role="alert" class="mt-2 wrap-anywhere text-mm-error">
        {{ translateError(error) }}
      </p>
    </BaseModal>
  </div>
</template>
