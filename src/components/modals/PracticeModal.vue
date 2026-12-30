<script setup>
// SPDX-License-Identifier: MPL-2.0
import { computed, ref, watch } from 'vue';
import { t } from '@/i18n/index.js';
import { cellSizes, practice, checkStroke } from '@/utils/paintingBlocks.js';
import BaseModal from '@/components/modals/BaseModal.vue';
import BaseButton from '@/components/common/BaseButton.vue';

const props = defineProps({ cell: Number, device: String });
const emit = defineEmits(['save', 'close']);
const size = ref(props.cell),
  device = ref(props.device);
const stage = ref(0),
  miss = ref(false),
  passed = ref([]);
const goal = computed(() => practice[stage.value % practice.length]);
const marker = (i, j) => ({
  left: goal.value[i] * size.value + 'px',
  top: goal.value[j] * size.value + 'px',
  width: size.value + 'px',
  height: size.value + 'px',
});
let points = [],
  pointer;
function reset() {
  stage.value = 0;
  miss.value = false;
  pointer = undefined;
  points = [];
}
watch(size, reset);
watch(device, () => {
  reset();
  passed.value = [];
});
function record(e) {
  if (pointer !== e.pointerId) return;
  const r = e.currentTarget.getBoundingClientRect();
  for (const point of e.getCoalescedEvents?.() ?? [])
    points.push([point.clientX - r.left, point.clientY - r.top]);
  points.push([e.clientX - r.left, e.clientY - r.top]);
}
function begin(e) {
  if (!e.isPrimary || e.button !== 0 || stage.value === 16) return;
  if ((e.pointerType === 'touch') !== (device.value === 'touch')) {
    device.value = e.pointerType === 'touch' ? 'touch' : 'pointer';
    return;
  }
  pointer = e.pointerId;
  points = [];
  e.currentTarget.setPointerCapture(pointer);
  record(e);
}
function end(e) {
  if (pointer !== e.pointerId) return;
  record(e);
  pointer = undefined;
  if (!checkStroke(goal.value, points, size.value)) {
    reset();
    miss.value = true;
    return;
  }
  miss.value = false;
  if (++stage.value === 16 && !passed.value.includes(size.value)) passed.value.push(size.value);
}
</script>
<template>
  <BaseModal :model-value="true" :title="t('Practice on a local grid')" @close="emit('close')">
    <div class="grid gap-2 text-mm-caption">
      <div class="flex items-center gap-2">
        <select v-model="device" class="mm-field flex-1" :aria-label="t('Input device')">
          <option value="pointer">{{ t('Mouse or trackpad') }}</option>
          <option value="touch">{{ t('Touch') }}</option>
        </select>
        <select v-model.number="size" class="mm-field" :aria-label="t('Cell size')">
          <option v-for="value in cellSizes" :key="value" :value="value">{{ value }} px</option>
        </select>
      </div>
      <p>
        {{
          t(
            'Click the dot or drag from the dot to the ring. Leave 2 px on each side. Pass two rounds in a row.'
          )
        }}
      </p>
      <div class="max-w-full overflow-auto">
        <div
          id="mm-practice-grid"
          class="relative mx-auto touch-none bg-mm-subtle outline outline-mm-line select-none"
          :style="{
            width: size * 6 + 'px',
            height: size * 6 + 'px',
            backgroundSize: size + 'px ' + size + 'px',
            backgroundImage:
              'linear-gradient(to right, currentColor 1px,transparent 1px),linear-gradient(to bottom,currentColor 1px,transparent 1px)',
          }"
          @pointerdown.prevent.stop="begin"
          @pointermove.prevent.stop="record"
          @pointercancel="reset"
          @pointerup.prevent.stop="end"
        >
          <template v-if="stage < 16">
            <span
              class="absolute grid place-items-center bg-mm-selected text-mm-on-selected"
              :style="marker(0, 1)"
              >●</span
            >
            <span
              v-if="stage % 8 >= 4"
              class="absolute grid place-items-center bg-mm-selected text-mm-on-selected"
              :style="marker(2, 3)"
              >◎</span
            >
          </template>
        </div>
      </div>
      <output aria-live="polite"
        >{{ stage }} / 16 ·
        {{
          miss
            ? t('Outside the lane. Try again.')
            : stage === 16
              ? t('Passed')
              : stage % 8 < 4
                ? t('Click')
                : t('Drag')
        }}</output
      >
      <span v-if="passed.length"
        >{{ t('Smallest passed size') }} · {{ Math.min(...passed) }} px</span
      >
    </div>
    <template #footer>
      <BaseButton
        v-if="passed.length"
        variant="secondary"
        @click="emit('save', device, Math.min(...passed))"
        >{{ t('Use smallest passed size') }}</BaseButton
      >
      <BaseButton @click="emit('save', device, size)">{{
        t('Use {n} px', { n: size })
      }}</BaseButton>
    </template>
  </BaseModal>
</template>
