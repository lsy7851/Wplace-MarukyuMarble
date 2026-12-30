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

import { t, translateError } from '@/i18n/index.js';
import { ref, useTemplateRef, watch } from 'vue';
import { useImportExport } from '@/composables/features/useImportExport.js';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { hasSkirkBackup, readSkirkBackup } from '@/utils/skirkBackup.js';
import BaseModal from '@/components/modals/BaseModal.vue';

const emit = defineEmits(['imported']);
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
        t(
          "Add {count} template(s) from this site's Skirk backup? This adds copies even if you already imported them. The backup will stay unchanged.",
          { count }
        )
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
    if ((await action()) !== false) {
      open.value = false;
      emit('imported');
    }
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
    :title="t('Import Templates')"
    :show-close="!busy"
    :close-on-esc="!busy"
    :mobile-mode="settings.mobileMode"
  >
    <p class="mb-3 text-sm text-mm-secondary">
      {{
        t(
          'Add templates from Blue Marble, Skirk Marble or Marukyu Marble. Existing templates will be kept.'
        )
      }}
    </p>
    <button
      id="bm-import-drop"
      type="button"
      :disabled="busy"
      :class="dragging ? 'border-mm-action bg-mm-action/10' : 'border-mm-line bg-mm-subtle'"
      class="flex w-full cursor-pointer flex-col items-center rounded-xl border-2 border-dashed px-2 py-5 text-sm text-mm-text hover:border-mm-action disabled:cursor-progress mm-landscape:py-3"
      @click="input.click()"
      @dragover.prevent="dragging = true"
      @dragleave="dragging = false"
      @drop.stop.prevent="importFile($event.dataTransfer.files[0])"
    >
      <span class="pointer-events-none font-bold">{{
        t(busy ? 'Reading templates…' : 'Drop a JSON file here')
      }}</span>
      <span v-if="!busy" class="pointer-events-none mt-1 text-mm-secondary">{{
        t('or click to browse')
      }}</span>
    </button>
    <input
      id="bm-import-file"
      ref="input"
      class="hidden"
      type="file"
      accept=".json,application/json"
      @change="importFile($event.target.files[0])"
    />
    <p v-if="error" role="alert" class="mt-3 text-sm break-words text-mm-error">
      {{ translateError(error) }}
    </p>
    <button
      v-if="backupAvailable"
      type="button"
      :disabled="busy"
      class="mm-quiet mt-3 min-h-(--mm-control) w-full px-3 text-mm-label"
      @click="importBackup"
    >
      {{ t('Import local Skirk backup') }}
    </button>
  </BaseModal>
</template>
