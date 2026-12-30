<script setup>
// SPDX-License-Identifier: MPL-2.0
import DisclosureHeader from '@/components/common/DisclosureHeader.vue';
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { t, translateError } from '@/i18n/index.js';
import { Template } from '@/models/Template.js';
import { useBoardFeed } from '@/stores/boardFeed.js';
import { useIndexedDB } from '@/composables/storage/useIndexedDB.js';
import { createReviewRunner } from '@/composables/rendering/reviewRunner.js';
import { colorPalette } from '@/utils/colorPalette.js';
import BaseButton from '@/components/common/BaseButton.vue';

const props = defineProps({ template: Object, regions: Array });
const emit = defineEmits(['focus']);
const feed = useBoardFeed(),
  db = useIndexedDB();
const result = shallowRef([]),
  sort = ref('wrong'),
  error = ref(''),
  busy = ref(false);
const runner = createReviewRunner();
let generation = 0;
function clear() {
  generation++;
  runner.stop();
  busy.value = false;
  result.value = [];
  error.value = '';
}
onScopeDispose(clear);
watch(() => props.regions, clear);
const sorted = computed(() => [...result.value].sort((a, b) => b[sort.value] - a[sort.value]));
async function measure() {
  clear();
  busy.value = true;
  const stamp = generation;
  const t = props.template;
  const rows = JSON.parse(JSON.stringify(props.regions)).map((r, id) => ({ ...r, id }));
  const output = rows.map(({ id }) => ({
    id,
    required: 0,
    correct: 0,
    wrong: 0,
    unknown: 0,
    remaining: 0,
    colors: new Uint32Array(colorPalette.length),
  }));
  const recent = new Map(feed.recent);
  try {
    for (const rect of Template.regions(t.coords, t.imageWidth, t.imageHeight)) {
      const hits = rows.filter(
        (r) =>
          r.x < rect.x + rect.width &&
          r.y < rect.y + rect.height &&
          r.x + r.width > rect.x &&
          r.y + r.height > rect.y
      );
      if (!hits.some((r) => !r.exclude)) continue;
      const blob = await db.loadTile(t.id, rect.key);
      if (stamp !== generation) return;
      if (!blob) throw new Error('A template tile is missing. Reload the page and try again.');
      const board = recent.get(rect.tileX + ',' + rect.tileY)?.blob;
      const parts = await runner.request({ type: 'areas', rect, rows: hits, blob, board });
      if (stamp !== generation) return;
      for (const part of parts) {
        const row = output[part.id];
        for (const k of ['required', 'correct', 'wrong', 'unknown']) row[k] += part[k];
        row.remaining = row.required - row.correct;
        part.colors.forEach((n, i) => (row.colors[i] += n));
      }
    }
    if (stamp === generation) result.value = output.filter((r) => !rows[r.id].exclude);
  } catch (e) {
    if (stamp === generation) error.value = e.message;
  } finally {
    if (stamp === generation) {
      runner.stop();
      busy.value = false;
    }
  }
}
</script>
<template>
  <details class="text-mm-caption" id="mm-area-report">
    <DisclosureHeader>{{ t('Compare areas') }}</DisclosureHeader>
    <p class="mm-caption">
      {{
        t('Each area is counted separately after subtractions. Unseen pixels count as remaining.')
      }}
    </p>
    <div class="my-1 flex flex-wrap gap-1">
      <BaseButton compact variant="secondary" :disabled="busy" @click="measure">{{
        t(busy ? 'Checking…' : 'Count areas')
      }}</BaseButton>
      <select v-model="sort" class="mm-field" :aria-label="t('Area order')">
        <option value="wrong">{{ t('Most Wrong') }}</option>
        <option value="remaining">{{ t('Most remaining') }}</option>
        <option value="unknown">{{ t('Most unseen') }}</option>
      </select>
    </div>
    <p v-if="error" class="text-mm-danger">{{ translateError(error) }}</p>
    <div v-for="r in sorted" :key="r.id" class="grid gap-1 border-t border-mm-line py-1">
      <div class="flex min-w-0 items-center justify-between gap-1">
        <strong class="truncate"
          >{{ regions[r.id].name || t('Area {n}', { n: r.id + 1 }) }} · {{ r.correct }} /
          {{ r.required }}</strong
        >
        <BaseButton variant="quiet" compact @click="emit('focus', r.id)">{{
          t('Work here')
        }}</BaseButton>
      </div>
      <span
        >{{ t('Wrong') }} {{ r.wrong }} · {{ t('Missing') }}
        {{ r.remaining - r.unknown - r.wrong }} · {{ t('{n} unobserved', { n: r.unknown }) }}</span
      >
      <details v-if="r.remaining">
        <DisclosureHeader
          >{{ t('Remaining by color')
          }}<template #meta>{{ r.remaining }}</template></DisclosureHeader
        >
        <div class="flex flex-wrap gap-x-2 gap-y-1">
          <template v-for="(n, i) in r.colors" :key="i"
            ><span v-if="n">{{ t(i ? colorPalette[i].name : 'Custom') }} {{ n }}</span></template
          >
        </div>
      </details>
    </div>
  </details>
</template>
