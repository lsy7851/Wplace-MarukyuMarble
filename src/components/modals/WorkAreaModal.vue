<script setup>
// SPDX-License-Identifier: MPL-2.0
import { computed, ref, useTemplateRef } from 'vue';
import { t, translateError } from '@/i18n/index.js';
import AreaEditor from '@/components/modals/AreaEditor.vue';
import AreaReport from '@/components/modals/AreaReport.vue';
import BaseModal from '@/components/modals/BaseModal.vue';
import BaseButton from '@/components/common/BaseButton.vue';
import IconButton from '@/components/common/IconButton.vue';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useAreaDraft } from '@/composables/ui/useAreaDraft.js';
import { usePaintingLayout } from '@/composables/ui/usePaintingLayout.js';
import { useIndexedDB } from '@/composables/storage/useIndexedDB.js';
import { importAreas, exportAreas } from '@/utils/areaExchange.js';
import { MAX_AREA_POINTS, MAX_REGIONS } from '@/utils/areaGeometry.js';
import { downloadBlob } from '@/utils/download.js';

const props = defineProps({ template: { type: Object, required: true } });
const emit = defineEmits(['close']);
const store = useTemplateStore();
const saving = ref(false);
const { imageWidth, imageHeight, workArea: saved } = props.template;
const db = useIndexedDB();
const load = (key) => db.loadTile(props.template.id, key);
const { layout, cell } = usePaintingLayout();
const draft = useAreaDraft(props.template, layout);
const area = computed(() => draft.row);
const rows = computed(() => draft.state.rows);
const editor = useTemplateRef('editor');
const picker = ref(null);
const busy = computed(() => saving.value || editor.value?.busy);
const current = computed(() => draft.state.index);
const caption = (i) => rows.value[i].name.trim() || t('Area {n}', { n: i + 1 });
const summary = computed(() => {
  if (!draft.valid) return '';
  if (draft.blocks)
    return t('{n} pixels selected', {
      n: draft.blocks.reduce((total, r) => total + r.width * r.height, 0).toLocaleString(),
    });
  if (area.value.points) return t('{n} vertices', { n: area.value.points.length });
  return area.value.width + ' × ' + area.value.height + ' px';
});
const problem = computed(() => {
  if (draft.error) return draft.error;
  if (draft.checked) return '';
  if (draft.blocks && !draft.blocks.length) return 'Paint at least one block.';
  if (draft.valid && !rows.value.some((r) => r.selected && !r.exclude))
    return 'Select at least one included area.';
  if (rows.value.reduce((n, r) => n + (r.points?.length ?? 0), 0) > MAX_AREA_POINTS)
    return 'Too many edges. Choose a larger block or simplify the shape.';
  return 'Choose an area inside the template.';
});
function apply() {
  if (!busy.value && draft.ready) return save(draft.forSave());
}
function keydown(e) {
  if (
    busy.value ||
    !(e.ctrlKey || e.metaKey) ||
    e.altKey ||
    e.isComposing ||
    e.target.closest('input,textarea,select')
  )
    return;
  const key = e.key.toLowerCase();
  if (!['z', 'y'].includes(key)) return;
  e.preventDefault();
  e.stopPropagation();
  draft.rewind(e.shiftKey || key === 'y');
}
async function exchange(file) {
  if (saving.value) return;
  saving.value = true;
  draft.error = '';
  try {
    if (file) {
      if (file.size > 512 * 1024) throw new Error('Unsupported area file.');
      const imported = await importAreas(props.template, JSON.parse(await file.text()), load);
      draft.choose(0, imported, true);
    } else {
      const record = await exportAreas(props.template, draft.state.rows, load);
      downloadBlob(
        new Blob([JSON.stringify(record)], { type: 'application/json' }),
        'marukyu-areas.json'
      );
    }
  } catch (e) {
    draft.error = e instanceof SyntaxError ? 'Unsupported area file.' : e.message;
  } finally {
    saving.value = false;
  }
}
function pick(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (file) exchange(file);
}
async function save(rect) {
  if (saving.value) return;
  saving.value = true;
  draft.error = '';
  try {
    await store.saveWorkArea(props.template.id, rect);
    emit('close');
  } catch (e) {
    draft.error = e.message;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <BaseModal
    wide
    id="mm-area-editor"
    :model-value="true"
    :title="t('Work area')"
    :show-close="!saving"
    :close-on-esc="!saving"
    @close="emit('close')"
    @keydown="keydown"
  >
    <template #title>
      <span class="flex min-w-0 items-center gap-2">
        <span class="shrink-0">{{ t('Work area') }}</span>
        <span
          class="truncate border-l border-mm-line pl-2 text-mm-label"
          :title="template.displayName"
          >{{ template.displayName }}</span
        >
        <span class="mm-caption hidden shrink-0 sm:inline"
          >{{ imageWidth }} × {{ imageHeight }} px</span
        >
      </span>
    </template>
    <template #actions>
      <IconButton
        icon="eye"
        :title="t('Preview selected areas')"
        :active="editor?.preview"
        :disabled="!draft.ready || busy"
        @click="editor.preview = !editor.preview"
      />
    </template>
    <div class="flex flex-col gap-2 text-mm-body" :inert="saving">
      <AreaEditor
        ref="editor"
        :template="template"
        :draft="draft"
        :load="load"
        :layout="layout"
        :cell="cell"
      />
      <div class="flex flex-wrap items-center gap-1 border-t border-mm-line pt-1" :inert="busy">
        <template v-if="rows.length > 1">
          <BaseButton
            v-for="(r, i) in rows"
            :key="i"
            compact
            :active="current === i"
            variant="secondary"
            class="max-w-full"
            @click="draft.choose(i)"
          >
            <span class="truncate"
              >{{ r.selected ? (r.exclude ? '− ' : '✓ ') : '○ ' }}{{ caption(i) }}</span
            >
          </BaseButton>
        </template>
        <BaseButton
          compact
          variant="quiet"
          :disabled="!draft.ready || rows.length >= MAX_REGIONS"
          @click="draft.add()"
        >
          + {{ t('Add area') }}
        </BaseButton>
        <template v-if="rows.length > 1 || area.exclude || !area.selected">
          <label class="flex min-h-(--mm-compact) items-center gap-1 text-mm-label">
            <input
              :checked="area.selected"
              type="checkbox"
              @change="draft.replace({ selected: $event.target.checked })"
            />{{ t('Selected') }}
          </label>
          <label class="flex min-h-(--mm-compact) items-center gap-1 text-mm-label">
            <input
              :checked="area.exclude"
              type="checkbox"
              @change="draft.replace({ exclude: $event.target.checked })"
            />{{ t('Subtract') }}
          </label>
          <BaseButton
            v-if="rows.length > 1"
            variant="quiet"
            compact
            class="ml-auto"
            @click="draft.remove()"
            >{{ t('Remove area') }}</BaseButton
          >
        </template>
      </div>
      <div
        class="grid items-start gap-x-3 gap-y-1 text-mm-label sm:grid-cols-3 has-[details[open]]:grid-cols-1!"
        :inert="busy"
      >
        <details>
          <summary class="cursor-pointer py-1 text-mm-label text-mm-action">
            {{ t('Name and assignee') }}
          </summary>
          <div class="grid grid-cols-2 gap-2 py-1">
            <label class="grid min-w-0 gap-1"
              >{{ t('Area name') }}
              <input
                :value="area.name"
                maxlength="80"
                class="mm-field min-w-0"
                :placeholder="t('Area {n}', { n: current + 1 })"
                @input="draft.input('name', $event.target.value)"
                @blur="draft.finishInput"
              />
            </label>
            <label class="grid min-w-0 gap-1"
              >{{ t('Assignee (optional)') }}
              <input
                :value="area.assignee"
                maxlength="80"
                class="mm-field min-w-0"
                @input="draft.input('assignee', $event.target.value)"
                @blur="draft.finishInput"
              />
            </label>
          </div>
        </details>
        <AreaReport
          v-if="draft.ready"
          :template="template"
          :regions="draft.checked.regions"
          @focus="draft.focus"
        />
        <details>
          <summary class="cursor-pointer py-1 text-mm-label text-mm-action">
            {{ t('Share areas') }}
          </summary>
          <p class="my-1 mm-caption">
            {{
              t(
                'Share selected areas and aliases only. Import replaces this draft, then review before saving.'
              )
            }}
          </p>
          <p class="my-1 mm-caption">
            {{ t('The artwork must match. Sharing a file does not lock the area.') }}
          </p>
          <div class="flex flex-wrap gap-1">
            <BaseButton compact :disabled="!draft.ready" variant="secondary" @click="exchange()">{{
              t('Export areas')
            }}</BaseButton>
            <BaseButton compact variant="secondary" @click="picker.click()">{{
              t('Import areas')
            }}</BaseButton>
            <input ref="picker" class="hidden" type="file" accept=".json" @change="pick" />
          </div>
        </details>
      </div>
      <div v-if="saved" :inert="busy" class="flex flex-wrap justify-between gap-1">
        <BaseButton
          v-if="saved.enabled"
          variant="secondary"
          compact
          @click="save({ ...saved, enabled: false })"
        >
          {{ t('Show full template') }}
        </BaseButton>
        <BaseButton variant="quiet" compact @click="save(null)">{{ t('Forget area') }}</BaseButton>
      </div>
    </div>
    <template #footer>
      <p
        v-if="problem"
        role="alert"
        class="mr-auto w-full self-center text-mm-label text-mm-danger sm:w-auto sm:max-w-[54%]"
      >
        {{ translateError(problem) }}
      </p>
      <output v-else class="mr-auto min-w-0 self-center text-mm-label tabular-nums">{{
        summary
      }}</output>
      <BaseButton variant="quiet" :disabled="saving" @click="emit('close')">{{
        t('Cancel')
      }}</BaseButton>
      <BaseButton :disabled="busy || !draft.ready" :aria-busy="saving" @click="apply">{{
        t(saving ? 'Saving…' : 'Use area')
      }}</BaseButton>
    </template>
  </BaseModal>
</template>
