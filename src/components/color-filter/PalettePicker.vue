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
import MarbleIcon from '@/components/common/MarbleIcon.vue';
import { findSwatch } from '@/utils/wplacePalette.js';
import { useStatusStore } from '@/stores/statusStore.js';

const props = defineProps({ color: { type: Object, required: true } });
const status = useStatusStore();

function selectColor() {
  const button = findSwatch(props.color.colorKey);
  if (!button) {
    status.handleDisplayError(
      'Open the Wplace paint palette and check that this color is available.'
    );
    return;
  }
  button.click();
}
</script>

<template>
  <button
    v-if="!color.colorInfo.free"
    type="button"
    :aria-label="t('Select {color} in Wplace', { color: t(color.colorInfo.name) })"
    :title="t('Select this color in the Wplace palette')"
    class="mm-quiet inline-flex min-h-(--mm-compact) min-w-0 items-center justify-center text-left text-mm-label"
    :class="{ 'size-(--mm-compact) shrink-0': !$slots.default }"
    @click.stop="selectColor"
  >
    <slot><MarbleIcon name="drop" /></slot>
  </button>
  <slot v-else />
</template>
