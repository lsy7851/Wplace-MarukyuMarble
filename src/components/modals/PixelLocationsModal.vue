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
import { computed, ref } from 'vue';
import MarbleIcon from '@/components/common/MarbleIcon.vue';
import BaseModal from '@/components/modals/BaseModal.vue';
import ColorSwatch from '@/components/common/ColorSwatch.vue';
import { useDisplayedTemplates } from '@/composables/features/useDisplayedTemplates.js';
import { useCoordinateStore } from '@/stores/coordinateStore.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { useNavigation } from '@/composables/ui/useNavigation.js';
import { findColorByKey } from '@/utils/colorPalette.js';

const open = defineModel({ type: Boolean, default: false });
const props = defineProps({
  kind: {
    type: String,
    required: true,
    validator: (value) => ['wrong', 'missing'].includes(value),
  },
  mobileMode: Boolean,
});
const { tracked, progress } = useDisplayedTemplates();
const coordinates = useCoordinateStore();
const status = useStatusStore();
const { flyToCoordinates } = useNavigation();
const navigating = ref(false);
const title = computed(() => t(props.kind === 'wrong' ? 'Wrong Pixels' : 'Missing Pixels'));

const locations = computed(() => {
  if (!open.value) return [];
  const field = props.kind === 'wrong' ? 'firstWrongPixel' : 'firstMissingPixel';
  const rows = [];
  for (const [tile, stats] of progress.value) {
    const [tileX, tileY] = tile.split(',').map(Number);
    for (const [key, color] of Object.entries(stats.colorBreakdown)) {
      const count = color[props.kind];
      if (!count || !color[field]) continue;
      const [pixelX, pixelY] = color[field];
      rows.push({
        tileX,
        tileY,
        pixelX,
        pixelY,
        key,
        count,
        name: findColorByKey(key)?.name,
        rgb: key.split(',').map(Number),
      });
    }
  }
  return rows.sort(
    (a, b) =>
      b.count - a.count ||
      a.tileX - b.tileX ||
      a.tileY - b.tileY ||
      a.pixelY - b.pixelY ||
      a.pixelX - b.pixelX
  );
});

async function navigate(row) {
  if (navigating.value) return;
  navigating.value = true;
  coordinates.setInputCoords(row);
  try {
    await flyToCoordinates([row.tileX, row.tileY, row.pixelX, row.pixelY], 19.5, props.kind);
    open.value = false;
  } catch (error) {
    status.handleDisplayError('Could not navigate to this pixel. ' + error.message);
  } finally {
    navigating.value = false;
  }
}
</script>

<template>
  <BaseModal
    v-model="open"
    :id="`bm-${kind}-pixels-overlay`"
    :title="title"
    :mobile-mode="mobileMode"
  >
    <template #title>
      {{ title }}
      <span v-if="locations.length" class="text-sm font-normal text-mm-secondary">
        ({{
          t(locations.length === 1 ? '{count} location' : '{count} locations', {
            count: locations.length.toLocaleString(),
          })
        }})
      </span>
    </template>

    <div class="text-sm text-mm-secondary">
      <p v-if="!tracked.length" class="py-2 text-center">
        {{ t('Create or enable a template to inspect pixels.') }}
      </p>
      <p v-else-if="!progress.size" class="py-2 text-center">
        {{ t('Move the map to an enabled template to load its tiles.') }}
      </p>
      <p v-else-if="!locations.length" class="py-2 text-center">
        {{
          t(
            kind === 'wrong'
              ? 'No wrong pixels found in the loaded tiles.'
              : 'No missing pixels found in the loaded tiles.'
          )
        }}
      </p>
      <div v-else class="flex flex-col gap-2">
        <button
          v-for="row in locations"
          :key="`${row.tileX},${row.tileY}:${row.key}`"
          :disabled="navigating"
          :title="t('Go to pixel {x}, {y}', { x: row.pixelX, y: row.pixelY })"
          class="flex cursor-pointer items-center gap-2 rounded-lg border border-mm-line bg-mm-subtle p-2 text-left hover:bg-mm-line disabled:cursor-wait"
          @click="navigate(row)"
        >
          <ColorSwatch :rgb="row.rgb" />
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-semibold text-mm-text">
              {{ t('Tile') }} {{ row.tileX }}, {{ row.tileY }} {{ t('· Pixel') }} {{ row.pixelX }},
              {{ row.pixelY }}
            </span>
            <span class="block text-xs wrap-anywhere">
              {{
                t(
                  kind === 'wrong'
                    ? row.count === 1
                      ? '{count} wrong pixel'
                      : '{count} wrong pixels'
                    : row.count === 1
                      ? '{count} missing pixel'
                      : '{count} missing pixels',
                  { count: row.count.toLocaleString() }
                )
              }}
              · {{ t(row.name) }} RGB({{ row.key }})
            </span>
          </span>
          <MarbleIcon name="location" />
        </button>
      </div>
    </div>
    <template #footer>
      <span class="text-xs text-mm-secondary">
        {{
          t(
            kind === 'wrong'
              ? 'Each row links to the first wrong pixel of that color in a loaded tile. Colors excluded from progress are included.'
              : 'Each row links to the first missing pixel of that color in a loaded tile. Colors excluded from progress are included.'
          )
        }}
      </span>
    </template>
  </BaseModal>
</template>
