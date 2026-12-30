<script setup>
// SPDX-License-Identifier: MPL-2.0
import { computed, ref, shallowRef, watch } from 'vue';
import BaseButton from '@/components/common/BaseButton.vue';
import ColorSwatch from '@/components/common/ColorSwatch.vue';
import MarbleIcon from '@/components/common/MarbleIcon.vue';
import BaseModal from '@/components/modals/BaseModal.vue';
import { useReviewStore } from '@/stores/reviewStore.js';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { regionSummary, t, translateError } from '@/i18n/index.js';
import { colorPalette } from '@/utils/colorPalette.js';
import { GROUP_PAGE_SIZE } from '@/workers/reviewGroups.js';

const open = defineModel({ type: Boolean, default: false });
const emit = defineEmits(['show']);
const review = useReviewStore();
const settings = useSettingsStore();
const labels = {
  wrong: 'Wrong-color regions',
  missing: 'Unpainted regions',
  both: 'All correction regions',
  regressed: 'Regressed regions',
};
const title = computed(() => t(labels[review.kind]));
const page = shallowRef(null);
const list = ref(null);
const busy = ref(false);
const error = ref('');
const rows = computed(() => page.value?.data?.rows ?? []);
const offset = computed(() => (page.value?.trail.length ?? 0) * GROUP_PAGE_SIZE);
const number = (n) => n.toLocaleString();
watch([open, () => review.result], () => {
  page.value = open.value ? review.currentPage() : null;
  error.value = '';
});

async function turn(by) {
  const from = page.value;
  error.value = '';
  busy.value = true;
  try {
    const next = await review.browse(from, by);
    if (next && page.value === from) {
      list.value?.parentElement.scrollTo(0, 0);
      page.value = next;
    }
  } catch (e) {
    if (page.value === from) error.value = e.message;
  } finally {
    busy.value = false;
  }
}

async function visit(index) {
  busy.value = true;
  try {
    const item = await review.choose(index, page.value);
    if (!item || !open.value) return;
    open.value = false;
    emit('show');
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <BaseModal v-model="open" id="mm-group-list" :title="title" :mobile-mode="settings.mobileMode">
    <template #title>
      {{ title }}
      <span v-if="review.result" class="mm-caption block">
        {{ regionSummary(review.result) }}
      </span>
    </template>
    <p v-if="error || review.error" role="alert" class="text-mm-danger">
      {{ translateError(error || review.error) }}
    </p>
    <p v-else-if="!rows.length" class="mm-caption py-2 text-center">
      {{ t(review.busy ? 'Checking…' : 'No matching regions in recently observed tiles.') }}
    </p>
    <div v-else ref="list" class="flex flex-col gap-1.5" :aria-busy="busy || review.busy">
      <button
        v-for="(row, i) in rows"
        :key="[row.x, row.y, row.kind, row.color].join(',')"
        type="button"
        :disabled="busy || review.busy"
        :aria-current="
          offset === review.page * GROUP_PAGE_SIZE && i === review.selected ? 'true' : undefined
        "
        class="flex min-h-(--mm-control) cursor-pointer items-center gap-2 rounded-mm-small border border-mm-line bg-mm-subtle p-2 text-left hover:bg-mm-hover disabled:cursor-wait aria-[current=true]:border-mm-action"
        @click="visit(i)"
      >
        <span class="mm-caption">#{{ number(offset + i + 1) }}</span>
        <ColorSwatch :rgb="colorPalette[row.color].rgb" />
        <span class="min-w-0 flex-1">
          <span class="block truncate text-mm-label">{{ t(colorPalette[row.color].name) }}</span>
          <span class="mm-caption">
            {{
              t(row.kind === 'missing' ? 'Missing' : row.kind === 'regressed' ? 'Lost' : 'Wrong')
            }}
            · {{ number(row.width) }} × {{ number(row.height) }}
          </span>
        </span>
        <span class="text-mm-label tabular-nums">{{
          t(row.count === 1 ? '{n} pixel' : '{n} pixels', { n: number(row.count) })
        }}</span>
        <MarbleIcon name="location" />
      </button>
    </div>
    <template #footer>
      <p class="mm-caption w-full">
        {{
          t(
            'A correction region connects adjacent pixels with the same target color and status. Select a region to see its outline.'
          )
        }}
      </p>
      <div
        v-if="page?.trail.length || page?.data?.more"
        class="flex w-full items-center justify-between gap-1"
      >
        <BaseButton
          compact
          variant="secondary"
          :disabled="busy || review.busy || !page.trail.length"
          @click="turn(-1)"
          >{{ t('Previous page') }}</BaseButton
        >
        <span class="mm-caption"
          >{{ number(offset + 1) }}–{{ number(offset + rows.length) }} /
          {{ number(page.data.groups) }}</span
        >
        <BaseButton
          compact
          variant="secondary"
          :disabled="busy || review.busy || !page.data.more"
          @click="turn(1)"
          >{{ t('Next page') }}</BaseButton
        >
      </div>
    </template>
  </BaseModal>
</template>
