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

import { onMounted, onUnmounted } from 'vue';
import ModalPanel from '@/components/modals/ModalPanel.vue';

const props = defineProps({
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
   * Close on backdrop click
   */
  closeOnBackdrop: {
    type: Boolean,
    default: false,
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
});

const emit = defineEmits([ 'update:modelValue', 'close' ]);

/**
 * Close modal
 */
function close() {
  emit('update:modelValue', false);
  emit('close');
}

/**
 * Handle ESC key
 */
function handleEscKey(event) {
  if (props.closeOnEsc && event.key === 'Escape' && props.modelValue) {
    close();
  }
}

// Lifecycle
onMounted(() => {
  document.addEventListener('keydown', handleEscKey);
});

onUnmounted(() => {
  document.removeEventListener('keydown', handleEscKey);
});
</script>

<template>
  <ModalPanel
    :open="modelValue"
    :aria-label="title"
    :class="mobileMode ? 'w-[350px] text-xs' : 'w-[480px]'"
    class="bg-mm-bg-dark/92 rounded-[14px] shadow-[0_25px_50px_-12px_rgba(0,0,0,0.7),0_0_0_1px_rgba(255,255,255,0.05)] border border-mm-bg-border backdrop-blur-[14px] select-none">
    <!-- Drag Handle -->
    <div
      data-drag-handle
      :class="mobileMode ? 'h-6 before:w-10 before:h-1' : 'h-7 before:w-14 before:h-1.5'"
      class="drag-handle shrink-0 cursor-grab touch-none mb-[0.4em] mm-landscape:mb-0 mm-landscape:h-5 bg-linear-to-br from-mm-bg-muted/60 to-mm-bg-light/55 w-full rounded-t-[14px] opacity-95 flex items-center justify-center before:rounded-[6px] before:bg-[linear-gradient(90deg,#94a3b8,#cbd5e1)] before:opacity-70"></div>

    <!-- Header -->
    <div
      :class="mobileMode ? 'px-3 pt-2' : 'px-4 pt-3'"
      class="flex shrink-0 items-center justify-between gap-2 mm-landscape:pt-1">
      <h3
        :class="{ 'text-[15px]!': mobileMode }"
        class="m-0 text-lg font-extrabold tracking-[0.04em] text-mm-text-bright max-[390px]:text-base">
        <slot name="title">{{ title }}</slot>
      </h3>
      <div class="flex shrink-0 gap-2 items-center">
        <slot name="actions"></slot>
        <button
          v-if="showClose"
          aria-label="Close"
          :class="mobileMode ? 'py-[6px] px-[8px] text-[11px]' : 'px-2.5 py-2 text-[13px]'"
          class="border border-mm-bg-muted rounded-lg bg-mm-bg-border text-mm-text-primary font-mono cursor-pointer transition-all duration-[0.18s] ease-in-out hover:bg-mm-bg-muted hover:-translate-y-px active:bg-mm-bg-border active:translate-y-0"
          @click="close">
          ✕
        </button>
      </div>
    </div>

    <!-- Body -->
    <div
      :class="mobileMode ? 'px-3 pt-2 pb-3 max-h-[60dvh]' : 'px-4 pt-3 pb-4 max-h-[70dvh]'"
      class="mm-scrollbar min-h-0 overflow-y-auto overscroll-contain">
      <slot></slot>
    </div>

    <!-- Footer -->
    <div
      v-if="$slots.footer"
      :class="mobileMode ? 'px-3 py-2' : 'px-4 py-3'"
      class="border-t border-white/10 mm-landscape:py-1.5 flex flex-wrap shrink-0 justify-end gap-2">
      <slot name="footer"></slot>
    </div>
  </ModalPanel>
</template>
