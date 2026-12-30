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

import { t, locationDetail, translateError } from '@/i18n/index.js';
import { computed, onMounted, ref, useTemplateRef } from 'vue';
import BaseInput from '@/components/common/BaseInput.vue';
import BaseButton from '@/components/common/BaseButton.vue';
import { useLocationFavoritesStore } from '@/stores/locationFavoritesStore.js';
import { parseMapPosition, parseWplaceUrl, WPLACE_CONSTANTS } from '@/utils/coordinates.js';

const props = defineProps({
  draft: { type: Object, required: true },
  busy: Boolean,
});
const emit = defineEmits(['cancel', 'save']);
const store = useLocationFavoritesStore();
const renaming = props.draft.kind === 'rename';
const manual = props.draft.kind === 'manual';
const name = ref(props.draft.location?.primaryName ?? '');
const nameInput = useTemplateRef('nameInput');
const link = ref('');
const latitude = ref('');
const longitude = ref('');
const zoom = ref('');
const linked = computed(() => Boolean(link.value.trim()));
const position = computed(() => {
  if (!manual) return props.draft.location;
  const point = linked.value
    ? parseWplaceUrl(link.value.trim())
    : parseMapPosition(latitude.value, longitude.value, zoom.value.trim() || null);
  return point && { lat: point.lat, lon: point.lng, zoom: point.zoom };
});
const problem = computed(() => {
  const point = position.value;
  if (point) {
    if (!renaming && store.isFavorited(point.lat, point.lon))
      return 'This location is already in your favorites.';
  } else if (linked.value) return 'Enter a Wplace link with valid coordinates and zoom.';
  else if (latitude.value && longitude.value)
    return 'Check the latitude (−90 to 90), longitude (−180 to 180) and zoom (−2 to 22).';
  return '';
});
const canSave = computed(
  () =>
    !props.busy &&
    name.value.trim() &&
    position.value &&
    !problem.value &&
    (!renaming || name.value.trim() !== props.draft.location.primaryName)
);

onMounted(() => {
  nameInput.value?.focus();
  if (renaming) nameInput.value?.el?.select();
});

function submit() {
  if (canSave.value) emit('save', { ...position.value, primaryName: name.value.trim() });
}

function handleKey(event) {
  if (event.isComposing || event.keyCode === 229 || event.key !== 'Escape') event.stopPropagation();
}
</script>

<template>
  <form class="flex flex-col gap-3" @submit.prevent="submit" @keydown="handleKey" @keyup.stop>
    <div
      v-if="!manual"
      class="rounded-lg border border-mm-line bg-mm-subtle/60 px-3 py-2 text-xs text-mm-secondary"
    >
      <p v-if="position.secondaryInfo" class="mb-1 wrap-anywhere">
        {{ locationDetail(position.secondaryInfo) }}
      </p>
      <p class="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
        <span>{{ position.lat.toFixed(6) }}, {{ position.lon.toFixed(6) }}</span>
        <span v-if="position.zoom != null" class="text-mm-info"
          >{{ t('Zoom') }} {{ Number(position.zoom.toFixed(3)) }}</span
        >
      </p>
    </div>
    <div class="space-y-1">
      <label for="location-name" class="text-sm font-semibold">{{ t('Name') }}</label>
      <BaseInput
        id="location-name"
        v-model="name"
        ref="nameInput"
        required
        :disabled="busy"
        :placeholder="t('e.g. My mural')"
      />
    </div>
    <template v-if="manual">
      <div class="space-y-1">
        <label class="text-sm font-semibold" for="location-link">{{ t('Wplace link') }}</label>
        <BaseInput
          id="location-link"
          v-model="link"
          :disabled="busy"
          placeholder="https://wplace.live/?lat=…&amp;lng=…"
        />
        <p class="text-xs text-mm-secondary">
          {{
            linked
              ? t('Clear the link to enter coordinates manually.')
              : t('Paste a link or enter coordinates below.')
          }}
        </p>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <div class="min-w-0 space-y-1">
          <label class="text-sm font-semibold" for="location-lat">{{ t('Latitude') }}</label>
          <BaseInput
            id="location-lat"
            :model-value="linked ? (position?.lat ?? '') : latitude"
            :readonly="linked"
            :disabled="busy"
            placeholder="37.5665"
            @update:model-value="latitude = $event"
          />
        </div>
        <div class="min-w-0 space-y-1">
          <label class="text-sm font-semibold" for="location-lon">{{ t('Longitude') }}</label>
          <BaseInput
            id="location-lon"
            :model-value="linked ? (position?.lon ?? '') : longitude"
            :readonly="linked"
            :disabled="busy"
            placeholder="126.978"
            @update:model-value="longitude = $event"
          />
        </div>
      </div>
      <div class="space-y-1">
        <label class="text-sm font-semibold" for="location-zoom"
          >{{ t('Zoom') }}
          <span class="text-xs font-normal text-mm-secondary">{{ t('(optional)') }}</span></label
        >
        <BaseInput
          id="location-zoom"
          :model-value="linked ? (position?.zoom ?? '') : zoom"
          :readonly="linked"
          :disabled="busy"
          :placeholder="
            t('Default ({min} to {max})', {
              min: WPLACE_CONSTANTS.MIN_ZOOM,
              max: WPLACE_CONSTANTS.MAX_ZOOM,
            })
          "
          @update:model-value="zoom = $event"
        />
      </div>
    </template>
    <p
      v-if="problem || store.error"
      role="alert"
      class="text-sm wrap-anywhere"
      :class="problem ? 'text-mm-warning' : 'text-mm-error'"
    >
      {{ translateError(problem || store.error) }}
    </p>
    <div class="mt-1 flex flex-wrap justify-end gap-2">
      <BaseButton variant="secondary" :disabled="busy" @click="emit('cancel')">{{
        t('Cancel')
      }}</BaseButton>
      <BaseButton type="submit" variant="primary" :disabled="!canSave">
        {{ t(renaming ? 'Save name' : 'Save to Favorites') }}
      </BaseButton>
    </div>
  </form>
</template>
