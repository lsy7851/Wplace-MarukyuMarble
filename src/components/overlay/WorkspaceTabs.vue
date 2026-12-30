<script setup>
// SPDX-License-Identifier: MPL-2.0
import { t } from '@/i18n/index.js';
import { useTemplateRef } from 'vue';
import { useTemplateStore } from '@/stores/templateStore.js';

const active = defineModel({ type: String, required: true });
const templates = useTemplateStore();
const tabs = ['Work', 'Correction', 'Templates', 'Places'];
const buttons = useTemplateRef('buttons');

function navigate(event, index) {
  const last = tabs.length - 1;
  const next = {
    ArrowLeft: index === 0 ? last : index - 1,
    ArrowRight: index === last ? 0 : index + 1,
    Home: 0,
    End: last,
  }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  active.value = tabs[next];
  buttons.value[next].focus();
}
</script>

<template>
  <nav
    role="tablist"
    :aria-label="t('Workspace')"
    class="flex shrink-0 border-b border-mm-line px-1"
  >
    <button
      v-for="(tab, index) in tabs"
      :id="'bm-tab-' + tab"
      :key="tab"
      ref="buttons"
      type="button"
      role="tab"
      :aria-controls="'bm-pane-' + tab"
      :aria-selected="active === tab"
      :tabindex="active === tab ? 0 : -1"
      class="flex min-h-(--mm-control) min-w-11 flex-auto cursor-pointer items-center justify-center gap-1 border-b-2 border-transparent px-0.5 text-mm-label whitespace-nowrap text-mm-secondary hover:bg-mm-hover aria-selected:border-mm-text aria-selected:text-mm-text"
      @click="active = tab"
      @keydown.stop="navigate($event, index)"
    >
      {{ t(tab) }}
      <span
        v-if="tab === 'Templates' && templates.enabledTemplates.length"
        :title="t('{n} active', { n: templates.enabledTemplates.length })"
        class="min-w-5 rounded-full bg-mm-selected px-1 py-0.5 text-mm-caption text-mm-on-selected tabular-nums"
      >
        {{ templates.enabledTemplates.length }}
      </span>
    </button>
  </nav>
</template>
