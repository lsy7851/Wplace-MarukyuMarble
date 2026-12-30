<script setup>
// SPDX-License-Identifier: MPL-2.0
import DisclosureHeader from '@/components/common/DisclosureHeader.vue';
import { computed, ref } from 'vue';
import { t } from '@/i18n/index.js';
import { defaultProfile, useToolStore } from '@/stores/toolStore.js';
import BaseButton from '@/components/common/BaseButton.vue';
import Checkbox from '@/components/common/Checkbox.vue';
const profiles = defineModel({ type: Object, required: true });
const mode = ref(useToolStore().reviewing ? 'review' : 'normal');
const current = computed(() => profiles.value[mode.value]);
const flags = {
  hideDone: 'Hide finished colors',
  hideLocked: 'Hide known locked colors',
  follow: 'Follow the selected Wplace color',
  contrast: 'High contrast and color numbers',
  quick: 'Show touch palette',
  labels: 'Show Wplace palette labels',
};
const bindings = {
  highlight: 'Hold to isolate a color',
  overlay: 'Toggle templates',
  correction: 'Switch between Work and Correction',
  nextGroup: 'Next correction region',
  nextScreen: 'Next screen',
  quick: 'Touch palette',
};
const options = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', (letter) => 'AltShift+Key' + letter);
function change(action, code) {
  for (const key in current.value.keys)
    if (current.value.keys[key] === code) current.value.keys[key] = '';
  current.value.keys[action] = code;
}
</script>
<template>
  <details id="mm-tool-settings">
    <DisclosureHeader>
      {{ t('Work profiles and keyboard shortcuts') }}
    </DisclosureHeader>
    <div class="grid gap-1.5 py-2">
      <div class="flex gap-1">
        <BaseButton
          v-for="item in ['normal', 'review']"
          :key="item"
          variant="toggle"
          compact
          :active="mode === item"
          @click="mode = item"
          >{{ t(item === 'normal' ? 'Work' : 'Correction') }}</BaseButton
        >
      </div>
      <p class="mm-caption">
        {{ t('Saved on this device. List filters leave progress totals unchanged.') }}
      </p>
      <Checkbox v-for="(label, key) in flags" :key="key" v-model="current[key]">{{
        t(label)
      }}</Checkbox>
      <label
        v-for="(label, key) in bindings"
        :key="key"
        class="flex items-center justify-between gap-2 text-mm-label"
      >
        {{ t(label) }}
        <select
          class="mm-field max-w-44"
          :value="current.keys[key]"
          @change="change(key, $event.target.value)"
        >
          <option value="">{{ t('Off') }}</option>
          <option v-if="key === 'highlight'" value="KeyX">X</option>
          <option v-for="code in options" :key="code" :value="code">
            Alt + Shift + {{ code.slice(-1) }}
          </option>
        </select>
      </label>
      <div class="flex flex-wrap gap-1">
        <BaseButton
          compact
          variant="secondary"
          @click="Object.keys(bindings).forEach((k) => (current.keys[k] = ''))"
          >{{ t('Disable all shortcuts') }}</BaseButton
        >
        <BaseButton compact variant="quiet" @click="profiles[mode] = defaultProfile()">{{
          t('Reset profile')
        }}</BaseButton>
      </div>
    </div>
  </details>
</template>
