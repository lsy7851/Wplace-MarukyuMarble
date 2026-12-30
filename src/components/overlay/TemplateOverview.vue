<script setup>
// SPDX-License-Identifier: MPL-2.0
import { t } from '@/i18n/index.js';
import BaseButton from '@/components/common/BaseButton.vue';
import MiniProgressTracker from '@/components/overlay/MiniProgressTracker.vue';
import PixelInspection from '@/components/overlay/PixelInspection.vue';
import TouchPalette from '@/components/overlay/TouchPalette.vue';
import { useNavigation } from '@/composables/ui/useNavigation.js';
import { useReviewStore } from '@/stores/reviewStore.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { useToolStore } from '@/stores/toolStore.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { mapCoords } from '@/workers/reviewPixels.js';

defineProps({ minimized: Boolean });
defineEmits(['templates', 'colors']);
const review = useReviewStore();
const store = useTemplateStore();
const status = useStatusStore();
const tools = useToolStore();
const navigation = useNavigation();

async function showConflict() {
  for (const [name, { firstConflict: point }] of review.summaries) {
    if (!point) continue;
    const [tx, ty] = name.split(',').map(Number);
    const coords = mapCoords(tx * 1000 + point[0], ty * 1000 + point[1]);
    try {
      await navigation.flyToCoordinates(coords, 19.5, 'wrong');
    } catch (error) {
      status.handleDisplayError(error.message);
    }
    return;
  }
}
</script>

<template>
  <MiniProgressTracker
    :minimized="minimized"
    :correction="tools.reviewing"
    @templates="$emit('templates')"
    @colors="$emit('colors')"
  />
  <TouchPalette v-if="!minimized" />
  <div
    v-if="!minimized && store.enabledTemplates.length"
    class="grid min-w-0 gap-1.5 text-mm-caption"
  >
    <PixelInspection />
    <BaseButton
      v-if="review.conflicts"
      compact
      variant="quiet"
      class="justify-self-start text-mm-danger"
      @click="showConflict"
      >{{ t('{n} conflicts', { n: review.conflicts.toLocaleString() }) }}</BaseButton
    >
    <label v-if="review.conflicts || store.referenceId" class="grid gap-1"
      >{{ t('Resolve overlaps using') }}
      <select
        id="mm-reference"
        class="mm-field w-full"
        :value="store.referenceId"
        @change="store.setReference($event.target.value)"
      >
        <option value="">{{ t('Skip conflicting targets') }}</option>
        <option v-for="layer in store.enabledTemplates" :key="layer.id" :value="layer.id">
          {{ layer.displayName }}
        </option>
      </select>
    </label>
  </div>
</template>
