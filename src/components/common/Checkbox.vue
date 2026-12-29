<script setup>
/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * Modified work Copyright (c) 2025 lsy7851 and Marukyu Marble Contributors
 */
import { computed } from 'vue';
import MarbleIcon from '@/components/common/MarbleIcon.vue';

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  checked: {
    type: Boolean,
    default: undefined,
  },
  label: {
    type: String,
    default: '',
  },
  indeterminate: Boolean,
  disabled: {
    type: Boolean,
    default: false,
  },
  id: {
    type: String,
    default: undefined,
  },
  inputLabel: String,
});

const emit = defineEmits(['update:modelValue', 'change']);

const isChecked = computed(() => (props.checked !== undefined ? props.checked : props.modelValue));

function handleChange(event) {
  const value = event.target.checked;
  emit('update:modelValue', value);
  emit('change', event);
}
</script>

<template>
  <label
    :for="id"
    :class="[
      'inline-flex min-h-(--mm-compact) min-w-0 items-center gap-2 cursor-pointer select-none',
      disabled && 'opacity-50 cursor-not-allowed',
    ]"
  >
    <span class="relative grid size-[18px] shrink-0 place-items-center">
      <input
        :id="id"
        type="checkbox"
        class="peer size-full cursor-[inherit] appearance-none rounded-[3px] border border-mm-edge bg-mm-surface checked:border-mm-action checked:bg-mm-action indeterminate:border-mm-action indeterminate:bg-mm-action forced-colors:appearance-auto"
        :aria-label="inputLabel"
        :checked="isChecked"
        :indeterminate="indeterminate"
        :disabled="disabled"
        @change="handleChange"
      />
      <MarbleIcon
        :name="indeterminate ? 'minus' : 'check'"
        class="pointer-events-none absolute hidden text-mm-on-action peer-checked:block peer-indeterminate:block forced-colors:hidden!"
      />
    </span>
    <span v-if="label || $slots.default" class="min-w-0">
      <slot>{{ label }}</slot>
    </span>
  </label>
</template>
