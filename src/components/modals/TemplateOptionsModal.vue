<script setup>
// SPDX-License-Identifier: MPL-2.0
import { ref } from 'vue';
import { t, translateError } from '@/i18n/index.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import BaseModal from '@/components/modals/BaseModal.vue';
import BaseButton from '@/components/common/BaseButton.vue';
const props = defineProps({ template: { type: Object, required: true } });
const emit = defineEmits(['close', 'position']);
const store = useTemplateStore();
const item = props.template;
const position = ref(store.templates.findIndex((t) => t.id === item.id) + 1);
const folder = ref(item.options?.folder ?? ''),
  tags = ref(item.options?.tags?.join(', ') ?? '');
const busy = ref(false),
  error = ref('');
async function save() {
  busy.value = true;
  error.value = '';
  try {
    if (
      !Number.isInteger(position.value) ||
      position.value < 1 ||
      position.value > store.templates.length
    )
      throw new Error('Invalid template options.');
    await store.organize(
      item.id,
      { ...item.options, folder: folder.value, tags: tags.value.split(',') },
      position.value
    );
    emit('close');
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}
function solo() {
  store.solo(store.soloId === item.id ? '' : item.id);
  emit('close');
}
</script>
<template>
  <BaseModal
    :model-value="true"
    :title="t('Options for {name}', { name: item.displayName })"
    @close="emit('close')"
  >
    <fieldset :disabled="busy" class="grid min-w-0 gap-2 text-mm-label">
      <div class="flex flex-wrap gap-1">
        <BaseButton compact variant="secondary" @click="emit('position')">{{
          t('Position')
        }}</BaseButton>
        <BaseButton compact variant="secondary" @click="solo">{{
          t(store.soloId === item.id ? 'Restore selection' : 'Show only this template')
        }}</BaseButton>
      </div>
      <div class="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
        <label class="grid gap-1"
          >{{ t('Folder')
          }}<input
            v-model="folder"
            class="mm-field min-w-0"
            maxlength="240"
            :placeholder="t('Example / Team')"
        /></label>
        <label class="grid gap-1"
          >{{ t('List order')
          }}<input
            v-model.number="position"
            type="number"
            min="1"
            :max="store.templates.length"
            class="mm-field min-w-0"
        /></label>
      </div>
      <label class="grid gap-1"
        >{{ t('Tags, separated by commas')
        }}<input v-model="tags" maxlength="1536" class="mm-field min-w-0"
      /></label>
      <p v-if="error" class="text-mm-danger" role="alert">{{ translateError(error) }}</p>
    </fieldset>
    <template #footer>
      <BaseButton variant="quiet" :disabled="busy" @click="emit('close')">{{
        t('Cancel')
      }}</BaseButton>
      <BaseButton id="mm-save-template-options" :disabled="busy" @click="save">{{
        t('Save')
      }}</BaseButton>
    </template>
  </BaseModal>
</template>
