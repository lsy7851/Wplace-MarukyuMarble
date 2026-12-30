<script setup>
// SPDX-License-Identifier: MPL-2.0
import { ref, shallowRef, watch } from 'vue';
import BaseButton from '@/components/common/BaseButton.vue';
import DisclosureHeader from '@/components/common/DisclosureHeader.vue';
import { useNavigation } from '@/composables/ui/useNavigation.js';
import { t, translateError } from '@/i18n/index.js';
import { useReviewStore } from '@/stores/reviewStore.js';
import { readDraft } from '@/utils/pixelInspection.js';

const review = useReviewStore();
const { flyToCoordinates } = useNavigation();
const draft = shallowRef(null);
const busy = ref(false);
const error = ref('');
const problem = {
  outside: 'Outside the selection',
  wrong: 'Wrong color',
  correct: 'Already correct',
  conflict: 'Target conflict',
  unknown: 'Unobserved',
};

let generation = 0;
function clear() {
  generation++;
  draft.value = null;
  error.value = '';
}
watch([() => review.scope, () => review.result], clear);

async function check() {
  clear();
  const current = generation;
  busy.value = true;
  try {
    const { tiles, skipped } = readDraft(window.mmmap);
    if (!tiles.length) {
      error.value = 'No readable paint preview. Nothing was checked.';
      return;
    }
    const result = await review.checkDraft(tiles);
    if (current === generation)
      draft.value = { ...result, skipped, at: new Date().toLocaleTimeString() };
  } catch (e) {
    if (current === generation) error.value = e.message;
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
  <details id="mm-draft-check" @toggle="!$event.target.open && clear()">
    <DisclosureHeader>{{ t('Pre-submit check') }}</DisclosureHeader>
    <div class="grid min-w-0 gap-1.5 rounded-mm-small border border-mm-line p-2">
      <p>
        {{
          t(
            'Compare unsubmitted Wplace pixels with the template. Nothing will be painted or submitted.'
          )
        }}
      </p>
      <BaseButton
        id="mm-check-draft"
        compact
        variant="secondary"
        :disabled="busy || review.busy"
        @click="check"
        >{{ t('Check now') }}</BaseButton
      >
      <p class="mm-caption">
        {{
          t(
            'Only readable, opaque pixels are checked. Erased pixels are skipped. Check again after editing.'
          )
        }}
      </p>
      <div v-if="draft" class="grid gap-1" role="status">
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
      <p v-if="error" role="alert" class="text-mm-danger">{{ translateError(error) }}</p>
    </div>
  </details>
</template>
