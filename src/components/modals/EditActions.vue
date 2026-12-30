<script setup>
// SPDX-License-Identifier: MPL-2.0
import BaseButton from '@/components/common/BaseButton.vue';
import { t } from '@/i18n/index.js';

defineProps({ busy: Boolean, disabled: Boolean });
const emit = defineEmits(['close', 'apply', 'save']);
</script>

<template>
  <div
    class="flex w-full items-center justify-end gap-1.5 [&>button]:whitespace-nowrap max-[360px]:[&>button]:px-2!"
  >
    <BaseButton variant="quiet" class="mr-auto" :disabled="busy" @click="emit('close')">
      {{ t('Close') }}
    </BaseButton>
    <BaseButton variant="secondary" :disabled="busy || disabled" @click="emit('apply')">
      {{ t('Apply') }}
    </BaseButton>
    <BaseButton :disabled="busy || disabled" @click="emit('save')">
      {{ t('Save and close') }}
    </BaseButton>
  </div>
</template>
