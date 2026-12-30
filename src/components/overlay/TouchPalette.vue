<script setup>
// SPDX-License-Identifier: MPL-2.0
import { computed } from 'vue';
import { t } from '@/i18n/index.js';
import { useToolStore } from '@/stores/toolStore.js';
import { useColorFilter } from '@/composables/features/useColorFilter.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { findSwatch } from '@/utils/wplacePalette.js';
import BaseButton from '@/components/common/BaseButton.vue';
import ColorSwatch from '@/components/common/ColorSwatch.vue';
const tools = useToolStore(),
  status = useStatusStore();
const { colorData, usedColors } = useColorFilter();
const rows = computed(() =>
  (tools.current.all ? colorData : usedColors).value.filter(
    (c) => tools.current.all || tools.inView(c)
  )
);
function toggle(key) {
  tools.set(key, !tools.current[key]).catch((e) => status.handleDisplayError(e.message));
}
function pick(key) {
  if (tools.current.locked) return;
  const btn = findSwatch(key);
  if (!btn)
    return status.handleDisplayError(
      'Open the Wplace paint palette and check that this color is available.'
    );
  btn.click();
}
</script>
<template>
  <div v-if="tools.current.quick" id="mm-touch-palette" data-no-drag class="grid gap-1">
    <div class="flex gap-1">
      <BaseButton
        class="min-h-11 flex-1"
        variant="secondary"
        :active="tools.current.all"
        @click="toggle('all')"
        >{{ t('All colors') }}</BaseButton
      >
      <BaseButton
        class="min-h-11 flex-1"
        variant="secondary"
        :active="tools.current.locked"
        @click="toggle('locked')"
        >{{ t(tools.current.locked ? 'Unlock palette' : 'Lock palette') }}</BaseButton
      >
    </div>
    <div
      class="mm-scrollbar grid max-h-44 grid-cols-[repeat(auto-fit,minmax(44px,1fr))] gap-1 overflow-y-auto overscroll-contain"
    >
      <button
        v-for="c in rows"
        :key="c.colorKey"
        type="button"
        class="grid min-h-11 cursor-pointer place-items-center rounded-mm-small border border-mm-line text-mm-caption enabled:hover:bg-mm-hover disabled:cursor-default disabled:opacity-50 aria-pressed:border-mm-action aria-pressed:bg-mm-selected"
        :title="t(c.colorInfo.name)"
        :aria-label="t('Select {color} in Wplace', { color: t(c.colorInfo.name) })"
        :aria-pressed="tools.selected > 0 && tools.activeColor === c.colorKey"
        :disabled="tools.current.locked || tools.locked.has(c.colorKey)"
        @click.stop="pick(c.colorKey)"
      >
        <ColorSwatch :rgb="c.colorInfo.rgb" /><span v-if="c.stats.totalRequired">{{
          c.stats.needsCrosshair
        }}</span>
      </button>
    </div>
    <p v-if="!tools.available.size" class="mm-caption">
      {{ t('Open the Wplace paint palette and check that this color is available.') }}
    </p>
  </div>
</template>
