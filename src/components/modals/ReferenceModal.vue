<script setup>
// SPDX-License-Identifier: MPL-2.0
import { computed, inject, ref, shallowRef, watch } from 'vue';
import { useEventListener } from '@vueuse/core';
import { t, translateError } from '@/i18n/index.js';
import { containingCell, observedRect, isolateArt, imageBlob } from '@/utils/referenceArt.js';
import { selectionBetween } from '@/utils/workArea.js';
import { useBoardFeed } from '@/stores/boardFeed.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useUserStore } from '@/stores/userStore.js';
import { useImageProcessing } from '@/composables/features/useImageProcessing.js';
import { Template } from '@/models/Template.js';
import { numberToEncoded } from '@/utils/encoding.js';
import BaseModal from '@/components/modals/BaseModal.vue';
import BaseButton from '@/components/common/BaseButton.vue';

const emit = defineEmits(['close']);
const root = inject('overlayRoot'),
  store = useTemplateStore(),
  feed = useBoardFeed(),
  user = useUserStore();
const { createTemplateTiles } = useImageProcessing();
const selecting = ref(false),
  busy = ref(false),
  box = ref(),
  error = ref('');
const source = shallowRef(null),
  result = shallowRef(null),
  preview = ref(null),
  cutout = ref(null);
const name = ref(t('Reference image')),
  background = ref(),
  seed = ref(),
  mode = ref('connected'),
  diagonal = ref(false);
