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

import BaseButton from '@/components/common/BaseButton.vue';
import MarbleIcon from '@/components/common/MarbleIcon.vue';

defineProps({
  title: { type: String, required: true },
  icon: String,
  active: { type: Boolean, default: undefined },
});

defineEmits(['click']);
</script>

<template>
  <BaseButton
    compact
    variant="quiet"
    class="size-(--mm-compact) shrink-0 px-0!"
    :title="title"
    :aria-label="title"
    :active="active"
    @click="$emit('click', $event)"
  >
    <MarbleIcon v-if="icon" :name="icon" />
    <slot v-else />
  </BaseButton>
</template>
