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

import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useDraggable } from '@vueuse/core';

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

// Modal and drag handle refs
const modalRef = ref(null);
const dragHandleRef = ref(null);

// Calculate initial centered position
const initialPosition = computed(() => ({
  x: Math.max(100, (window.innerWidth - 480) / 2), // 480px is approximate modal width
  y: Math.max(100, (window.innerHeight - 400) / 2), // Approximate modal height
}));

// Draggable setup using VueUse
const { x, y, style: draggableStyle, isDragging } = useDraggable(modalRef, {
  initialValue: initialPosition.value,
  preventDefault: true,
  handle: dragHandleRef,
});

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

// Reset position when modal opens
watch(() => props.modelValue, (isOpen) => {
  if (isOpen) {
    x.value = initialPosition.value.x;
    y.value = initialPosition.value.y;
  }
});
</script>

<template>
  <Transition name="modal-fade">
    <div
      v-if="modelValue"
      class="fixed top-0 left-0 w-full h-full z-2147483646 pointer-events-none flex items-center justify-center">
      <div
        ref="modalRef"
        :class="[
          isDragging && 'cursor-grabbing **:cursor-grabbing!',
          mobileMode ? 'w-[min(350px,96vw)] max-h-[70vh] text-xs' : 'w-[min(480px,94vw)]',
        ]"
        :style="draggableStyle"
        class="fixed bg-mm-bg-dark/92 text-mm-text-primary rounded-[14px] shadow-[0_25px_50px_-12px_rgba(0,0,0,0.7),0_0_0_1px_rgba(255,255,255,0.05)] border border-mm-bg-border backdrop-blur-[14px] flex flex-col select-none overflow-hidden pointer-events-auto">
        <!-- Drag Handle -->
        <div
          ref="dragHandleRef"
          :class="[
            isDragging ? 'cursor-grabbing' : 'cursor-grab',
            mobileMode ? 'h-[24px] before:w-[40px] before:h-[4px]' : 'h-7 before:w-[56px] before:h-[6px]',
          ]"
          class="drag-handle mb-[0.4em] bg-linear-to-br from-mm-bg-muted/60 to-mm-bg-light/55 w-full rounded-t-[14px] opacity-95 flex items-center justify-center before:rounded-[6px] before:bg-[linear-gradient(90deg,#94a3b8,#cbd5e1)] before:opacity-70"></div>

        <!-- Header -->
        <div
          :class="mobileMode ? 'px-[12px] pt-[8px]' : 'px-4 pt-3'"
          class="flex items-center justify-between">
          <h3
            :class="{ 'text-[15px]!': mobileMode }"
            class="m-0 text-lg font-extrabold tracking-[0.04em] text-mm-text-bright">
            <slot name="title">{{ title }}</slot>
          </h3>
          <div class="flex gap-2 items-center">
            <slot name="actions"></slot>
            <button
              v-if="showClose"
              :class="mobileMode ? 'py-[6px] px-[8px] text-[11px]' : 'px-2.5 py-2 text-[13px]'"
              class="border border-mm-bg-muted rounded-lg bg-mm-bg-border text-mm-text-primary font-mono cursor-pointer transition-all duration-[0.18s] ease-in-out hover:bg-mm-bg-muted hover:-translate-y-px active:bg-mm-bg-border active:translate-y-0"
              @click="close">
              ✕
            </button>
          </div>
        </div>

        <!-- Body -->
        <div
          :class="mobileMode ? 'px-[12px] pt-[8px] pb-[12px] max-h-[calc(70vh-100px)]' : 'px-4 pt-3 pb-4'"
          class="overflow-auto flex-1">
          <slot></slot>
        </div>

        <!-- Footer -->
        <div
          v-if="$slots.footer"
          :class="mobileMode ? 'px-[12px] py-[8px]' : 'px-4 py-3'"
          class="border-t border-white/10 flex justify-end gap-2">
          <slot name="footer"></slot>
        </div>
      </div>
    </div>
  </Transition>
</template>
