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
import { t } from '@/i18n/index.js';
import { computed, reactive } from 'vue';
import { useCoordinateStore } from '@/stores/coordinateStore.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { useNavigation } from '@/composables/ui/useNavigation.js';
import BaseInput from '@/components/common/BaseInput.vue';
import BaseButton from '@/components/common/BaseButton.vue';
import MarbleIcon from '@/components/common/MarbleIcon.vue';

const props = defineProps({ destination: Boolean });
const coordinateStore = useCoordinateStore();
const status = useStatusStore();
const { flyToCoordinates } = useNavigation();
// Keep temporary navigation separate from the image's placement anchor.
const destinationFields = reactive({});
const fields = computed(() => (props.destination ? destinationFields : coordinateStore));
const prefix = computed(() => (props.destination ? 'bm-dest' : 'bm'));
const axes = [
  ['inputTileX', 'tx', 'Tile X', 2047],
  ['inputTileY', 'ty', 'Tile Y', 2047],
  ['inputPixelX', 'px', 'Pixel X', 999],
  ['inputPixelY', 'py', 'Pixel Y', 999],
];

function detect() {
  if (!coordinateStore.hasCoords) {
    alert(t('No pixel selected. Please select a pixel on the canvas first.'));
    return;
  }
  if (props.destination) {
    const { tileX, tileY, pixelX, pixelY } = coordinateStore;
    Object.assign(destinationFields, {
      inputTileX: tileX,
      inputTileY: tileY,
      inputPixelX: pixelX,
      inputPixelY: pixelY,
    });
  } else {
    coordinateStore.copyDetectedToInput();
  }
}

async function visit() {
  try {
    await flyToCoordinates(
      axes.map(([key]) => {
        const value = destinationFields[key];
        return value === undefined || value === '' ? null : Number(value);
      })
    );
  } catch (error) {
    status.handleDisplayError('Failed to navigate. ' + error.message);
  }
}
</script>

<template>
  <div :id="prefix + '-contain-coords'" class="flex flex-col gap-2">
    <div class="flex items-center justify-between gap-2">
      <span class="text-mm-label">{{ t(destination ? 'Destination' : 'Top-left pixel') }}</span>
      <BaseButton
        :id="prefix + '-button-coords'"
        variant="quiet"
        compact
        :title="t('Set the location to the pixel you\'ve selected')"
        @click="detect"
      >
        <MarbleIcon name="pointer" /> {{ t('Use selected pixel') }}
      </BaseButton>
    </div>
    <div :id="prefix + '-contain-inputs'" class="grid grid-cols-4 gap-2">
      <label
        v-for="[key, id, label, max] in axes"
        :key="key"
        class="mm-caption flex min-w-0 flex-col gap-1"
      >
        {{ t(label) }}
        <BaseInput
          :id="prefix + '-input-' + id"
          v-model="fields[key]"
          type="number"
          variant="coordinate"
          inputmode="numeric"
          :max="max"
          :min="0"
          :step="1"
          required
          no-validation-style
          placeholder="–"
          @keydown.stop
          @keyup.stop
        />
      </label>
    </div>
    <BaseButton v-if="destination" id="bm-button-flyto" @click="visit">
      <MarbleIcon name="location" /> {{ t('Go to coordinates') }}
    </BaseButton>
  </div>
</template>
