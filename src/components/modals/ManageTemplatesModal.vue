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

import { ref, watch } from 'vue';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { useNavigation } from '@/composables/ui/useNavigation.js';
import { useCoordinateStore } from '@/stores/coordinateStore.js';
import { useImportExport } from '@/composables/features/useImportExport.js';
import BaseModal from '@/components/modals/BaseModal.vue';
import BaseButton from '@/components/common/BaseButton.vue';
import * as icons from '@@/old-src/icons.js';

const open = defineModel({ type: Boolean, default: false });
const templateStore = useTemplateStore();
const settings = useSettingsStore();
const status = useStatusStore();
const coordinateStore = useCoordinateStore();
const { flyToCoordinates } = useNavigation();
const { exportTemplate, exportToFile } = useImportExport();
const editingTemplateId = ref(null);
const editingTemplateName = ref('');
const vSelect = { mounted: (input) => input.select() };
const busy = ref(false);
const error = ref('');

watch(open, () => {
  editingTemplateId.value = null;
  error.value = '';
});

async function run(action) {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    await action();
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}

function startRename(template) {
  editingTemplateId.value = template.id;
  editingTemplateName.value = template.displayName;
}

async function finishRename(template) {
  if (editingTemplateId.value !== template.id) return;
  const next = editingTemplateName.value.trim();
  editingTemplateId.value = null;
  if (!next || next === template.displayName) return;
  try {
    await templateStore.renameTemplateById(template.id, next);
  } catch (e) {
    error.value = e.message;
  }
}

function flyToTemplate(template) {
  return run(async () => {
    const [tileX, tileY, pixelX, pixelY] = template.coords;
    coordinateStore.setInputCoords({ tileX, tileY, pixelX, pixelY });
    await flyToCoordinates(template.coords);
    open.value = false;
  });
}

function remove(template) {
  const ids = template ? [template.id] : templateStore.templates.map((t) => t.id);
  const name = template ? '"' + template.displayName + '"' : 'all ' + ids.length + ' templates';
  if (!ids.length || !confirm(`Delete ${name}? This cannot be undone.`)) return;
  return run(async () => {
    await templateStore.deleteTemplates(ids);
    status.handleDisplayStatus(`Deleted ${name}.`);
    if (!templateStore.templates.length) open.value = false;
  });
}

function setAllEnabled(enabled) {
  const ids = templateStore.templates.filter((t) => t.enabled !== enabled).map((t) => t.id);
  if (ids.length) return run(() => templateStore.setTemplatesEnabled(ids, enabled));
}

function formatCoords(coords) {
  if (coords?.length !== 4) return 'Unknown location';
  const [tileX, tileY, pixelX, pixelY] = coords;
  return `Tile ${tileX},${tileY} • Pixel ${pixelX},${pixelY}`;
}

const numbers = new Intl.NumberFormat();
function formatPixelCount(template) {
  const total = numbers.format(template.pixelCount);
  const valid = numbers.format(template.validPixelCount);
  return template.transparentPixelCount ? `${total} pixels (${valid} valid)` : `${total} pixels`;
}
</script>

