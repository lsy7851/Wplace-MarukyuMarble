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
import { hasSkirkBackup, readSkirkBackup } from '@/utils/skirkBackup.js';
import BaseModal from '@/components/modals/BaseModal.vue';

const open = defineModel({ type: Boolean, default: false });
const input = useTemplateRef('input');
const { importFromFile, importArchive } = useImportExport();
const settings = useSettingsStore();
const dragging = ref(false);
const busy = ref(false);
const error = ref('');
const backupAvailable = ref(false);

watch(open, () => {
  dragging.value = false;
  error.value = '';
  backupAvailable.value = open.value && hasSkirkBackup();
});

function importFile(file) {
  dragging.value = false;
  if (!file || busy.value) return;
  if (!/\.json$/i.test(file.name) && file.type !== 'application/json') {
    error.value = 'Choose a JSON file.';
    return;
  }
  return importTemplates(() => importFromFile(file));
}

function importBackup() {
  return importTemplates(async () => {
    const data = readSkirkBackup();
    const count = Object.keys(data.templates).length;
    if (!count) throw new Error('The Skirk backup contains no templates.');
    if (
      !confirm(
        `Add ${count} template(s) from this site's Skirk backup? This adds copies even if you already imported them. The backup will stay unchanged.`
      )
    )
      return false;
    await importArchive(data, 'the Skirk backup');
  });
}

async function importTemplates(action) {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    if ((await action()) !== false) open.value = false;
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
    <button
      v-if="backupAvailable"
      type="button"
      :disabled="busy"
      class="mt-3 w-full cursor-pointer rounded-md border border-mm-bg-muted px-3 py-2 text-sm text-mm-blue-light hover:bg-mm-bg-muted disabled:cursor-progress"
      @click="importBackup"
    >
      Import local Skirk backup
    </button>
  </BaseModal>
</template>
