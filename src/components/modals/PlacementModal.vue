<script setup>
// SPDX-License-Identifier: MPL-2.0
import { computed, ref, inject, onScopeDispose, watch } from 'vue';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useCoordinateStore } from '@/stores/coordinateStore.js';
import { shiftedCoords, validPlacement } from '@/utils/templatePlacement.js';
import { tileToLatLng, latLngToTile } from '@/utils/coordinates.js';
import { t, translateError } from '@/i18n/index.js';
import BaseModal from '@/components/modals/BaseModal.vue';
import BaseButton from '@/components/common/BaseButton.vue';

const props = defineProps({ template: { type: Object, required: true } });
const emit = defineEmits(['close']);
const root = inject('overlayRoot');
const store = useTemplateStore(),
  selected = useCoordinateStore();
const source = props.template;
const coords = ref(
  source.options?.unplaced
    ? selected.hasCoords
      ? [selected.tileX, selected.tileY, selected.pixelX, selected.pixelY]
      : ['', '', '', '']
    : [...source.coords]
);
const valid = computed(() => validPlacement(source, coords.value));
const changed = computed(
  () => source.options?.unplaced || source.coords.some((n, i) => coords.value[i] !== n)
);
const busy = ref(false),
  error = ref(''),
  drag = ref(false);
const ghost = ref();
const map = window.mmmap;
const arrows = [
  [-1, 0, '←', 'Move left'],
  [0, -1, '↑', 'Move up'],
  [0, 1, '↓', 'Move down'],
  [1, 0, '→', 'Move right'],
];
const labels = ['Tile X', 'Tile Y', 'Pixel X', 'Pixel Y'];
function update(next) {
  if (validPlacement(source, next)) coords.value = [...next];
  else error.value = 'Keep the entire template inside the map.';
}
function useClick() {
  update([selected.tileX, selected.tileY, selected.pixelX, selected.pixelY]);
}
function preview() {
  ghost.value = undefined;
  if (!valid.value || !map?.getCanvas || !map.project || (!drag.value && !changed.value)) return;
  const bounds = map.getCanvas().getBoundingClientRect();
  const [tx, ty, x, y] = coords.value;
  const start = map.project(tileToLatLng(tx, ty, x, y)),
    end = map.project(tileToLatLng(tx, ty, x + source.imageWidth, y + source.imageHeight));
  if (map.getPitch?.() || map.getBearing?.()) return;
  ghost.value = {
    left: bounds.left + start.x + 'px',
    top: bounds.top + start.y + 'px',
    width: Math.max(2, end.x - start.x) + 'px',
    height: Math.max(2, end.y - start.y) + 'px',
  };
}
watch([() => coords.value.join(','), drag], () => {
  error.value = '';
  preview();
});
for (const event of ['move', 'resize']) map?.on?.(event, preview);
onScopeDispose(() => {
  for (const event of ['move', 'resize']) map?.off?.(event, preview);
});
let origin;
function point(e) {
  const r = map.getCanvas().getBoundingClientRect();
  const { lat, lng } = map.unproject([e.clientX - r.left, e.clientY - r.top]);
  const { tileX, tileY, pixelX, pixelY } = latLngToTile(lat, lng);
  return [tileX * 1000 + pixelX, tileY * 1000 + pixelY];
}
function start(e) {
  if (!valid.value || e.button !== 0 || !e.isPrimary) return;
  try {
    const [x, y] = point(e);
    origin = { id: e.pointerId, x, y, coords: [...coords.value] };
    e.currentTarget.setPointerCapture(e.pointerId);
  } catch {
    origin = null;
  }
}
function move(e) {
  if (origin?.id !== e.pointerId) return;
  try {
    const [x, y] = point(e);
    update(shiftedCoords(origin.coords, x - origin.x, y - origin.y));
  } catch {
    origin = null;
  }
}
async function save() {
  if (!valid.value || busy.value || !changed.value) return;
  busy.value = true;
  drag.value = false;
  try {
    await store.place(source.id, coords.value);
    emit('close');
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Teleport :to="root">
    <div
      v-if="ghost"
      :style="ghost"
      class="pointer-events-none fixed z-2147483628 overflow-hidden border-2 border-dashed border-mm-action bg-mm-selected/25 outline outline-white"
    >
      <img
        v-if="source.thumbnail"
        :src="source.thumbnail"
        alt=""
        class="size-full opacity-60 [image-rendering:pixelated]"
      />
    </div>
    <div
      v-if="drag"
      class="fixed inset-0 z-2147483632 cursor-grab touch-none select-none active:cursor-grabbing"
      @pointerdown.stop.prevent="start"
      @pointermove.stop.prevent="move"
      @pointerup="origin = null"
      @lostpointercapture="origin = null"
      @click.prevent.stop
    />
  </Teleport>
  <BaseModal
    :model-value="true"
    :title="t('Position {name}', { name: source.displayName })"
    :close-on-esc="!busy"
    :show-close="!busy"
    @close="emit('close')"
  >
    <fieldset :disabled="busy" class="grid min-w-0 gap-2 text-mm-caption">
      <p>{{ t('Move the whole image. Work areas stay attached.') }}</p>
      <div class="grid grid-cols-4 gap-1">
        <label v-for="(label, i) in labels" :key="label" class="grid gap-1"
          >{{ t(label) }}
          <input
            v-model.number="coords[i]"
            type="number"
            min="0"
            :max="i < 2 ? 2047 : 999"
            class="mm-field mm-number min-w-0 w-full px-1"
          />
        </label>
      </div>
      <div class="grid grid-cols-4 gap-1">
        <BaseButton
          v-for="[dx, dy, icon, label] in arrows"
          :key="label"
          variant="secondary"
          :aria-label="t(label)"
          :title="t(label)"
          :disabled="!valid"
          @click="update(shiftedCoords(coords, dx, dy))"
          >{{ icon }}</BaseButton
        >
      </div>
      <div class="flex flex-wrap gap-1">
        <BaseButton
          v-if="map?.unproject"
          variant="secondary"
          compact
          :active="drag"
          @click="drag = !drag"
          >{{ drag ? t('Finish dragging') : t('Drag on map') }}</BaseButton
        >
        <BaseButton v-if="selected.hasCoords" compact variant="quiet" @click="useClick">{{
          t('Use clicked pixel')
        }}</BaseButton>
        <BaseButton
          v-if="source.previousCoords"
          id="mm-undo-position"
          compact
          variant="quiet"
          @click="update(source.previousCoords)"
          >{{ t('Previous position') }}</BaseButton
        >
        <BaseButton
          v-if="changed && !source.options?.unplaced"
          compact
          variant="quiet"
          @click="update(source.coords)"
          >{{ t('Reset') }}</BaseButton
        >
      </div>
      <p v-if="drag">{{ t('Drag outside this dialog to shift the preview. Save to apply.') }}</p>
      <p v-if="!valid || error" class="text-mm-danger" role="alert">
        {{ translateError(error || 'Keep the entire template inside the map.') }}
      </p>
    </fieldset>
    <template #footer>
      <BaseButton variant="quiet" :disabled="busy" @click="emit('close')">{{
        t('Cancel')
      }}</BaseButton>
      <BaseButton id="mm-save-position" :disabled="busy || !valid || !changed" @click="save">{{
        t('Save position')
      }}</BaseButton>
    </template>
  </BaseModal>
</template>
