<script setup>
// SPDX-License-Identifier: MPL-2.0
import MarbleIcon from '@/components/common/MarbleIcon.vue';

// A native details element owns its open state. Controlled sections use a
// button so they can still be opened by other actions (e.g. saving a place).
defineProps({ expanded: { type: Boolean, default: undefined } });
</script>

<template>
  <component
    :is="expanded === undefined ? 'summary' : 'button'"
    :type="expanded === undefined ? undefined : 'button'"
    :aria-expanded="expanded"
    class="mm-quiet flex min-h-(--mm-compact) w-full min-w-0 list-none items-center gap-1.5 px-1 text-left text-mm-label [&::-webkit-details-marker]:hidden"
  >
    <MarbleIcon
      name="right"
      class="[details[open]>summary>&]:rotate-90"
      :class="{ 'rotate-90': expanded }"
    />
    <slot />
    <span v-if="$slots.meta" class="mm-caption ml-auto flex min-w-0 items-center gap-1">
      <slot name="meta" />
    </span>
  </component>
</template>
