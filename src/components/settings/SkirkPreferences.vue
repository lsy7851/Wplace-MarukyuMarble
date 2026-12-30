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

import DisclosureHeader from '@/components/common/DisclosureHeader.vue';
import { t } from '@/i18n/index.js';
import { computed, ref } from 'vue';
import { useSettingsStore, readSkirkPreferences } from '@/stores/settingsStore.js';
import BaseButton from '@/components/common/BaseButton.vue';
import Checkbox from '@/components/common/Checkbox.vue';

defineProps({ disabled: Boolean });
const emit = defineEmits(['imported']);
const settings = useSettingsStore();
const groups = readSkirkPreferences();
const selected = ref(groups.map(() => true));
const values = computed(() =>
  Object.assign({}, ...groups.filter((_, i) => selected.value[i]).map((g) => g.values))
);
const count = computed(() => Object.keys(values.value).length);
const busy = ref(false);
const error = ref('');

async function importSelected() {
  if (!count.value || busy.value) return;
  if (
    !confirm(
      t(
        'Replace {count} synced preference(s) with the selected Skirk settings now? The original settings will stay unchanged.',
        { count: count.value }
      )
    )
  )
    return;
  busy.value = true;
  error.value = '';
  try {
    await settings.importPreferences(values.value);
    emit('imported');
  } catch {
    error.value = 'Could not save these preferences. Try again.';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <details
    v-if="groups.length"
    class="mb-2 rounded-xl border border-mm-line bg-mm-subtle p-2 text-sm text-mm-text"
  >
    <DisclosureHeader>{{ t('Skirk Marble settings') }}</DisclosureHeader>
    <p class="my-2 text-xs text-mm-secondary">
      {{ t("Choose which settings to copy from this site's local backup.") }}
    </p>
    <div class="mb-3 flex flex-col gap-2">
      <Checkbox
        v-for="(group, i) in groups"
        :key="group.label"
        v-model="selected[i]"
        :disabled="busy"
        >{{ t(group.label) }} ({{ group.count }})</Checkbox
      >
    </div>
    <p v-if="disabled" class="mb-2 text-xs text-mm-secondary">
      {{ t('Apply or discard your current edits before importing.') }}
    </p>
    <p v-if="error" role="alert" class="mb-2 text-sm text-mm-error">{{ t(error) }}</p>
    <BaseButton :disabled="disabled || !count || busy" @click="importSelected">{{
      t('Import Skirk settings ({count})', { count })
    }}</BaseButton>
  </details>
</template>
