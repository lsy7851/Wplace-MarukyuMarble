<script setup>
// SPDX-License-Identifier: MPL-2.0
import { t, translateError } from '@/i18n/index.js';
import { computed, ref } from 'vue';
import AreaReport from '@/components/modals/AreaReport.vue';
import BaseModal from '@/components/modals/BaseModal.vue';
import BaseButton from '@/components/common/BaseButton.vue';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { normalizeRegions, polygonBox } from '@/utils/areaGeometry.js';
import { useIndexedDB } from '@/composables/storage/useIndexedDB.js';
import { importAreas, exportAreas } from '@/utils/areaExchange.js';
import { downloadBlob } from '@/utils/download.js';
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
const db = useIndexedDB();
const load = (key) => db.loadTile(props.template.id, key);
const current = ref(0);
const mode = ref(saved?.regions?.[0]?.points ? 'polygon' : 'rectangle');
const drawing = ref([]);
const picker = ref(null);
const blank = ({ x, y, width, height }) => ({
  x,
  y,
  width,
  height,
  selected: true,
  exclude: false,
  name: '',
  assignee: '',
});
const rows = ref(
  saved?.regions ? JSON.parse(JSON.stringify(saved.regions)) : [blank(saved ?? whole)]
);
const area = computed(() => rows.value[current.value]);
const valid = computed(() => validArea(props.template, area.value));
const checked = computed(() => {
  try {
    return normalizeRegions(props.template, rows.value);
  } catch {
    return null;
  }
});
const ready = computed(() => checked.value && !drawing.value.length);
const caption = (i) => rows.value[i].name.trim() || t('Area {n}', { n: i + 1 });
function choose(i) {
  current.value = i;
  mode.value = area.value.points ? 'polygon' : 'rectangle';
  drawing.value = [];
  error.value = '';
}
function focusArea(id) {
  rows.value.forEach((r, i) => {
    if (!r.exclude) r.selected = i === id;
  });
  choose(id);
}
function add() {
  const width = Math.max(1, Math.floor(imageWidth / 2)),
    height = Math.max(1, Math.floor(imageHeight / 2));
  rows.value.push(
    blank({
      x: Math.floor((imageWidth - width) / 2),
      y: Math.floor((imageHeight - height) / 2),
      width,
      height,
    })
  );
  choose(rows.value.length - 1);
}
function remove() {
  rows.value.splice(current.value, 1);
  choose(Math.max(0, current.value - 1));
}
function apply() {
  if (!ready.value) return;
  const r = area.value;
  if (rows.value.length === 1 && !r.points && !r.name.trim() && !r.assignee.trim()) {
    const { x, y, width, height } = r;
    return save({ x, y, width, height });
  }
  return save(checked.value);
}
async function exchange(file) {
  if (saving.value) return;
  saving.value = true;
  error.value = '';
  try {
    if (file) {
      if (file.size > 512 * 1024) throw new Error('Unsupported area file.');
      const imported = await importAreas(props.template, JSON.parse(await file.text()), load);
      rows.value = imported;
      choose(0);
    } else {
      const record = await exportAreas(props.template, rows.value, load);
      downloadBlob(
        new Blob([JSON.stringify(record)], { type: 'application/json' }),
        'marukyu-areas.json'
      );
    }
  } catch (e) {
    error.value = e instanceof SyntaxError ? 'Unsupported area file.' : e.message;
  } finally {
    saving.value = false;
  }
}
function pick(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (file) exchange(file);
}
const aspect = imageWidth / imageHeight;
const frame = {
  aspectRatio: String(aspect),
  width: `min(100%, max(14px, calc(var(--preview-height) * ${aspect})))`,
  minHeight: '14px',
  maxHeight: 'var(--preview-height)',
};

