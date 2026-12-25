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

import { colorPalette, getColorKey } from '@/utils/colorPalette.js';
import { useStatusStore } from '@/stores/statusStore.js';

const props = defineProps({ color: { type: Object, required: true } });
const status = useStatusStore();

function selectColor() {
  const index = colorPalette.findIndex((entry, id) => id > 0 && getColorKey(entry.rgb) === props.color.colorKey);
  const button = document.querySelector(`button#color-${index}`);
  if (!button || button.disabled) {
    status.handleDisplayStatus('Open the Wplace paint palette and check that this color is available.');
    return;
  }
  button.click();
}
</script>

<template>
  <button
    v-if="!color.colorInfo.free"
    type="button"
    :aria-label="`Select ${color.colorInfo.name} in Wplace`"
    title="Select this color in the Wplace palette"
    class="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center text-xs opacity-80 hover:opacity-100"
    @click.stop="selectColor">💧</button>
</template>
