<script setup>
// SPDX-License-Identifier: MPL-2.0
import { computed, ref } from 'vue';
import { t, translateError } from '@/i18n/index.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useIndexedDB } from '@/composables/storage/useIndexedDB.js';
import { exportView, locatedName, templatePng } from '@/utils/sharePng.js';
import { writeBundle, normalName } from '@/utils/imageBundle.js';
import { downloadBlob } from '@/utils/download.js';
import BaseButton from '@/components/common/BaseButton.vue';
import BaseModal from '@/components/modals/BaseModal.vue';

const props = defineProps({ templates: Array });
const emit = defineEmits(['close']);
const db = useIndexedDB(),
  store = useTemplateStore();
const selected = ref(props.templates.map((t) => t.id));
const area = ref(false),
  located = ref(false),
  zip = ref(props.templates.length > 1),
  busy = ref(false),
  error = ref(''),
  done = ref(0);
const items = computed(() => store.templates.filter((t) => selected.value.includes(t.id)));
const ready = computed(
  () =>
    items.value.length &&
    !items.value.some((t) => (area.value && !t.workArea) || (located.value && t.options?.unplaced))
);
function entry(source) {
  const view = exportView(source, area.value);
  const name = located.value
    ? locatedName(source.displayName, view.coords)
    : normalName(source.displayName) + '.png';
  const path = (source.options?.folder ? source.options.folder + '/' : '') + name;
  return {
    path,
    name,
    async load() {
      const file = await templatePng(source, db, area.value, located.value);
      done.value++;
      return file;
    },
  };
}
async function save() {
  if (busy.value || !ready.value) return;
  error.value = '';
  busy.value = true;
  done.value = 0;
  try {
    const files = items.value.map(entry);
    if (files.length > 1 || zip.value) downloadBlob(await writeBundle(files), 'MarukyuMarble.zip');
    else downloadBlob(await files[0].load(), files[0].name);
    emit('close');
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <BaseModal
    :model-value="true"
    :title="t('Share images')"
    :show-close="!busy"
    :close-on-esc="!busy"
    @close="emit('close')"
  >
    <fieldset class="grid min-w-0 gap-2 text-mm-label" :disabled="busy">
      <p class="mm-caption">
        {{
          t('Export 1× artwork without guide marks or user settings. Use JSON for a full backup.')
        }}
      </p>
      <div class="mm-scrollbar grid max-h-36 gap-1 overflow-auto">
        <label
          v-for="item in props.templates"
          :key="item.id"
          class="flex min-w-0 items-center gap-1"
        >
          <input v-model="selected" :value="item.id" type="checkbox" /><span class="truncate">{{
            item.displayName
          }}</span>
          <span class="ml-auto shrink-0 text-mm-secondary"
            >{{ exportView(item, area).imageWidth }} ×
            {{ exportView(item, area).imageHeight }}</span
          >
        </label>
      </div>
      <div class="grid gap-1">
        <label><input v-model="area" type="checkbox" /> {{ t('Only selected work areas') }}</label>
        <p v-if="area && items.some((t) => !t.workArea)" class="mm-caption text-mm-danger">
          {{ t('Every selected template needs a saved area.') }}
        </p>
        <p v-else-if="!area && items.some((t) => t.workArea)" class="mm-caption text-mm-danger">
          {{ t('The whole image includes pixels outside your work area.') }}
        </p>
        <label
          ><input v-model="located" type="checkbox" />
          {{ t('Include coordinates in PNG and file name') }}</label
        >
        <p v-if="located" class="mm-caption text-mm-danger">
          {{ t('Recipients will see the map position. Place unpositioned images first.') }}
        </p>
        <label
          ><input
            type="checkbox"
            :disabled="items.length > 1"
            :checked="zip || items.length > 1"
            @change="zip = $event.target.checked"
          />
          {{ t('ZIP with folders') }}</label
        >
      </div>
      <p v-if="error" role="alert" class="text-mm-danger">{{ translateError(error) }}</p>
    </fieldset>
    <template #footer>
      <BaseButton variant="quiet" :disabled="busy" @click="emit('close')">{{
        t('Cancel')
      }}</BaseButton>
      <BaseButton id="mm-share-images" :disabled="!ready || busy" @click="save">{{
        busy ? done + ' / ' + items.length : t('Download')
      }}</BaseButton>
    </template>
  </BaseModal>
</template>
