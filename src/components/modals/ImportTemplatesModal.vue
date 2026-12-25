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

import { ref, useTemplateRef, watch } from 'vue';
import { useImportExport } from '@/composables/features/useImportExport.js';
import { useSettingsStore } from '@/stores/settingsStore.js';
import BaseModal from '@/components/modals/BaseModal.vue';

const open = defineModel({ type: Boolean, default: false });
const input = useTemplateRef('input');
const { importFromFile } = useImportExport();
const settings = useSettingsStore();
const dragging = ref(false);
const busy = ref(false);
const error = ref('');

watch(open, () => {
  dragging.value = false;
  error.value = '';
});

async function importFile(file) {
  dragging.value = false;
  if (!file || busy.value) return;
  if (!/\.json$/i.test(file.name) && file.type !== 'application/json') {
    error.value = 'Choose a JSON file.';
    return;
  }
  busy.value = true;
  error.value = '';
  try {
    await importFromFile(file);
    open.value = false;
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
    if (input.value) input.value.value = '';
  }
}
</script>

<template>
  <BaseModal
    v-model="open"
    title="Import Templates"
    :show-close="!busy"
    :close-on-esc="!busy"
    :mobile-mode="settings.mobileMode"
  >
    <p class="mb-3 text-sm text-mm-text-secondary">
      Add templates from Blue Marble, Skirk Marble or Marukyu Marble. Existing templates will be
      kept.
    </p>
    <button
      id="bm-import-drop"
      type="button"
      :disabled="busy"
      :class="dragging ? 'border-mm-blue bg-mm-blue/10' : 'border-mm-bg-muted bg-mm-bg-darkest'"
      class="flex w-full cursor-pointer flex-col items-center rounded-xl border-2 border-dashed px-3 py-8 text-sm text-mm-text-primary hover:border-mm-blue disabled:cursor-progress mm-landscape:py-3"
      @click="input.click()"
      @dragover.prevent="dragging = true"
      @dragleave="dragging = false"
      @drop.stop.prevent="importFile($event.dataTransfer.files[0])"
    >
      <span class="pointer-events-none font-bold">{{
        busy ? 'Reading templates…' : 'Drop a JSON file here'
      }}</span>
      <span v-if="!busy" class="pointer-events-none mt-1 text-mm-text-secondary"
        >or click to browse</span
      >
    </button>
    <input
      id="bm-import-file"
      ref="input"
      class="hidden"
      type="file"
      accept=".json,application/json"
      @change="importFile($event.target.files[0])"
    />
    <p v-if="error" role="alert" class="mt-3 text-sm break-words text-red-300">{{ error }}</p>
  </BaseModal>
</template>
