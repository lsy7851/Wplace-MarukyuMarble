<script setup>
// SPDX-License-Identifier: MPL-2.0
import { t, language, translateError } from '@/i18n/index.js';
import { computed, ref, shallowRef, watch } from 'vue';
import BaseButton from '@/components/common/BaseButton.vue';
import Checkbox from '@/components/common/Checkbox.vue';
import BaseModal from '@/components/modals/BaseModal.vue';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { useTemplateSync } from '@/composables/features/useTemplateSync.js';
import { browserSync, chooseSyncFile } from '@/composables/storage/syncProviders.js';

const open = defineModel({ type: Boolean, default: false });
const settings = useSettingsStore();
const { review } = useTemplateSync();
const files = !!(window.showOpenFilePicker && window.showSaveFilePicker);
const browser = !!(window.CompressionStream && window.DecompressionStream);
const busy = ref(false);
const error = ref('');
const provider = shallowRef();
const preview = shallowRef();
const complete = ref(false);
const restore = ref(true);
const result = computed(() => preview.value?.plan(restore.value));
const canRestore = computed(() =>
  preview.value?.plan(false).changes.some(({ action }) => action.startsWith('delete'))
);
const labels = {
  send: 'Send',
  receive: 'Receive',
  updateHere: 'Update this device',
  updateShared: 'Update shared copy',
  deleteHere: 'Delete from this device',
  deleteShared: 'Delete shared copy',
  conflict: 'Keep both edits',
};

function reset() {
  preview.value = provider.value = undefined;
  restore.value = true;
  complete.value = false;
  error.value = '';
}
watch(open, reset);

async function inspect(mode) {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    if (mode)
      provider.value = mode === 'browser' ? browserSync() : await chooseSyncFile(mode === 'create');
    preview.value = await review(provider.value);
  } catch (e) {
    if (e.name !== 'AbortError') error.value = e.message;
  } finally {
    busy.value = false;
  }
}

async function apply() {
  if (busy.value || !preview.value) return;
  if (
    canRestore.value &&
    !restore.value &&
    !confirm(t('Apply the listed deletions to the other copy?'))
  )
    return;
  busy.value = true;
  error.value = '';
  try {
    await preview.value.apply(result.value);
    complete.value = true;
    preview.value = provider.value = undefined;
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <BaseModal
    v-model="open"
    :title="t('Sync templates')"
    :mobile-mode="settings.mobileMode"
    :show-close="!busy"
    :close-on-esc="!busy"
  >
    <div class="flex flex-col gap-3 text-mm-body" :aria-busy="busy">
      <template v-if="complete">
        <h3 class="text-mm-heading">{{ t('Sync complete') }}</h3>
        <p>{{ t('Wait for the changes to reach your other device, then sync there too.') }}</p>
      </template>
      <template v-else-if="preview">
        <h3 class="truncate text-mm-heading">{{ provider.name || t('Browser sync') }}</h3>
        <p class="mm-caption">
          {{ t('This device · {local}', preview) }} &nbsp; {{ t('Shared · {shared}', preview) }}
          <span v-if="preview.previous" class="mt-1 block">{{
            t('Last sync · {date}', { date: new Date(preview.previous).toLocaleString(language) })
          }}</span>
        </p>
        <Checkbox v-if="canRestore" v-model="restore" :disabled="busy">{{
          t('Restore deleted templates on both sides')
        }}</Checkbox>
        <ul
          v-if="result.changes.length"
          class="divide-y divide-mm-line rounded-mm-medium bg-mm-subtle px-3"
        >
          <li
            v-for="(change, i) in result.changes"
            :key="i"
            class="flex min-w-0 items-center justify-between gap-3 py-2"
          >
            <span class="min-w-0 truncate" :title="change.name">{{ change.name }}</span>
            <span
              class="shrink-0 text-mm-caption"
              :class="change.action.startsWith('delete') ? 'text-mm-error' : 'text-mm-secondary'"
            >
              {{ t(labels[change.action]) }}
            </span>
          </li>
        </ul>
        <p v-else>{{ t('No differences found.') }}</p>
        <p class="mm-caption">
          {{
            t(
              result.output.length === 1
                ? 'After sync · {count} template'
                : 'After sync · {count} templates',
              { count: result.output.length }
            )
          }}
        </p>
      </template>
      <template v-else>
        <p>
          {{
            t(
              'Review changes to your templates, visibility, colors and work areas. Sync runs only when you apply changes.'
            )
          }}
        </p>
        <section v-if="browser" class="flex flex-col gap-1.5">
          <BaseButton :disabled="busy" @click="inspect('browser')">{{
            t('Browser sync')
          }}</BaseButton>
          <p class="mm-caption">
            {{
              t(
                'For small libraries. Use the same browser account with extension sync enabled on both devices.'
              )
            }}
          </p>
        </section>
        <section v-if="files" class="flex flex-col gap-2 border-t border-mm-line pt-3">
          <h3 class="text-mm-heading">{{ t('Shared file') }}</h3>
          <p class="mm-caption">
            {{
              t(
                'For larger libraries, create one file in a private synced folder. Open the same file on your other device. This file contains your images and coordinates.'
              )
            }}
          </p>
          <div class="flex flex-wrap gap-2">
            <BaseButton variant="secondary" :disabled="busy" @click="inspect('create')">{{
              t('Create sync file')
            }}</BaseButton>
            <BaseButton variant="secondary" :disabled="busy" @click="inspect('open')">{{
              t('Open sync file')
            }}</BaseButton>
          </div>
        </section>
        <p v-if="!files && !browser">
          {{ t('Sync is unavailable in this browser. Use JSON export and import instead.') }}
        </p>
      </template>
      <p v-if="error" role="alert" class="break-words text-mm-error">{{ translateError(error) }}</p>
    </div>
    <template #footer>
      <BaseButton v-if="preview" :disabled="busy" variant="quiet" @click="reset">{{
        t('Back')
      }}</BaseButton>
      <BaseButton v-if="preview && error" :disabled="busy" @click="inspect()">{{
        t('Review again')
      }}</BaseButton>
      <BaseButton v-else-if="preview" :disabled="busy" @click="apply">{{
        t(busy ? 'Syncing…' : 'Apply sync')
      }}</BaseButton>
      <BaseButton v-else variant="secondary" :disabled="busy" @click="open = false">{{
        t(complete ? 'Done' : 'Cancel')
      }}</BaseButton>
    </template>
  </BaseModal>
</template>
