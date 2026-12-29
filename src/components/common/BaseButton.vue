<script setup>
/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * Modified work Copyright (c) 2025 lsy7851 and Marukyu Marble Contributors
 */
const variants = {
  primary:
    'border-transparent bg-mm-action text-mm-on-action enabled:hover:bg-mm-action-hover enabled:active:bg-mm-action-press',
  secondary:
    'border-mm-line bg-mm-surface text-mm-text enabled:hover:bg-mm-hover enabled:active:bg-mm-pressed',
  quiet:
    'border-transparent text-mm-secondary enabled:hover:bg-mm-hover enabled:hover:text-mm-text enabled:active:bg-mm-pressed',
  danger:
    'border-transparent bg-mm-danger text-mm-on-danger enabled:hover:bg-mm-danger-hover enabled:active:bg-mm-danger-press',
};

defineProps({
  variant: { type: String, default: 'primary' },
  active: { type: Boolean, default: undefined },
  compact: Boolean,
  disabled: Boolean,
  type: { type: String, default: 'button' },
});
defineEmits(['click']);
</script>

<template>
  <button
    :type="type"
    :aria-pressed="active"
    :disabled="disabled"
    class="inline-flex min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-mm-small border text-mm-label motion-safe:transition-colors disabled:cursor-not-allowed disabled:border-mm-line disabled:bg-mm-off-fill disabled:text-mm-off-text"
    :class="[
      compact ? 'min-h-(--mm-compact) px-2' : 'min-h-(--mm-control) px-3',
      active
        ? 'border-mm-action bg-mm-selected text-mm-on-selected'
        : variants[variant] || variants.quiet,
      variant === 'toggle' && 'flex-1',
    ]"
    @click="$emit('click', $event)"
  >
    <slot />
  </button>
</template>
