<script setup>
/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * Modified work Copyright (c) 2025 lsy7851 and Marukyu Marble Contributors
 */
import { computed, ref } from 'vue';

defineOptions({ inheritAttrs: false });
const inputRef = ref(null);

defineExpose({
  focus: () => inputRef.value?.focus(),
  blur: () => inputRef.value?.blur(),
  el: inputRef,
});

const props = defineProps({
  modelValue: {
    type: [String, Number],
    default: '',
  },
  type: {
    type: String,
    default: 'text',
  },
  placeholder: {
    type: String,
    default: '',
  },
  id: {
    type: String,
    default: undefined,
  },
  readonly: {
    type: Boolean,
    default: false,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
  min: {
    type: [String, Number],
    default: undefined,
  },
  max: {
    type: [String, Number],
    default: undefined,
  },
  step: {
    type: [String, Number],
    default: undefined,
  },
  required: {
    type: Boolean,
    default: false,
  },
  variant: {
    type: String,
    default: 'default',
    validator: v => ['default', 'compact', 'coordinate'].includes(v),
  },
  noValidationStyle: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(['update:modelValue', 'input', 'keydown', 'keyup', 'keypress', 'focus', 'blur']);

const variantClasses = computed(() => {
  switch (props.variant) {
    case 'compact':
      return 'min-h-(--mm-compact)! py-1 pl-2 pr-8';
    case 'coordinate':
      return 'px-1.5 text-center font-mono tabular-nums';
    default:
      return 'px-3 py-1.5';
  }
});

function handleInput(event) {
  emit('update:modelValue', event.target.value);
  emit('input', event);
}
</script>

<template>
  <div class="relative min-w-0" :class="$attrs.class">
    <input
      ref="inputRef"
      v-bind="{ ...$attrs, class: undefined }"
      class="mm-field"
      :id="id"
      :type="type"
      :value="modelValue"
      :placeholder="placeholder"
      :readonly="readonly"
      :disabled="disabled"
      :min="min"
      :max="max"
      :step="step"
      :required="required"
      :class="[
        variantClasses,
        type === 'number' && 'mm-number',
        !noValidationStyle && 'user-invalid:border-mm-error',
      ]"
      @input="handleInput"
      @keydown="$emit('keydown', $event)"
      @keyup="$emit('keyup', $event)"
      @keypress="$emit('keypress', $event)"
      @focus="$emit('focus', $event)"
      @blur="$emit('blur', $event)" />
    <slot name="suffix" />
  </div>
</template>
