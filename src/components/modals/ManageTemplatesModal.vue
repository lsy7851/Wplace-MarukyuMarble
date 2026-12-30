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
import { ref, watch } from 'vue';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { useNavigation } from '@/composables/ui/useNavigation.js';
import { useImportExport } from '@/composables/features/useImportExport.js';
import BaseModal from '@/components/modals/BaseModal.vue';
import BaseButton from '@/components/common/BaseButton.vue';
import MarbleIcon from '@/components/common/MarbleIcon.vue';

const open = defineModel({ type: Boolean, default: false });
const templateStore = useTemplateStore();
const settings = useSettingsStore();
const status = useStatusStore();
const { flyToTemplate } = useNavigation();
const emit = defineEmits(['visit']);
const { exportTemplate, exportToFile } = useImportExport();
const legacy = ref(false);
const editingTemplateId = ref(null);
const editingTemplateName = ref('');
const vSelect = { mounted: (input) => input.select() };
const busy = ref(false);
const error = ref('');

watch(open, () => {
  legacy.value = false;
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

function visit(template) {
  return run(async () => {
    await flyToTemplate(template);
    open.value = false;
    emit('visit');
  });
}

function remove(template) {
  const ids = template ? [template.id] : templateStore.templates.map((t) => t.id);
  const name = template
    ? '"' + template.displayName + '"'
    : t('all {n} templates', { n: ids.length });
  if (!ids.length || !confirm(t('Delete {name}? This cannot be undone.', { name }))) return;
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
  if (coords?.length !== 4) return t('Unknown location');
  const [tileX, tileY, pixelX, pixelY] = coords;
  return t('Tile {x},{y} • Pixel {px},{py}', { x: tileX, y: tileY, px: pixelX, py: pixelY });
}

const numbers = new Intl.NumberFormat();
function formatPixelCount(template) {
  const total = numbers.format(template.pixelCount);
  const valid = numbers.format(template.validPixelCount);
  return t(template.transparentPixelCount ? '{total} pixels ({valid} valid)' : '{total} pixels', {
    total,
    valid,
  });
}
</script>

<template>
  <BaseModal v-model="open" :title="t('Manage Templates')" :mobile-mode="settings.mobileMode">
    <div class="@container flex flex-col gap-3" :aria-busy="busy">
      <p v-if="error || templateStore.error" role="alert" class="text-sm break-words text-mm-error">
        {{ translateError(error || templateStore.error) }}
      </p>
      <p v-if="templateStore.isLoading" class="text-center text-sm text-mm-secondary">
        {{ t('Loading templates…') }}
      </p>
      <div
        v-else-if="!templateStore.templates.length"
        class="px-2 py-3 text-center text-mm-secondary"
      >
        <p>{{ t('No templates yet') }}</p>
        <p class="mt-2 text-sm">{{ t('Upload an image or import a JSON file to get started.') }}</p>
      </div>

      <article
        v-for="template in templateStore.templates"
        :key="template.id"
        class="flex min-w-0 flex-col gap-2 rounded-xl border border-mm-line bg-mm-subtle p-2 mm-landscape:gap-1 mm-landscape:p-1.5"
      >
        <div class="flex min-w-0 items-center gap-3">
          <div
            class="flex size-14 shrink-0 items-center justify-center rounded-lg bg-mm-subtle p-1 @min-[360px]:size-16"
          >
            <img
              v-if="template.thumbnail"
              :src="template.thumbnail"
              :alt="t('{name} preview', { name: template.displayName })"
              class="size-full object-contain [image-rendering:pixelated]"
              loading="lazy"
            />
            <span v-else class="text-center text-mm-caption text-mm-secondary">{{
              t('No preview')
            }}</span>
          </div>
          <div class="min-w-0 flex-1">
            <div class="mb-1 flex items-center gap-1 mm-landscape:mb-0">
              <button
                type="button"
                :title="t('Rename {name}', { name: template.displayName })"
                class="mm-quiet flex size-(--mm-compact) shrink-0 items-center justify-center"
                @click="startRename(template)"
              >
                <MarbleIcon name="edit" />
              </button>
              <button
                v-if="editingTemplateId !== template.id"
                type="button"
                class="min-h-(--mm-compact) min-w-0 flex-1 cursor-pointer truncate rounded-md px-1.5 py-1 text-left font-semibold hover:bg-mm-hover"
                :title="template.displayName"
                @click="startRename(template)"
              >
                {{ template.displayName }}
              </button>
              <input
                v-else
                v-select
                v-model="editingTemplateName"
                :aria-label="t('Template name')"
                type="text"
                class="mm-field min-w-0 flex-1 px-2 font-semibold"
                @blur="finishRename(template)"
                @keydown.enter.stop.prevent="!$event.isComposing && finishRename(template)"
                @keydown.esc.stop.prevent="editingTemplateId = null"
              />
            </div>
            <p class="text-xs text-mm-secondary">
              <span v-if="template.imageWidth && template.imageHeight"
                >{{ template.imageWidth }} × {{ template.imageHeight }} · </span
              >{{ formatPixelCount(template) }}
            </p>
            <p class="mt-1 text-xs font-medium text-mm-info mm-landscape:mt-0">
              {{ template.options?.unplaced ? t('Place later') : formatCoords(template.coords) }}
            </p>
          </div>
        </div>
        <div
          class="flex flex-wrap items-center justify-end gap-2 [&>button:not(:last-child)]:size-(--mm-control) [&>button:not(:last-child)]:px-0!"
        >
          <BaseButton
            variant="secondary"
            :title="t('Export this template as JSON')"
            :disabled="busy"
            @click="run(() => exportTemplate(template, legacy))"
          >
            <MarbleIcon name="download" />
          </BaseButton>
          <BaseButton
            variant="secondary"
            :title="t('Fly to template coordinates')"
            :disabled="busy || template.options?.unplaced"
            @click="visit(template)"
          >
            <MarbleIcon name="location" />
          </BaseButton>
          <BaseButton
            variant="secondary"
            class="text-mm-error! hover:bg-mm-error-bg!"
            :title="t('Delete this template')"
            :disabled="busy"
            @click="remove(template)"
          >
            <MarbleIcon name="trash" />
          </BaseButton>
          <BaseButton
            variant="secondary"
            :active="template.enabled"
            class="min-w-20 text-sm"
            :disabled="busy || template.options?.unplaced"
            @click="run(() => templateStore.updateTemplateState(template.id, !template.enabled))"
          >
            {{ t(template.enabled ? 'Enabled' : 'Disabled') }}
          </BaseButton>
        </div>
      </article>
    </div>
    <template #footer>
      <div class="@container w-full">
        <label class="mb-2 flex items-center justify-between gap-2 text-sm">
          <span>{{ t('JSON format') }}</span>
          <select
            id="mm-archive-format"
            v-model="legacy"
            class="mm-field w-auto! min-w-0 px-2"
            :disabled="busy"
            :aria-label="t('JSON format')"
          >
            <option :value="false">Marukyu Marble v2</option>
            <option :value="true">{{ t('Skirk Marble (full image)') }}</option>
          </select>
        </label>
        <p v-if="legacy" class="mm-caption mb-2">
          {{
            t('Skirk exports the full image without work areas, folders, tags or display options.')
          }}
        </p>
        <div
          class="grid grid-cols-2 gap-2 text-sm @min-[400px]:grid-cols-4 mm-landscape:gap-1 *:px-2! mm-landscape:*:py-1!"
        >
          <BaseButton
            variant="secondary"
            :disabled="busy || !templateStore.templates.length"
            @click="setAllEnabled(true)"
            >{{ t('Enable All') }}</BaseButton
          >
          <BaseButton
            variant="secondary"
            :disabled="busy || !templateStore.templates.length"
            @click="setAllEnabled(false)"
            >{{ t('Disable All') }}</BaseButton
          >
          <BaseButton
            variant="primary"
            :disabled="busy || !templateStore.templates.length"
            @click="run(() => exportToFile({ legacy }))"
            >{{ t('Export All') }}</BaseButton
          >
          <BaseButton
            variant="secondary"
            class="text-mm-error! hover:bg-mm-error-bg!"
            :disabled="busy || !templateStore.templates.length"
            @click="remove()"
            >{{ t('Delete All') }}</BaseButton
          >
        </div>
      </div>
    </template>
  </BaseModal>
</template>
