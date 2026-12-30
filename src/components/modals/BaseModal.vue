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
import IconButton from '@/components/common/IconButton.vue';
import ModalPanel from '@/components/modals/ModalPanel.vue';

defineProps({
  /**
   * Control modal visibility
   */
  modelValue: {
    type: Boolean,
    default: false,
  },
  /**
   * Modal title
   */
  title: {
    type: String,
    default: '',
  },
  /**
   * Show close button
   */
  showClose: {
    type: Boolean,
    default: true,
  },
  /**
   * Close on ESC key
   */
  closeOnEsc: {
    type: Boolean,
    default: true,
  },
  /**
   * Mobile mode - compact modal layout
   */
  mobileMode: {
    type: Boolean,
    default: false,
  },
  wide: Boolean,
});

const emit = defineEmits(['update:modelValue', 'close']);

/**
 * Close modal
 */
function close() {
  emit('update:modelValue', false);
  emit('close');
}
</script>

<template>
  <ModalPanel
    :open="modelValue"
    :aria-label="title"
    :class="wide ? 'w-[804px]' : mobileMode ? 'w-mm-detail' : 'w-mm-dialog'"
    class="mm-panel"
    @escape="closeOnEsc && close()"
  >
    <div
      data-drag-handle
      class="drag-handle flex shrink-0 cursor-grab touch-none select-none items-center justify-between gap-2 border-b border-mm-line py-1.5 pr-2 pl-2.5 mm-landscape:py-1"
    >
      <h2 class="min-w-0 text-mm-title max-[390px]:text-mm-heading">
        <slot name="title">{{ title }}</slot>
      </h2>
      <div class="flex shrink-0 items-center gap-1">
        <slot name="actions" />
        <IconButton v-if="showClose" icon="cross" :title="t('Close')" @click="close" />
      </div>
    </div>
    <div
      class="mm-scrollbar min-h-0 overflow-y-auto overscroll-contain p-2.5"
      :class="wide ? 'max-[400px]:p-1.5' : mobileMode ? 'max-h-[60dvh]' : 'max-h-[70dvh]'"
    >
      <slot />
    </div>
    <div
      v-if="$slots.footer"
      class="flex shrink-0 flex-wrap justify-end gap-2 border-t border-mm-line px-2.5 py-2 mm-landscape:py-1.5"
    >
      <slot name="footer" />
    </div>
  </ModalPanel>
</template>
