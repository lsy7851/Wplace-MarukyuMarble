<script setup>
// SPDX-License-Identifier: MPL-2.0
import { t } from '@/i18n/index.js';
import { computed } from 'vue';
import IconButton from '@/components/common/IconButton.vue';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { useTemplateStore } from '@/stores/templateStore.js';

const settings = useSettingsStore();
const library = useTemplateStore();
const label = computed(() => {
  if (settings.tileRefreshPaused) return t('Resume tile updates to change visibility');
  return t(library.overlayHidden ? 'Show active templates' : 'Temporarily hide active templates');
});
</script>

<template>
  <IconButton
    v-if="library.enabledTemplates.length"
    :icon="library.overlayHidden ? 'hide' : 'eye'"
    :title="label"
    :active="library.overlayHidden"
    :disabled="settings.tileRefreshPaused"
    @click="library.toggleOverlay()"
  />
</template>
