<script setup>
// SPDX-License-Identifier: MPL-2.0
import { computed, reactive, ref, toRef, useTemplateRef, watch } from 'vue';
import { useWindowSize } from '@vueuse/core';
import BaseButton from '@/components/common/BaseButton.vue';
import IconButton from '@/components/common/IconButton.vue';
import MarbleIcon from '@/components/common/MarbleIcon.vue';
import { useAreaGestures } from '@/composables/ui/useAreaGestures.js';
import { useAreaView } from '@/composables/ui/useAreaView.js';
import { capacity } from '@/utils/paintingBlocks.js';
import { t, translateError } from '@/i18n/index.js';

const props = defineProps({
  template: Object,
  draft: Object,
  load: Function,
  layout: Function,
  cell: Number,
});
const { template, draft } = props;
const { imageWidth, imageHeight } = template;
const surface = useTemplateRef('surface');
const mode = computed(() => draft.state.mode);
const unit = ref('8');
const screen = ref(null);
const viewport = useWindowSize({ type: 'visual' });
function measure() {
  try {
    const { cols, rows } = capacity(props.layout().frame, props.cell);
    screen.value = { width: cols, height: rows };
  } catch {
    screen.value = null;
    if (unit.value === 'screen') unit.value = '8';
  }
}
watch([viewport.width, viewport.height, () => props.cell, mode], measure, {
  immediate: true,
  flush: 'post',
});
const brush = reactive({
  erase: false,
  size: computed(() =>
    unit.value === 'screen' && screen.value
      ? screen.value
      : { width: Number(unit.value), height: Number(unit.value) }
  ),
});
const board = useAreaView(surface, template, draft, props.load, brush);
const { pan, busy, cursor, edge, nudge, clear, handlers } = useAreaGestures(
  template,
  draft,
  board,
  brush
);
defineExpose({ busy, preview: toRef(board, 'preview') });
const shapes = { rectangle: 'Rectangle', polygon: 'Polygon', lasso: 'Lasso' };
const edges = { w: 'Left edge', n: 'Top edge', e: 'Right edge', s: 'Bottom edge' };
const fields = [
  ['x', 'Left', 0, imageWidth - 1],
  ['y', 'Top', 0, imageHeight - 1],
  ['width', 'Width', 1, imageWidth],
  ['height', 'Height', 1, imageHeight],
];
const hint = computed(() => {
  if (board.preview) return 'Only the selected areas are shown. The original image stays saved.';
  if (mode.value === 'map') return 'Drag the image under the frame. The map stays in place.';
  if (pan.value) return 'Drag to pan. Scroll or pinch to zoom.';
  if (mode.value === 'blocks') return 'Drag across blocks to add or remove them.';
  if (mode.value === 'polygon') return 'Tap each corner, then close the shape.';
  if (mode.value === 'lasso') return 'Drag around the area and release to close it.';
  return draft.row.width === imageWidth && draft.row.height === imageHeight
    ? 'Drag to select. Scroll or pinch to zoom.'
    : 'Drag inside to move, outside to redraw. Drag a handle to resize.';
});
function choose(tool) {
  pan.value = false;
  if (tool === 'map') draft.capture();
  else draft.select(tool);
  clear();
}
function changeBrush(erase) {
  pan.value = false;
  brush.erase = erase;
  clear();
}
function togglePan() {
  pan.value = !pan.value;
  if (pan.value && board.level <= 1) board.zoom(1.8);
  clear();
}
function fit() {
  if (mode.value === 'map') {
    draft.shape({ x: 0, y: 0, width: imageWidth, height: imageHeight }, true, {
      ratio: imageWidth / imageHeight,
    });
  } else board.fit();
}
function input(key, e) {
  const n = e.target.valueAsNumber;
  draft.input(key, Number.isFinite(n) ? n : '');
}
function finishInput() {
  draft.finishInput();
  board.reveal();
}
watch([mode, () => draft.state.index], () => {
  pan.value = false;
  brush.erase = false;
  board.preview = false;
  clear();
  board.reveal();
});
watch(
  () => draft.state,
  () => {
    if (!busy.value) board.preview = false;
  }
);
watch(unit, clear);
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1.5">
    <div class="flex flex-wrap items-center justify-between gap-1" :inert="busy">
      <div
        class="flex min-w-0 flex-wrap items-center gap-1"
        role="group"
        :aria-label="t('Selection tools')"
        :inert="board.preview"
      >
        <BaseButton
          compact
          variant="secondary"
          :active="mode === 'map'"
          :disabled="!!template.options?.unplaced"
          @click="choose('map')"
          :title="t('Use the visible part of the map')"
        >
          <MarbleIcon name="map" />{{ t('Current view') }}
        </BaseButton>
        <template v-if="mode === 'map'">
          <BaseButton
            v-for="r in [1, 1.5]"
            :key="r"
            variant="secondary"
            compact
            :active="draft.state.ratio === r"
            @click="draft.aspect(r)"
            >{{ r === 1 ? '1:1' : '3:2' }}</BaseButton
          >
        </template>
        <template v-else>
          <BaseButton
            v-for="(label, key) in shapes"
            :key="key"
            compact
            variant="secondary"
            :active="mode === key && !pan"
            class="max-sm:hidden!"
            @click="choose(key)"
            >{{ t(label) }}</BaseButton
          >
          <select
            class="mm-field w-auto! max-w-28 min-w-0 px-1 sm:hidden"
            :value="mode"
            :aria-label="t('Selection tool')"
            @change="choose($event.target.value)"
          >
            <option v-for="(label, key) in { ...shapes, blocks: 'Blocks' }" :key="key" :value="key">
              {{ t(label) }}
            </option>
          </select>
          <BaseButton
            compact
            variant="secondary"
            :active="mode === 'blocks' && !pan"
            class="max-sm:hidden!"
            @click="choose('blocks')"
          >
            <MarbleIcon name="overview" />{{ t('Blocks') }}
          </BaseButton>
          <IconButton :active="pan" :title="t('Pan image')" icon="pan" @click="togglePan" />
        </template>
      </div>
      <div
        class="flex min-w-0 flex-wrap items-center justify-between gap-0.5 max-sm:w-full"
        role="group"
        :aria-label="t('View and history')"
      >
        <IconButton
          icon="undo"
          :title="t('Undo')"
          :disabled="!draft.canUndo || board.preview"
          @click="draft.rewind()"
        />
        <IconButton
          icon="redo"
          :title="t('Redo')"
          :disabled="!draft.canRedo || board.preview"
          @click="draft.rewind(true)"
        />
        <IconButton
          icon="minus"
          :title="t('Zoom out')"
          :disabled="board.level <= 1.0001 || board.preview"
          @click="board.zoom(1 / 1.4)"
        />
        <span class="min-w-9 text-center text-mm-caption tabular-nums"
          >{{ Number(board.level.toFixed(1)) }}×</span
        >
        <IconButton
          icon="plus"
          :title="t('Zoom in')"
          :disabled="
            (mode === 'map'
              ? Math.min(draft.row.width, draft.row.height) <= 1
              : board.transform.k >= 64) || board.preview
          "
          @click="board.zoom(1.4)"
        />
        <IconButton
          icon="fit"
          :title="t(mode === 'map' ? 'Frame whole template' : 'Fit template')"
          :disabled="board.preview"
          @click="fit"
        />
      </div>
    </div>
    <div
      class="relative h-[clamp(190px,45dvh,480px)] overflow-hidden rounded-mm-medium border border-mm-line bg-mm-subtle max-sm:h-[clamp(158px,calc(65dvh-215px),360px)] mm-landscape:h-[max(135px,42dvh)] [background-image:repeating-conic-gradient(var(--color-mm-line)_0_25%,transparent_0_50%)] [background-size:20px_20px]"
    >
      <canvas
        ref="surface"
        id="bm-area-preview"
        tabindex="0"
        role="group"
        :aria-label="t('Edit work area')"
        aria-describedby="mm-area-hint"
        class="absolute inset-0 size-full touch-none select-none focus-visible:outline-offset-[-2px]"
        :style="{ cursor: board.preview ? 'default' : cursor }"
        v-on="handlers"
        @pointerdown.stop.prevent
        @wheel.stop.prevent
        @click.stop.prevent
        @contextmenu.stop.prevent
      />
    </div>
    <p class="mm-caption" id="mm-area-hint">
      {{ board.message ? translateError(board.message) : t(hint) }}
    </p>
    <div v-if="board.preview" class="flex justify-end">
      <BaseButton variant="secondary" compact @click="board.preview = false">{{
        t('Back to editing')
      }}</BaseButton>
    </div>
    <div
      v-else-if="mode === 'map'"
      class="flex flex-wrap items-center justify-between gap-1"
      :inert="busy"
    >
      <div class="flex gap-1">
        <BaseButton compact variant="secondary" @click="choose('rectangle')"
          ><MarbleIcon name="edit" />{{ t('Refine edges') }}</BaseButton
        >
        <BaseButton compact variant="secondary" @click="choose('blocks')"
          ><MarbleIcon name="overview" />{{ t('Blocks') }}</BaseButton
        >
      </div>
      <span class="mm-caption">X {{ draft.row.x }} · Y {{ draft.row.y }}</span>
    </div>
    <div
      v-else-if="mode === 'rectangle'"
      class="flex flex-wrap items-end justify-between gap-2"
      :inert="busy"
    >
      <div class="grid min-w-0 flex-1 grid-cols-4 gap-1 max-sm:basis-full">
        <label
          v-for="[key, label, min, max] of fields"
          :key="key"
          class="grid min-w-0 gap-0.5 text-mm-caption"
        >
          {{ t(label)
          }}<input
            type="number"
            class="mm-field mm-number min-w-0 px-1.5 tabular-nums"
            :min="min"
            :max="max"
            inputmode="numeric"
            step="1"
            required
            :value="draft.row[key]"
            @input="input(key, $event)"
            @blur="finishInput"
          />
        </label>
      </div>
      <div class="flex min-w-0 items-center gap-1 max-sm:w-full">
        <IconButton
          icon="zoom"
          :title="t('Zoom to selection')"
          :disabled="!draft.valid"
          @click="board.focus"
        />
        <select
          v-model="edge"
          class="mm-field w-auto! min-w-0 flex-1 px-1"
          :aria-label="t('Edge to adjust')"
        >
          <option v-for="(label, s) of edges" :key="s" :value="s">{{ t(label) }}</option>
        </select>
        <IconButton
          icon="minus"
          :title="t('Decrease edge coordinate by one')"
          :disabled="!draft.valid"
          @click="nudge(-1)"
        />
        <span class="text-mm-caption whitespace-nowrap">1 px</span>
        <IconButton
          icon="plus"
          :title="t('Increase edge coordinate by one')"
          :disabled="!draft.valid"
          @click="nudge(1)"
        />
      </div>
    </div>
    <div v-else-if="mode === 'blocks'" class="flex flex-wrap items-center gap-1" :inert="busy">
      <BaseButton
        compact
        variant="secondary"
        :active="!pan && !brush.erase"
        @click="changeBrush(false)"
        ><MarbleIcon name="plus" />{{ t('Add blocks') }}</BaseButton
      >
      <BaseButton
        compact
        variant="secondary"
        :active="!pan && brush.erase"
        @click="changeBrush(true)"
        ><MarbleIcon name="minus" />{{ t('Erase blocks') }}</BaseButton
      >
      <IconButton
        icon="trash"
        :disabled="!draft.valid"
        :title="t('Clear blocks')"
        @click="draft.paint([], true)"
      />
      <IconButton
        icon="zoom"
        :title="t('Zoom to selection')"
        :disabled="!draft.valid"
        @click="board.focus"
      />
      <select
        v-model="unit"
        class="mm-field ml-auto w-auto! min-w-0 px-1.5"
        :aria-label="t('Block size')"
        @focus="measure"
      >
        <option v-for="n in [1, 4, 8, 16]" :key="n" :value="String(n)">{{ n }} × {{ n }}</option>
        <option v-if="screen" value="screen">
          {{ t('One screen') }} · {{ screen.width }} × {{ screen.height }}
        </option>
      </select>
    </div>
    <div v-else class="flex flex-wrap items-center gap-1" :inert="busy">
      <IconButton
        icon="zoom"
        :title="t('Zoom to selection')"
        :disabled="!draft.valid"
        @click="board.focus"
      />
      <template v-if="draft.state.drawing.length">
        <BaseButton
          compact
          variant="secondary"
          :disabled="draft.state.drawing.length < 3"
          @click="draft.closeShape()"
          >{{ t('Close shape') }} ({{ draft.state.drawing.length }})</BaseButton
        >
        <BaseButton
          compact
          variant="quiet"
          @click="draft.change({ drawing: draft.state.drawing.slice(0, -1) })"
          >{{ t('Undo point') }}</BaseButton
        >
        <BaseButton compact variant="quiet" @click="draft.change({ drawing: [] })">{{
          t('Clear line')
        }}</BaseButton>
      </template>
    </div>
  </div>
</template>
