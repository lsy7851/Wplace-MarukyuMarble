<script setup>
/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * Modified work Copyright (c) 2025 lsy7851 and Marukyu Marble Contributors
 */
import { computed } from 'vue';

const props = defineProps({
  variant: {
    type: String,
    default: 'primary',
  },
  active: {
    type: Boolean,
    default: false,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
  title: {
    type: String,
    default: '',
  },
  type: {
    type: String,
    default: 'button',
  },
});

defineEmits(['click']);

const dialogButton = 'px-5 py-2.5 rounded-lg text-sm font-semibold cursor-pointer transition-all duration-200 ease-in-out border-none bg-linear-to-br hover:not-disabled:-translate-y-px active:not-disabled:translate-y-0';
const actionButton = 'p-2 border-none rounded-lg cursor-pointer min-w-9 h-9 flex items-center justify-center text-white transition-all duration-200 hover:-translate-y-0.5 hover:brightness-110 bg-linear-to-br';
const bulkButton = 'px-4 py-2.5 border-none rounded-lg cursor-pointer font-semibold text-[0.9em] transition-all duration-200 hover:not-disabled:-translate-y-px';

const variantClasses = computed(() => {
  switch (props.variant) {
    case 'primary':
      return 'flex items-center justify-center gap-1 py-0.5 px-2 bg-mm-blue-btn rounded border-none cursor-pointer text-inherit transition-colors duration-250 whitespace-nowrap overflow-hidden text-ellipsis min-w-0 hover:bg-mm-blue-btn-hover active:bg-mm-blue-btn-active';

    case 'secondary':
      return [dialogButton, 'from-mm-bg-muted to-mm-bg-border text-mm-text-primary hover:not-disabled:from-mm-bg-light hover:not-disabled:to-mm-bg-muted hover:not-disabled:shadow-[0_4px_12px_rgba(71,85,105,0.3)]'];

    case 'success':
      return [dialogButton, 'from-mm-blue to-mm-blue-dark text-white hover:not-disabled:from-mm-blue-dark hover:not-disabled:to-mm-blue-darker hover:not-disabled:shadow-[0_4px_12px_rgba(59,130,246,0.4)]'];

    case 'toggle':
      return [
        'flex-1 px-3 py-2 border-none rounded-md cursor-pointer text-[13px] font-semibold transition-all duration-200 ease-in-out',
        props.active
          ? 'bg-linear-to-br from-mm-blue to-mm-blue-dark text-white shadow-[0_2px_8px_rgba(59,130,246,0.3)]'
          : 'bg-transparent text-mm-text-secondary hover:bg-mm-bg-dark hover:text-mm-text-muted',
      ];

    case 'action-success':
      return [actionButton, 'from-[#22c55e] to-[#16a34a]'];

    case 'action-blue':
      return [actionButton, 'from-mm-blue to-mm-blue-dark'];

    case 'action-danger':
      return [actionButton, 'from-mm-error to-mm-error-dark'];

    case 'bulk-enable':
      return [bulkButton, 'bg-linear-to-br from-mm-success to-mm-success-dark text-white hover:not-disabled:brightness-110'];

    case 'bulk-disable':
      return [bulkButton, 'bg-linear-to-br from-mm-bg-light to-mm-bg-muted text-mm-text-dim hover:not-disabled:brightness-110'];

    case 'bulk-danger':
      return [bulkButton, 'bg-mm-red text-white hover:not-disabled:bg-[#da190b]'];

    default:
      return '';
  }
});
</script>

<template>
  <button
    class="mm-icon"
    :type="type"
    :title="title"
    :disabled="disabled"
    :class="[
      variantClasses,
      disabled && 'opacity-50 cursor-not-allowed',
    ]"
    @click="!disabled && $emit('click', $event)"
  >
    <slot />
  </button>
</template>
