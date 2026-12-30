<script setup>
/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * Modified work Copyright (c) 2025 lsy7851 and Marukyu Marble Contributors
 */
import { t } from '@/i18n/index.js';
import { computed } from 'vue';

const props = defineProps({
  label: { type: String, default: '' },
  percentage: {
    type: Number,
    required: true,
  },
  variant: {
    type: String,
    default: 'default',
    validator: (v) => ['default', 'inline'].includes(v),
  },
});

const value = computed(() => Math.max(0, Math.min(props.percentage, 100)));
</script>

<template>
  <div
    role="progressbar"
    :aria-label="label || t('Template progress')"
    :aria-valuenow="value"
    class="min-w-0 overflow-hidden rounded-[3px] bg-mm-progress-track"
    :class="variant === 'inline' ? 'h-1' : 'h-1.5'"
  >
    <div
      class="h-full rounded-[3px] bg-mm-progress-fill motion-safe:transition-[width]"
      :style="{ width: value + '%' }"
    />
  </div>
</template>