<template>
  <BaseModal v-model="open" title="Manage Templates" :mobile-mode="settings.mobileMode">
    <div class="@container flex flex-col gap-3" :aria-busy="busy">
      <p v-if="error || templateStore.error" role="alert" class="text-sm break-words text-red-300">
        {{ error || templateStore.error }}
      </p>
      <p v-if="templateStore.isLoading" class="text-center text-sm text-mm-text-secondary">
        Loading templates…
      </p>
      <div
        v-else-if="!templateStore.templates.length"
        class="px-3 py-8 text-center text-mm-text-secondary"
      >
        <p>No templates yet</p>
        <p class="mt-2 text-sm">Upload an image or import a JSON file to get started.</p>
      </div>

      <article
        v-for="template in templateStore.templates"
        :key="template.id"
        class="flex min-w-0 flex-col gap-3 rounded-xl border border-mm-bg-muted bg-mm-bg-border p-3 mm-landscape:gap-1 mm-landscape:p-1.5"
      >
        <div class="flex min-w-0 items-center gap-3">
          <div
            class="flex size-14 shrink-0 items-center justify-center rounded-lg bg-mm-bg-darkest p-1 @min-[360px]:size-16"
          >
            <img
              v-if="template.thumbnail"
              :src="template.thumbnail"
              :alt="template.displayName + ' preview'"
              class="size-full object-contain [image-rendering:pixelated]"
              loading="lazy"
            />
            <span v-else class="text-center text-[10px] text-mm-text-secondary">No preview</span>
          </div>
          <div class="min-w-0 flex-1">
            <div class="mb-1 flex items-center gap-1 mm-landscape:mb-0">
              <button
                type="button"
                :title="'Rename ' + template.displayName"
                class="mm-icon size-7 shrink-0 cursor-pointer rounded-md border border-mm-bg-muted bg-mm-bg-darkest p-1 text-mm-text-dim hover:bg-mm-bg-muted"
                @click="startRename(template)"
              >
                <span v-html="icons.pencilIcon"></span>
              </button>
              <button
                v-if="editingTemplateId !== template.id"
                type="button"
                class="min-w-0 flex-1 cursor-pointer truncate rounded-md px-1.5 py-1 text-left font-semibold hover:bg-white/5"
                :title="template.displayName"
                @click="startRename(template)"
              >
                {{ template.displayName }}
              </button>
              <input
                v-else
                v-select
                v-model="editingTemplateName"
                aria-label="Template name"
                type="text"
                class="min-w-0 flex-1 rounded-md border border-mm-bg-muted bg-mm-bg-darkest px-2 py-1 font-semibold focus:border-mm-blue focus:outline-none"
                @blur="finishRename(template)"
                @keydown.enter.stop.prevent="!$event.isComposing && finishRename(template)"
                @keydown.esc.stop.prevent="editingTemplateId = null"
              />
            </div>
            <p class="text-xs text-mm-text-secondary">
              <span v-if="template.imageWidth && template.imageHeight"
                >{{ template.imageWidth }} × {{ template.imageHeight }} · </span
              >{{ formatPixelCount(template) }}
            </p>
            <p class="mt-1 text-xs font-medium text-mm-blue-light mm-landscape:mt-0">
              {{ formatCoords(template.coords) }}
            </p>
          </div>
        </div>
        <div class="flex flex-wrap items-center justify-end gap-2 mm-landscape:*:h-8! mm-landscape:*:py-1!">
          <BaseButton
            variant="action-success"
            title="Export this template as JSON"
            :disabled="busy"
            @click="run(() => exportTemplate(template))"
          >
            <span v-html="icons.exportIcon"></span>
          </BaseButton>
          <BaseButton
            variant="action-blue"
            title="Fly to template coordinates"
            :disabled="busy"
            @click="flyToTemplate(template)"
          >
            <span v-html="icons.pinIcon"></span>
          </BaseButton>
          <BaseButton
            variant="action-danger"
            title="Delete this template"
            :disabled="busy"
            @click="remove(template)"
          >
            <span v-html="icons.deleteIcon"></span>
          </BaseButton>
          <BaseButton
            :variant="template.enabled ? 'bulk-enable' : 'bulk-disable'"
            class="min-w-20 text-sm"
            :aria-pressed="template.enabled"
            :disabled="busy"
            @click="run(() => templateStore.updateTemplateState(template.id, !template.enabled))"
          >
            {{ template.enabled ? 'Enabled' : 'Disabled' }}
          </BaseButton>
        </div>
      </article>
    </div>
    <template #footer>
      <div class="@container w-full">
        <div
          class="grid grid-cols-2 gap-2 text-sm @min-[400px]:grid-cols-4 mm-landscape:gap-1 *:px-2! mm-landscape:*:py-1!"
        >
          <BaseButton
            variant="bulk-enable"
            :disabled="busy || !templateStore.templates.length"
            @click="setAllEnabled(true)"
            >Enable All</BaseButton
          >
          <BaseButton
            variant="bulk-disable"
            :disabled="busy || !templateStore.templates.length"
            @click="setAllEnabled(false)"
            >Disable All</BaseButton
          >
          <BaseButton
            variant="success"
            :disabled="busy || !templateStore.templates.length"
            @click="run(() => exportToFile())"
            >Export All</BaseButton
          >
          <BaseButton
            variant="bulk-danger"
            :disabled="busy || !templateStore.templates.length"
            @click="remove()"
            >Delete All</BaseButton
          >
        </div>
      </div>
    </template>
  </BaseModal>
</template>
