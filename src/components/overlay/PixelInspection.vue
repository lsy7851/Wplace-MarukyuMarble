<script setup>
// SPDX-License-Identifier: MPL-2.0
import { computed, ref, shallowRef, watch } from 'vue';
import { useReviewStore } from '@/stores/reviewStore.js';
import { useBoardFeed } from '@/stores/boardFeed.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useCoordinateStore } from '@/stores/coordinateStore.js';
import { useIndexedDB } from '@/composables/storage/useIndexedDB.js';
import { useNavigation } from '@/composables/ui/useNavigation.js';
import { t, translateError } from '@/i18n/index.js';
import { findColorByKey } from '@/utils/colorPalette.js';
import { probePixel, readDraft } from '@/utils/pixelInspection.js';
import ColorSwatch from '@/components/common/ColorSwatch.vue';
import BaseButton from '@/components/common/BaseButton.vue';

const review = useReviewStore(),
  feed = useBoardFeed(),
  store = useTemplateStore(),
  db = useIndexedDB(),
  coords = useCoordinateStore();
const { flyToCoordinates } = useNavigation();
const point = computed(() =>
  coords.hasCoords ? [coords.tileX, coords.tileY, coords.pixelX, coords.pixelY] : null
);
const pixel = shallowRef(null),
  draft = shallowRef(null),
  opened = ref(false),
  error = ref(''),
  busy = ref(false);
const problem = {
  outside: 'Outside the selection',
  wrong: 'Wrong color',
  correct: 'Already correct',
  conflict: 'Target conflict',
  unknown: 'Unobserved',
};
const title = (key) => (key ? t(findColorByKey(key)?.name ?? 'RGB') + ' · ' + key : t('Empty'));
const record = computed(() =>
  point.value ? feed.recent.get(point.value.slice(0, 2).join(',')) : null
);
watch([opened, point, record, () => review.scope], async (_, __, onCleanup) => {
  pixel.value = null;
  if (!opened.value || !point.value) return;
  let valid = true;
  onCleanup(() => (valid = false));
  try {
    const p = await probePixel(store.enabledTemplates, db, feed.recent, point.value);
    if (valid) pixel.value = p;
  } catch (e) {
    if (valid) error.value = e.message;
  }
});
watch([opened, () => review.enabled, () => review.scope, () => review.result], () => {
  draft.value = null;
  error.value = '';
});
async function check() {
  busy.value = true;
  draft.value = null;
  error.value = '';
  try {
    const { tiles, skipped } = readDraft(window.mmmap);
    if (!tiles.length) {
      error.value = 'No readable draft canvas. No check was performed.';
      return;
    }
    const result = await review.checkDraft(tiles);
    draft.value = { ...result, skipped, at: new Date().toLocaleTimeString() };
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}
async function visit(example) {
  try {
    await flyToCoordinates(example.coords, 19.5, 'wrong');
  } catch (e) {
    error.value = e.message;
  }
}
</script>
<template>
  <details id="mm-pixel-inspection" @toggle="opened = $event.target.open">
    <summary class="cursor-pointer py-1 text-mm-label">
      {{ t(review.enabled ? 'Eyedropper and draft check' : 'Pixel eyedropper') }}
    </summary>
    <div v-if="opened" class="grid min-w-0 gap-1 rounded-mm-small border border-mm-line p-2">
      <p v-if="!point" class="mm-caption">
        {{ t('Select a pixel in Wplace to compare the original map and template colors.') }}
      </p>
      <template v-else-if="pixel">
        <div class="flex flex-wrap items-center justify-between gap-1 text-mm-secondary">
          <span>{{ point.join(', ') }}</span
          ><span v-if="pixel.observedAt">{{
            t('Seen {time}', { time: new Date(pixel.observedAt).toLocaleTimeString() })
          }}</span>
        </div>
        <div class="flex items-center gap-1">
          <b>{{ t('Map') }}</b>
          <ColorSwatch v-if="pixel.actual" size="sm" :rgb="pixel.actual.split(',').map(Number)" />
          {{ pixel.actual === undefined ? t('Unobserved') : title(pixel.actual) }}
        </div>
        <div v-for="item in pixel.targets" :key="item.id" class="grid gap-1">
          <span class="truncate font-semibold"
            >{{ item.name }} {{ store.referenceId === item.id ? '✓' : '' }}</span
          >
          <div class="flex items-center gap-1">
            <ColorSwatch size="sm" :rgb="item.key.split(',').map(Number)" />{{ title(item.key) }}
          </div>
        </div>
        <p v-if="!pixel.targets.length">{{ t('Outside the selection') }}</p>
      </template>
      <template v-if="review.enabled">
        <BaseButton
          compact
          variant="secondary"
          id="mm-check-draft"
          :disabled="busy || review.busy"
          @click="check"
          >{{ t('Check current draft') }}</BaseButton
        >
        <p class="mm-caption">
          {{
            t(
              'Only readable opaque drafts are checked. Erasing is not visible. Recheck after changes.'
            )
          }}
        </p>
        <div v-if="draft" class="grid gap-1">
          <p>{{ t('Checked {n} pixels at {time}', { n: draft.checked, time: draft.at }) }}</p>
          <p v-if="draft.skipped">{{ t('Some layers or pixels could not be read.') }}</p>
          <span v-for="(label, key) in problem" :key="key">{{ t(label) }} · {{ draft[key] }}</span>
          <BaseButton
            v-for="example in draft.examples"
            :key="example.coords.join()"
            variant="quiet"
            compact
            @click="visit(example)"
            >{{ t(problem[example.problem]) }} · {{ example.coords.join(',') }}</BaseButton
          >
        </div>
      </template>
      <p v-if="error" role="alert" class="text-mm-danger">{{ translateError(error) }}</p>
    </div>
  </details>
</template>
