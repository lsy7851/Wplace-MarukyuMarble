<script setup>
// SPDX-License-Identifier: MPL-2.0
import { t, translateError } from '@/i18n/index.js';
import { computed, ref } from 'vue';
import BaseModal from '@/components/modals/BaseModal.vue';
import BaseButton from '@/components/common/BaseButton.vue';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { selectionBetween, validArea } from '@/utils/workArea.js';

const props = defineProps({ template: { type: Object, required: true } });
const emit = defineEmits(['close']);
const store = useTemplateStore();
const settings = useSettingsStore();
const saving = ref(false);
const error = ref('');
const { imageWidth, imageHeight, workArea: saved } = props.template;
const whole = { x: 0, y: 0, width: imageWidth, height: imageHeight };
const fields = [
  { key: 'x', label: 'Left', min: 0, max: imageWidth - 1 },
  { key: 'y', label: 'Top', min: 0, max: imageHeight - 1 },
  { key: 'width', label: 'Width', min: 1, max: imageWidth },
  { key: 'height', label: 'Height', min: 1, max: imageHeight },
];
const area = ref(
  saved ? { x: saved.x, y: saved.y, width: saved.width, height: saved.height } : { ...whole }
);
const valid = computed(() => validArea(props.template, area.value));
const selection = computed(() => ({
  left: (area.value.x / imageWidth) * 100 + '%',
  top: (area.value.y / imageHeight) * 100 + '%',
  width: (area.value.width / imageWidth) * 100 + '%',
  height: (area.value.height / imageHeight) * 100 + '%',
}));
const aspect = imageWidth / imageHeight;
const frame = {
  aspectRatio: String(aspect),
  width: `min(100%, max(14px, calc(var(--preview-height) * ${aspect})))`,
  minHeight: '14px',
  maxHeight: 'var(--preview-height)',
};

let drag;
function position(event) {
  const box = event.currentTarget.getBoundingClientRect();
  const pixel = (value, size) => Math.max(0, Math.min(size - 1, Math.floor(value * size)));
  return {
    x: pixel((event.clientX - box.left) / box.width, imageWidth),
    y: pixel((event.clientY - box.top) / box.height, imageHeight),
  };
}

function start(event) {
  if (event.button !== 0 || !event.isPrimary || saving.value) return;
  event.currentTarget.setPointerCapture(event.pointerId);
  drag = { id: event.pointerId, origin: position(event), before: area.value };
  move(event);
}
function move(event) {
  if (event.pointerId !== drag?.id) return;
  area.value = selectionBetween(drag.origin, position(event));
  error.value = '';
}
function stop(event) {
  if (event.pointerId !== drag?.id) return;
  if (event.type === 'pointercancel') area.value = drag.before;
  else move(event);
  drag = undefined;
}

async function save(rect) {
  if (saving.value) return;
  saving.value = true;
  error.value = '';
  try {
    await store.saveWorkArea(props.template.id, rect);
    emit('close');
  } catch (e) {
    error.value = e.message;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <BaseModal
    :model-value="true"
    :title="t('Work area')"
    :show-close="!saving"
    :close-on-esc="!saving"
    :mobile-mode="settings.mobileMode"
    @close="emit('close')"
  >
    <div class="flex flex-col gap-2 text-mm-body" :inert="saving">
      <div>
        <h3 class="truncate text-mm-heading" :title="template.displayName">
          {{ template.displayName }}
        </h3>
        <p class="mm-caption">{{ imageWidth }} × {{ imageHeight }} px</p>
      </div>
      <p>{{ t('Drag over the preview or enter pixel values. The top-left pixel is (0, 0).') }}</p>
      <div class="rounded-mm-medium border border-mm-line bg-mm-subtle p-2">
        <div
          id="bm-area-preview"
          class="relative mx-auto cursor-crosshair touch-none overflow-hidden bg-white select-none [--preview-height:236px] max-sm:[--preview-height:clamp(112px,24dvh,236px)]"
          :style="frame"
          @pointerdown.prevent.stop="start"
          @pointermove="move"
          @pointerup="stop"
          @pointercancel="stop"
        >
          <img
            v-if="template.thumbnail"
            :src="template.thumbnail"
            alt=""
            draggable="false"
            class="pointer-events-none absolute inset-0 size-full [image-rendering:pixelated]"
          />
          <div
            v-if="valid"
            class="pointer-events-none absolute min-h-px min-w-px border-2 border-mm-action shadow-[0_0_0_999px_#10182888,inset_0_0_0_1px_white]"
            :style="selection"
          />
        </div>
      </div>
      <div class="grid grid-cols-4 gap-2 max-[310px]:grid-cols-2">
        <label
          v-for="field in fields"
          :key="field.key"
          class="flex min-w-0 flex-col gap-1 text-mm-label"
        >
          {{ t(field.label) }}
          <input
            v-model.number="area[field.key]"
            type="number"
            class="mm-field mm-number min-w-0 px-1 tabular-nums"
            :min="field.min"
            :max="field.max"
            step="1"
            inputmode="numeric"
            required
            @input="error = ''"
          />
        </label>
      </div>
      <p v-if="!valid || error" role="alert" class="text-mm-danger">
        {{ translateError(error || 'Choose an area inside the template.') }}
      </p>
      <p v-else class="mm-caption">
        {{
          t('The map, progress and color counts will use this area. Your full image stays saved.')
        }}
      </p>
      <div v-if="saved" class="flex flex-wrap justify-between gap-1">
        <BaseButton
          v-if="saved.enabled"
          variant="secondary"
          compact
          @click="save({ ...saved, enabled: false })"
        >
          {{ t('Show full template') }}
        </BaseButton>
        <BaseButton variant="quiet" compact @click="save(null)">{{ t('Forget area') }}</BaseButton>
      </div>
    </div>
    <template #footer>
      <BaseButton variant="quiet" :disabled="saving" @click="emit('close')">{{
        t('Cancel')
      }}</BaseButton>
      <BaseButton :disabled="saving || !valid" :aria-busy="saving" @click="save(area)">
        {{ t(saving ? 'Saving…' : 'Use area') }}
      </BaseButton>
    </template>
  </BaseModal>
</template>
