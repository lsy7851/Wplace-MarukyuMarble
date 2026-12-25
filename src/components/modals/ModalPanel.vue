<script setup>
/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { inject } from 'vue';
import FloatingPanel from '@/components/common/FloatingPanel.vue';

defineOptions({ inheritAttrs: false });
defineProps({ open: Boolean });

const overlayRoot = inject('overlayRoot');
</script>

<template>
  <Teleport :to="overlayRoot">
    <Transition name="modal-fade">
      <FloatingPanel
        v-if="open"
        v-bind="$attrs"
        role="dialog"
        class="z-2147483646 overflow-hidden">
        <slot />
      </FloatingPanel>
    </Transition>
  </Teleport>
</template>