let drag;
function point(event, edge = false) {
  const box = event.currentTarget.getBoundingClientRect();
  const cell = (n, size) =>
    Math.max(0, Math.min(size - Number(!edge), edge ? Math.round(n * size) : Math.floor(n * size)));
  return [
    cell((event.clientX - box.left) / box.width, imageWidth),
    cell((event.clientY - box.top) / box.height, imageHeight),
  ];
}
function append(p) {
  const prev = drawing.value.at(-1);
  if (!prev || prev[0] !== p[0] || prev[1] !== p[1]) {
    if (drawing.value.length >= 2048) drawing.value = drawing.value.filter((_, i) => i % 2 === 0);
    drawing.value.push(p);
  }
}
function finish() {
  const points = drawing.value;
  const box = polygonBox(points);
  if (points.length < 3 || !validArea(props.template, box)) {
    error.value = 'Draw a closed shape with at least three points.';
    return;
  }
  Object.assign(area.value, box, { points });
  drawing.value = [];
  error.value = '';
}
function changeMode(next) {
  mode.value = next;
  drawing.value = [];
  if (next === 'rectangle') delete area.value.points;
  error.value = '';
}
function start(event) {
  if (event.button !== 0 || !event.isPrimary || saving.value) return;
  error.value = '';
  if (mode.value === 'polygon') {
    append(point(event, true));
    return;
  }
  event.currentTarget.setPointerCapture(event.pointerId);
  const [x, y] = point(event);
  drag = { id: event.pointerId, origin: { x, y }, before: { ...area.value } };
  drawing.value = [];
  move(event);
}
function move(event) {
  if (event.pointerId !== drag?.id) return;
  if (mode.value === 'lasso') return append(point(event, true));
  const [x, y] = point(event);
  Object.assign(area.value, selectionBetween(drag.origin, { x, y }));
}
function stop(event) {
  if (event.pointerId !== drag?.id) return;
  if (event.type === 'pointercancel') {
    rows.value[current.value] = drag.before;
    drawing.value = [];
  } else {
    move(event);
    if (mode.value === 'lasso') finish();
  }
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
      <div class="flex flex-wrap items-center gap-1">
        <BaseButton
          v-for="tool in ['rectangle', 'polygon', 'lasso']"
          :key="tool"
          compact
          variant="secondary"
          :active="mode === tool"
          @click="changeMode(tool)"
        >
          {{ t({ rectangle: 'Rectangle', polygon: 'Polygon', lasso: 'Lasso' }[tool]) }}
        </BaseButton>
        <BaseButton
          compact
          variant="quiet"
          :disabled="!checked || rows.length >= 128"
          @click="add"
          >{{ t('Add area') }}</BaseButton
        >
      </div>
      <p class="mm-caption">
        {{
          t(
            mode === 'rectangle'
              ? 'Drag over the preview or enter pixel values. The top-left pixel is (0, 0).'
              : mode === 'polygon'
                ? 'Tap each corner, then close the shape.'
                : 'Drag around the area and release to close it.'
          )
        }}
      </p>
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
          <svg
            class="pointer-events-none absolute inset-0 size-full"
            :viewBox="'0 0 ' + imageWidth + ' ' + imageHeight"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <g
              v-for="(r, i) in rows"
              :key="i"
              :class="r.exclude ? 'text-mm-danger' : 'text-mm-action'"
              :opacity="r.selected ? 1 : 0.35"
              fill="currentColor"
              fill-opacity=".20"
              stroke="currentColor"
              :stroke-width="i === current ? 2.5 : 1"
              :stroke-dasharray="r.exclude ? '4,3' : 'none'"
            >
              <polygon
                v-if="r.points"
                vector-effect="non-scaling-stroke"
                :points="r.points.join(' ')"
              />
              <rect
                v-else-if="validArea(template, r)"
                vector-effect="non-scaling-stroke"
                :x="r.x"
                :y="r.y"
                :width="r.width"
                :height="r.height"
              />
            </g>
            <polyline
              v-if="drawing.length"
              :points="drawing.join(' ')"
              vector-effect="non-scaling-stroke"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              class="text-mm-action"
            />
          </svg>
        </div>
      </div>
      <div v-if="drawing.length" class="flex gap-1">
        <BaseButton compact variant="secondary" :disabled="drawing.length < 3" @click="finish"
          >{{ t('Close shape') }} ({{ drawing.length }})</BaseButton
        >
        <BaseButton compact variant="quiet" @click="drawing.pop()">{{
          t('Undo point')
        }}</BaseButton>
        <BaseButton
          compact
          variant="quiet"
          @click="
            drawing = [];
            error = '';
          "
          >{{ t('Clear line') }}</BaseButton
        >
      </div>
      <div v-if="rows.length > 1" class="flex flex-wrap gap-1">
        <BaseButton
          v-for="(r, i) in rows"
          :key="i"
          compact
          :active="current === i"
          variant="secondary"
          class="max-w-full"
          @click="choose(i)"
        >
          <span class="truncate"
            >{{ r.selected ? (r.exclude ? '− ' : '✓ ') : '○ ' }}{{ caption(i) }}</span
          >
        </BaseButton>
      </div>
      <AreaReport v-if="ready" :template="template" :regions="checked.regions" @focus="focusArea" />
      <div class="grid grid-cols-2 gap-2">
        <label class="flex min-w-0 flex-col gap-1 text-mm-label"
          >{{ t('Area name')
          }}<input
            v-model="area.name"
            maxlength="80"
            class="mm-field min-w-0"
            :placeholder="t('Area {n}', { n: current + 1 })"
        /></label>
        <label class="flex min-w-0 flex-col gap-1 text-mm-label"
          >{{ t('Assignee (optional)')
          }}<input v-model="area.assignee" maxlength="80" class="mm-field min-w-0"
        /></label>
      </div>
      <div
        v-if="rows.length > 1 || area.exclude || !area.selected"
        class="flex flex-wrap items-center gap-2 text-mm-label"
      >
        <label class="flex items-center gap-1"
          ><input v-model="area.selected" type="checkbox" />{{ t('Selected') }}</label
        >
        <label class="flex items-center gap-1"
          ><input v-model="area.exclude" type="checkbox" />{{ t('Subtract') }}</label
        >
        <BaseButton
          v-if="rows.length > 1"
          variant="quiet"
          compact
          class="ml-auto"
          @click="remove"
          >{{ t('Remove area') }}</BaseButton
        >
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
            :disabled="!!area.points"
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
      <p v-if="!checked || error" role="alert" class="text-mm-danger">
        {{
          translateError(
            error ||
              (valid && !rows.some((r) => r.selected && !r.exclude)
                ? 'Select at least one included area.'
                : 'Choose an area inside the template.')
          )
        }}
      </p>
      <p v-else class="mm-caption">
        {{
          t('The map, progress and color counts will use this area. Your full image stays saved.')
        }}
      </p>
      <details>
        <summary class="cursor-pointer text-mm-label text-mm-action">
          {{ t('Share areas') }}
        </summary>
        <p class="my-1 mm-caption">
          {{
            t(
              'Share selected areas and aliases only. Import replaces this draft, then review before saving.'
            )
          }}
        </p>
        <p class="my-1 mm-caption">
          {{ t('The artwork must match. Sharing a file does not lock the area.') }}
        </p>
        <div class="flex flex-wrap gap-1">
          <BaseButton compact :disabled="!ready" variant="secondary" @click="exchange()">{{
            t('Export areas')
          }}</BaseButton>
          <BaseButton compact variant="secondary" @click="picker.click()">{{
            t('Import areas')
          }}</BaseButton>
          <input ref="picker" class="hidden" type="file" accept=".json" @change="pick" />
        </div>
      </details>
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
      <BaseButton :disabled="saving || !ready" :aria-busy="saving" @click="apply">
        {{ t(saving ? 'Saving…' : 'Use area') }}
      </BaseButton>
    </template>
  </BaseModal>
</template>
