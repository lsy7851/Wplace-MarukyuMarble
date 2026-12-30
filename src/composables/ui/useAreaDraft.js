// SPDX-License-Identifier: MPL-2.0
import { computed, reactive, ref, shallowRef } from 'vue';
import {
  MAX_AREA_POINTS,
  normalizeRegions,
  polygonBox,
  validAreaBox,
  validBox,
} from '@/utils/areaGeometry.js';
import { blocksRegion, regionBlocks } from '@/utils/areaBlocks.js';
import { areaFromMap, frameBox } from '@/utils/areaViewport.js';

const tooMany = 'Too many edges. Choose a larger block or simplify the shape.';

function blank({ x, y, width, height }) {
  return { x, y, width, height, selected: true, exclude: false, name: '', assignee: '' };
}

function toolFor(row) {
  if (!row.points) return 'rectangle';
  return regionBlocks(row) ? 'blocks' : 'polygon';
}

// Geometry is immutable. Snapshots share all unchanged rows and vertices;
// gestures save one history entry on release, never one per pointer move.
export function useAreaDraft(template, layout) {
  const { imageWidth, imageHeight, workArea: saved } = template;
  const whole = { x: 0, y: 0, width: imageWidth, height: imageHeight };
  const rows = saved?.regions ? JSON.parse(JSON.stringify(saved.regions)) : [blank(saved ?? whole)];
  const state = shallowRef({ rows, index: 0, mode: toolFor(rows[0]), drawing: [], ratio: 1 });
  const error = ref('');
  const row = computed(() => state.value.rows[state.value.index]);
  const blocks = computed(() => regionBlocks(row.value));
  const valid = computed(() => validAreaBox(template, row.value));
  const checked = computed(() => {
    try {
      return normalizeRegions(template, state.value.rows);
    } catch {
      return null;
    }
  });
  const ready = computed(() => !!checked.value && !state.value.drawing.length);
  const available = computed(() =>
    state.value.rows.reduce(
      (left, r, i) => (i === state.value.index ? left : left - (r.points?.length ?? 0)),
      MAX_AREA_POINTS
    )
  );
  const undoStack = shallowRef([]),
    redoStack = shallowRef([]);
  function restore(snapshot) {
    state.value = snapshot;
    error.value = '';
  }
  function commit(before) {
    if (before === state.value) return;
    undoStack.value = [...undoStack.value.slice(-49), before];
    redoStack.value = [];
  }
  function change(fields, record = true) {
    const before = state.value;
    restore({ ...before, ...fields });
    if (record) commit(before);
  }
  function rewind(redo = false) {
    const from = redo ? redoStack : undoStack,
      to = redo ? undoStack : redoStack;
    if (!from.value.length) return;
    to.value = [...to.value, state.value];
    restore(from.value.at(-1));
    from.value = from.value.slice(0, -1);
  }
  function replace(fields, record = true, extra = {}) {
    const { rows, index } = state.value;
    const next = rows.slice();
    next[index] = { ...row.value, ...fields };
    change({ ...extra, rows: next }, record);
  }
  // Capture the text on input so a render (e.g. a newly decoded image)
  // cannot restore an old value before blur. One focus session is one edit.
  let editing;
  function input(field, value) {
    replace({ [field]: value }, editing?.field !== field || editing.last !== state.value);
    editing = { field, last: state.value };
  }
  function finishInput() {
    editing = undefined;
  }
  function shape(rect, record = true, extra = {}) {
    const { x, y, width, height, points } = rect;
    if (
      !state.value.drawing.length &&
      points === row.value.points &&
      validBox(rect, row.value) &&
      Object.entries(extra).every(([k, value]) => state.value[k] === value)
    )
      return;
    replace({ x, y, width, height, points }, record, { drawing: [], ...extra });
  }
  function paint(parts, record = false) {
    const region = blocksRegion(parts);
    if (region.points.length > available.value) throw new Error(tooMany);
    shape(region, record);
  }
  function choose(index, rows = state.value.rows, record = false) {
    change({ index, rows, mode: toolFor(rows[index]), drawing: [] }, record);
  }
  function focus(index) {
    choose(
      index,
      state.value.rows.map((r, i) => (r.exclude ? r : { ...r, selected: i === index })),
      true
    );
  }
  function add() {
    const width = Math.max(1, Math.floor(imageWidth / 2)),
      height = Math.max(1, Math.floor(imageHeight / 2));
    const rect = blank({
      x: Math.floor((imageWidth - width) / 2),
      y: Math.floor((imageHeight - height) / 2),
      width,
      height,
    });
    choose(state.value.rows.length, [...state.value.rows, rect], true);
  }
  function remove() {
    const { rows, index } = state.value;
    if (rows.length > 1)
      choose(
        Math.max(0, index - 1),
        rows.filter((_, i) => i !== index),
        true
      );
  }
  function select(mode) {
    if (mode === state.value.mode) return;
    const current = row.value;
    if (mode === 'blocks' && !blocks.value) {
      // Fresh templates start with a full rectangle. The first brush stroke
      // should start on an empty grid, not silently add to the entire image.
      const empty =
        current.points ||
        !valid.value ||
        (!saved && state.value.rows.length === 1 && validBox(current, whole));
      shape(blocksRegion(empty ? [] : [current]), true, { mode });
    } else if (mode === 'rectangle') {
      shape({ ...(valid.value ? current : whole), points: undefined }, true, { mode });
    } else change({ mode, drawing: [] });
  }
  function closeShape(record = true) {
    const points = state.value.drawing;
    if (points.length > available.value) {
      error.value = tooMany;
      return;
    }
    if (points.length < 3 || !validAreaBox(template, polygonBox(points))) {
      error.value = 'Draw a closed shape with at least three points.';
      return;
    }
    shape({ ...polygonBox(points), points }, record);
  }
  function append(point, record = true) {
    let { drawing } = state.value;
    const last = drawing.at(-1);
    if (last && point[0] === last[0] && point[1] === last[1]) return;
    if (drawing.length >= available.value) {
      // Only thin a freehand stroke. Never discard a hand-picked vertex.
      if (state.value.mode !== 'lasso' || available.value < 3) {
        error.value = tooMany;
        return;
      }
      drawing = drawing.filter((_, i) => i % 2 === 0);
    }
    change({ drawing: [...drawing, point] }, record);
  }
  function capture(initial = false) {
    try {
      const box = areaFromMap(template, layout());
      if (initial && validBox(box, whole)) return;
      shape(box, true, { mode: 'map', ratio: box.width / box.height });
    } catch (e) {
      if (!initial) error.value = e.message;
    }
  }
  function aspect(ratio) {
    shape(frameBox(template, row.value, ratio), true, { ratio });
  }
  function forSave() {
    if (!ready.value) return;
    const r = row.value;
    if (state.value.rows.length === 1 && !r.points && !r.name.trim() && !r.assignee.trim()) {
      const { x, y, width, height } = r;
      return { x, y, width, height };
    }
    return checked.value;
  }
  if (!saved && !template.options?.unplaced) capture(true);
  return reactive({
    state,
    row,
    blocks,
    valid,
    checked,
    ready,
    error,
    canUndo: computed(() => undoStack.value.length > 0),
    canRedo: computed(() => redoStack.value.length > 0),
    commit,
    restore,
    change,
    replace,
    input,
    finishInput,
    shape,
    paint,
    choose,
    focus,
    add,
    remove,
    select,
    closeShape,
    append,
    capture,
    aspect,
    rewind,
    forSave,
  });
}
