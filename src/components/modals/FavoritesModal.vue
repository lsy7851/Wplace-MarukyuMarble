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

import { nextTick, ref, useTemplateRef, watch } from 'vue';
import BaseModal from '@/components/modals/BaseModal.vue';
import BaseButton from '@/components/common/BaseButton.vue';
import FavoriteEditor from '@/components/favorites/FavoriteEditor.vue';
import FavoritesList from '@/components/favorites/FavoritesList.vue';
import { useLocationFavoritesStore } from '@/stores/locationFavoritesStore.js';
import { useCoordinateStore } from '@/stores/coordinateStore.js';
import { useNavigation } from '@/composables/ui/useNavigation.js';
import { isValidLatLng, isValidZoom, tileToLatLng } from '@/utils/coordinates.js';
import { pinIcon, pointerIcon } from '@@/old-src/icons.js';

defineProps({ mobileMode: Boolean });
const open = defineModel({ type: Boolean, default: false });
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

watch(open, (visible) => {
  if (!visible) return;
  draft.value = null;
  error.value = '';
  store.filterQuery = '';
  store.loadFavorites();
});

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
  } else open.value = false;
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
    open.value = false;
  });
}

function importFavorites() {
  if (
    confirm(
      'Copy these locations to Marukyu Marble’s synced favorites? The Skirk Marble list will stay unchanged.'
    )
  ) {
    run(async () => {
      if (await store.importFavorites()) store.filterQuery = '';
    });
  }
}

function clearFavorites() {
  if (confirm('Clear all Marukyu Marble favorites?')) run(store.clearAllFavorites);
}
</script>

<template>
  <BaseModal
    :model-value="open"
    :title="draft ? titles[draft.kind] : 'Favorites'"
    :mobile-mode="mobileMode"
    :close-on-esc="!busy"
    :show-close="!busy"
    @close="close"
  >
    <FavoriteEditor v-if="draft" :draft="draft" :busy="busy" @cancel="close" @save="save" />
    <div v-else class="flex flex-col gap-3 mm-landscape:gap-1.5">
      <p v-if="store.error || error" role="alert" class="text-sm text-red-300 wrap-anywhere">
        {{ store.error || error }}
      </p>
      <p v-if="!store.isLoaded && !store.error" role="status" class="text-sm text-mm-text-muted">
        Loading favorites…
      </p>
      <template v-if="store.isLoaded">
        <div class="grid grid-cols-[.9fr_1.1fr] gap-2 mm-landscape:grid-cols-3 mm-landscape:gap-1">
          <BaseButton
            variant="success"
            class="col-span-2 flex w-full items-center justify-center gap-2 mm-landscape:col-span-1 mm-landscape:px-1 mm-landscape:py-1 mm-landscape:text-[13px]"
            :disabled="busy"
            @click="capture('view')"
          >
            <span class="mm-landscape:hidden" aria-hidden="true" v-html="pinIcon"></span>
            Save current view
          </BaseButton>
          <button
            type="button"
            aria-label="Save selected pixel"
            :disabled="busy || !coords.hasCoords"
            class="flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-mm-bg-muted bg-mm-bg-border px-1 py-2 mm-landscape:py-1 text-[13px] font-semibold hover:enabled:bg-mm-bg-muted disabled:cursor-not-allowed disabled:opacity-55"
            @click="capture('pixel')"
          >
            <span
              class="shrink-0 max-[390px]:hidden mm-landscape:hidden"
              aria-hidden="true"
              v-html="pointerIcon"
            ></span>
            Selected pixel
          </button>
          <button
            type="button"
            :disabled="busy"
            class="min-h-10 cursor-pointer rounded-lg border border-mm-bg-muted bg-mm-bg-border px-1 py-2 mm-landscape:py-1 text-[13px] font-semibold hover:enabled:bg-mm-bg-muted disabled:opacity-55"
            @click="edit('manual')"
          >
            Link or coordinates
          </button>
          <p class="col-span-full text-center text-xs text-mm-text-secondary">
            <template v-if="coords.hasCoords"
              >Tile {{ coords.tileX }}, {{ coords.tileY }} · Pixel {{ coords.pixelX }},
              {{ coords.pixelY }}</template
            >
            <template v-else>Select a pixel on the map to save its position.</template>
          </p>
        </div>
        <FavoritesList
          ref="list"
          :busy="busy"
          @visit="visit"
          @rename="edit('rename', $event)"
          @remove="run(() => store.removeFavorite($event.lat, $event.lon))"
          @clear="clearFavorites"
        />
        <button
          v-if="store.importable.length"
          type="button"
          :disabled="busy"
          class="cursor-pointer rounded-md border border-mm-bg-muted px-3 py-2 text-sm text-blue-300 hover:bg-mm-bg-muted"
          @click="importFavorites"
        >
          Import Skirk favorites ({{ store.importable.length }})
        </button>
      </template>
    </div>
  </BaseModal>
</template>