const frame = computed(() =>
  box.value
    ? {
        top: box.value.y + 'px',
        left: box.value.x + 'px',
        width: box.value.width + 'px',
        height: box.value.height + 'px',
      }
    : {}
);
function draw(element, image) {
  if (!element || !image) return;
  // Do not allocate a second full-sized preview surface.
  const scale = Math.min(1, 840 / Math.max(image.width, image.height));
  element.width = Math.max(1, Math.round(scale * image.width));
  element.height = Math.max(1, Math.round(scale * image.height));
  const ctx = element.getContext('2d');
  if (scale === 1) {
    ctx.putImageData(image, 0, 0);
    return;
  }
  const small = ctx.createImageData(element.width, element.height);
  const input = new Uint32Array(image.data.buffer),
    out = new Uint32Array(small.data.buffer);
  for (let j = 0; j < element.height; j++)
    for (let i = 0; i < element.width; i++)
      out[j * element.width + i] =
        input[
          Math.floor((j * image.height) / element.height) * image.width +
            Math.floor((i * image.width) / element.width)
        ];
  ctx.putImageData(small, 0, 0);
}
watch([source, preview], () => draw(preview.value, source.value?.image), { flush: 'post' });
watch([result, cutout], () => draw(cutout.value, result.value?.image), { flush: 'post' });
watch([seed, source, background, diagonal], () => {
  if (!source.value) return;
  try {
    result.value = isolateArt(source.value, {
      seed: seed.value,
      background: background.value,
      diagonal: diagonal.value,
    });
    error.value = '';
  } catch (e) {
    result.value = null;
    error.value = e.message;
  }
});
let start, rect, map;
function begin() {
  map = window.mmmap;
  if (!map?.unproject || !map?.getCanvas) {
    error.value = 'The map is not ready yet.';
    return;
  }
  if (map.getBearing?.() || map.getPitch?.()) {
    error.value = 'Level and straighten the map before using screen guidance.';
    return;
  }
  error.value = '';
  rect = map.getCanvas().getBoundingClientRect();
  start = null;
  box.value = null;
  selecting.value = true;
}
function point(e) {
  return {
    x: Math.max(rect.left, Math.min(rect.right - 1, e.clientX)),
    y: Math.max(rect.top, Math.min(rect.bottom - 1, e.clientY)),
  };
}
function origin(e) {
  if (e.button !== 0 || !e.isPrimary) return;
  start = { ...point(e), id: e.pointerId };
  e.currentTarget.setPointerCapture(e.pointerId);
  update(e);
}
function update(e) {
  if (start?.id !== e.pointerId) return;
  box.value = selectionBetween(start, point(e));
}
function cancel() {
  selecting.value = false;
  start = null;
  box.value = null;
}
useEventListener(
  document,
  'keydown',
  (e) => {
    if (selecting.value && e.key === 'Escape') {
      e.preventDefault();
      cancel();
    }
  },
  true
);
async function finish(e) {
  if (start?.id !== e.pointerId) return;
  const a = start,
    b = point(e);
  cancel();
  busy.value = true;
  try {
    const project = (p) => containingCell(map.unproject([p.x - rect.left, p.y - rect.top]));
    const selected = selectionBetween(project(a), project(b));
    const data = await observedRect(new Map(feed.recent), selected);
    seed.value = background.value = undefined;
    source.value = data;
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}
function pick(e) {
  const r = e.currentTarget.getBoundingClientRect();
  const { width, height, data } = source.value.image;
  const x = Math.min(width - 1, Math.max(0, Math.floor(((e.clientX - r.left) * width) / r.width)));
  const y = Math.min(
    height - 1,
    Math.max(0, Math.floor(((e.clientY - r.top) * height) / r.height))
  );
  if (mode.value === 'background') {
    background.value = new Uint32Array(data.buffer)[y * width + x];
    mode.value = 'connected';
  } else seed.value = { x, y };
}
async function save() {
  if (!result.value || !name.value.trim() || busy.value) return;
  busy.value = true;
  try {
    const { image, coords } = result.value;
    const { tiles, ...stats } = await createTemplateTiles(await imageBlob(image), coords);
    const template = new Template({
      ...stats,
      id: crypto.randomUUID(),
      displayName: name.value.trim(),
      coords,
      authorID: numberToEncoded(user.userId || 0),
      enabled: false,
    });
    await store.addTemplate(template, tiles);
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
      v-if="selecting && box"
      class="pointer-events-none fixed z-mm-preview border-2 border-white bg-mm-action/15 outline-2 outline-mm-action"
      :style="frame"
    />
    <div
      v-if="selecting"
      class="fixed inset-0 z-mm-capture cursor-crosshair touch-none select-none"
      id="mm-reference-select"
      @pointerdown.prevent.stop="origin"
      @pointermove.prevent.stop="update"
      @pointerup.prevent.stop="finish"
      @pointercancel="cancel"
      @wheel.stop.prevent
    >
      <div
        class="absolute top-2 left-1/2 flex w-max max-w-[95vw] -translate-x-1/2 items-center gap-2 rounded-mm-medium bg-mm-surface p-2 text-mm-label text-mm-text"
        @pointerdown.stop
        @pointerup.stop
      >
        {{ t('Drag a rectangle on the map.')
        }}<BaseButton variant="secondary" compact @click="cancel">{{ t('Cancel') }}</BaseButton>
      </div>
    </div>
  </Teleport>
  <BaseModal
    :model-value="!selecting"
    :title="t('Create a reference from the map')"
    :show-close="!busy"
    :close-on-esc="!busy"
    @close="emit('close')"
  >
    <fieldset class="grid min-w-0 gap-2 text-mm-label" :disabled="busy">
      <p class="mm-caption">
        {{ t('Uses recently seen map tiles only. The reference starts hidden.') }}
      </p>
      <BaseButton id="mm-reference-draw" compact variant="secondary" @click="begin">{{
        t('Select rectangle')
      }}</BaseButton>
      <template v-if="source">
        <p v-if="source.unseen" class="text-mm-danger">
          {{ t('Unseen pixels will stay transparent. Count {n}', { n: source.unseen }) }}
        </p>
        <div class="flex flex-wrap gap-1">
          <BaseButton
            compact
            variant="secondary"
            :active="mode === 'connected'"
            @click="mode = 'connected'"
            >{{ t('Pick connected art') }}</BaseButton
          >
          <BaseButton
            compact
            variant="secondary"
            :active="mode === 'background'"
            @click="mode = 'background'"
            >{{ t('Pick background') }}</BaseButton
          >
          <BaseButton compact variant="quiet" @click="seed = background = undefined">{{
            t('Full rectangle')
          }}</BaseButton>
        </div>
        <p class="mm-caption">
          {{ t('Tap the original preview below. The result appears underneath.') }}
        </p>
        <canvas
          ref="preview"
          id="mm-reference-input"
          class="mx-auto max-h-44 max-w-full cursor-crosshair bg-mm-subtle [image-rendering:pixelated]"
          @click="pick"
        />
        <label
          ><input type="checkbox" v-model="diagonal" /> {{ t('Join diagonal neighbors') }}</label
        >
        <template v-if="result">
          <canvas
            ref="cutout"
            class="mx-auto max-h-40 max-w-full bg-mm-subtle [image-rendering:pixelated]"
          />
          <p>
            {{ result.image.width }} × {{ result.image.height }} · {{ result.count }} px ·
            {{ result.coords.join(', ') }}
          </p>
          <p v-if="result.boundary" class="text-mm-danger">
            {{
              t('The artwork touches an edge or an unseen tile. The selection may be incomplete.')
            }}
          </p>
          <label
            >{{ t('Template name') }}<input class="mm-field w-full" v-model="name" maxlength="200"
          /></label>
        </template>
      </template>
      <p v-if="error" role="alert" class="text-mm-danger">{{ translateError(error) }}</p>
    </fieldset>
    <template #footer>
      <BaseButton variant="quiet" :disabled="busy" @click="emit('close')">{{
        t('Cancel')
      }}</BaseButton>
      <BaseButton
        id="mm-reference-save"
        :disabled="busy || !result || !name.trim()"
        @click="save"
        >{{ t('Save reference') }}</BaseButton
      >
    </template>
  </BaseModal>
</template>
