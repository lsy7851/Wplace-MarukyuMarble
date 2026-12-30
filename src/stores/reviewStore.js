// SPDX-License-Identifier: MPL-2.0
import { defineStore } from 'pinia';
import { computed, onScopeDispose, ref, shallowReactive, shallowRef, watch } from 'vue';
import { useToolStore } from '@/stores/toolStore.js';
import { useBoardFeed } from '@/stores/boardFeed.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useColorFilterStore } from '@/stores/colorFilterStore.js';
import { useIndexedDB } from '@/composables/storage/useIndexedDB.js';
import { readChunk } from '@/composables/rendering/templateSource.js';
import { createReviewRunner } from '@/composables/rendering/reviewRunner.js';
import { keys, overlap } from '@/workers/reviewPixels.js';
import { Template } from '@/models/Template.js';
import { renderChunk } from '@/utils/workArea.js';
import { areaFields } from '@/utils/areaGeometry.js';
import { latLngToTile } from '@/utils/coordinates.js';
import { countPixels, summarizeProgress } from '@/utils/templateProgress.js';

function indexSources(views) {
  const index = new Map();
  for (const view of views) {
    const source = view.original ?? view;
    for (const rect of Template.regions(source.coords, source.imageWidth, source.imageHeight)) {
      const part = renderChunk(view, rect.key);
      if (!part) continue;
      const { tileX, tileY, pixelX: x, pixelY: y } = part.coords;
      const name = tileX + ',' + tileY;
      if (!index.has(name)) index.set(name, []);
      index.get(name).push({
        id: view.id,
        ...part,
        x,
        y,
        width: part.crop?.[2] ?? rect.width,
        height: part.crop?.[3] ?? rect.height,
      });
    }
  }
  return index;
}

function viewCenter() {
  const point = window.mmmap?.getCenter?.();
  if (!point) return [0, 0];
  const { tileX, tileY, pixelX, pixelY } = latLngToTile(point.lat, point.lng);
  return [tileX * 1000 + pixelX, tileY * 1000 + pixelY];
}

export const useReviewStore = defineStore('review', () => {
  const tools = useToolStore();
  const store = useTemplateStore(),
    feed = useBoardFeed(),
    filter = useColorFilterStore(),
    db = useIndexedDB();
  const runner = createReviewRunner();
  const enabled = computed(() => tools.reviewing && store.enabledTemplates.length > 0);
  const kind = ref('wrong'),
    color = ref(0),
    diagonal = ref(false),
    sort = ref('size');
  const hidden = ref(true),
    dim = ref(false);
  const options = computed(() => ({
    kind: kind.value,
    color: color.value,
    diagonal: diagonal.value,
    sort: sort.value,
    hidden: [
      ...(hidden.value ? filter.excludedColors.map((k) => keys.indexOf(k)) : []),
      ...(tools.current.hideLocked ? [...tools.locked].map((k) => keys.indexOf(k)) : []),
    ],
  }));
  const scope = computed(() =>
    JSON.stringify([
      store.referenceId,
      store.enabledTemplates.map((view) => {
        const t = view.original ?? view;
        return [
          t.id,
          t.coords,
          t.imageWidth,
          t.imageHeight,
          view.original ? areaFields(t.workArea) : null,
        ];
      }),
    ])
  );
  const summaries = shallowReactive(new Map());
  const deductions = computed(() => {
    const counts = {};
    for (const item of summaries.values())
      for (const [key, n] of Object.entries(item.deductions)) counts[key] = (counts[key] || 0) + n;
    return counts;
  });
  const conflicts = computed(() =>
    Array.from(summaries.values()).reduce((n, s) => n + s.conflicts, 0)
  );
  const unsupported = computed(() =>
    Array.from(summaries.values()).reduce((n, s) => n + s.unsupported, 0)
  );
  const totals = computed(() => {
    const stats = countPixels(
      store.enabledTemplates,
      Array.from(summaries.values(), (s) => s.stats).filter(Boolean),
      false,
      deductions.value
    );
    return summarizeProgress(stats, []);
  });
  const screen = shallowRef(null);
  const result = shallowRef(null),
    detail = shallowRef(null),
    error = ref(''),
    busy = ref(false),
    selected = ref(0);
  const snapshots = shallowRef([]),
    baseline = ref(''),
    page = ref(0);
  let index = new Map(),
    generation = 0,
    selection = 0,
    listing = 0,
    queued = false,
    working = false,
    disposed = false;
  const dirty = new Set(),
    last = new Map(),
    cursors = [];
  let center = [0, 0];
  let resume;
  const overlapping = shallowReactive(new Set());
  function fail(e) {
    error.value = e.message || String(e);
  }
  async function choose(i, from) {
    if (from) {
      if (from.source !== result.value || !enabled.value || busy.value) return;
      cursors.length = 0;
      cursors.push(...from.trail);
      page.value = cursors.length;
      result.value = from.data;
    }
    const stamp = ++selection;
    selected.value = i;
    const row = result.value?.rows[i];
    if (!row || !enabled.value) {
      detail.value = null;
      return;
    }
    try {
      const item = await runner.request({ type: 'detail', row, options: options.value });
      if (stamp === selection) return (detail.value = item);
    } catch (e) {
      if (stamp === selection) fail(e);
    }
  }
  function readPage(after) {
    return runner.request({ type: 'list', options: { ...options.value, center, after } });
  }
  // Browsing the dialog must not move the guide. Commit its cursor only
  // when a row is chosen, and discard pages from an outdated measurement.
  function currentPage() {
    return { source: result.value, data: result.value, trail: cursors.slice() };
  }
  async function browse(from, delta) {
    if (from.source !== result.value || !enabled.value || busy.value) return;
    const trail = from.trail.slice();
    if (delta < 0 && trail.length) trail.pop();
    else if (delta > 0 && from.data.more) trail.push(from.data.rows.at(-1));
    else return;
    const data = await readPage(trail.at(-1));
    if (from.source === result.value && data.rows.length)
      return { source: from.source, data, trail };
  }
  async function list(reset = false, initial = 0) {
    if (!enabled.value || disposed) return;
    if (reset) {
      center = viewCenter();
      cursors.length = 0;
      page.value = 0;
    }
    const stamp = ++listing;
    const keep = reset ? null : (detail.value ?? resume?.row);
    try {
      const res = await readPage(cursors.at(-1));
      if (stamp !== listing) return;
      const pageChanged = resume && resume.groups !== res.groups;
      resume = undefined;
      if (page.value && (!res.rows.length || pageChanged)) return list(true);
      result.value = res;
      const i = keep
        ? res.rows.findIndex(
            (row) =>
              row.x === keep.x &&
              row.y === keep.y &&
              row.color === keep.color &&
              row.kind === keep.kind
          )
        : -1;
      return choose(i < 0 ? (initial < 0 ? res.rows.length - 1 : initial) : i);
    } catch (e) {
      if (stamp === listing) fail(e);
    }
  }
  async function step(delta) {
    const current = result.value;
    if (!current?.rows.length) return;
    const i = selected.value + delta;
    if (i >= 0 && i < current.rows.length) return choose(i);
    if (i < 0 && !page.value) return choose(current.rows.length - 1);
    if (i < 0) cursors.pop();
    else if (current.more) cursors.push(current.rows.at(-1));
    else return list(true);
    page.value = cursors.length;
    return list(false, i < 0 ? -1 : 0);
  }
  function invalidate() {
    selection++;
    listing++;
    result.value = null;
    detail.value = null;
    selected.value = 0;
    cursors.length = 0;
    page.value = 0;
  }
  function schedule() {
    if (working || queued || disposed) return;
    queued = true;
    busy.value = true;
    queueMicrotask(drain);
  }
  async function drain() {
    queued = false;
    if (disposed) return;
    working = true;
    const stamp = generation;
    try {
      // Decode one board at a time. Replacing the same board during a read
      // coalesces the old work and invalidates the pending response.
      while (dirty.size && stamp === generation) {
        const name = dirty.values().next().value;
        dirty.delete(name);
        const board = feed.recent.get(name);
        const valid = () => stamp === generation && board === feed.recent.get(name);
        try {
          if (!board && summaries.has(name)) {
            if (enabled.value) await runner.request({ type: 'drop', name });
            if (valid()) {
              if (overlapping.has(name))
                summaries.set(name, { ...summaries.get(name), stats: null, unsupported: 0 });
              else summaries.delete(name);
            }
            continue;
          }
          if (!index.has(name) || (!overlapping.has(name) && (!enabled.value || !board))) continue;
          const parts = [];
          for (const part of index.get(name)) {
            const blob = await readChunk(db, { visible: false }, part);
            if (!valid()) break;
            if (blob)
              parts.push({
                id: part.id,
                x: part.x,
                y: part.y,
                width: part.width,
                height: part.height,
                blob,
              });
          }
          if (!valid() || !parts.length) continue;
          const stats = await runner.request({
            type: 'measure',
            name,
            parts,
            blob: board?.blob,
            priority: store.referenceId,
            review: enabled.value,
          });
          if (valid()) summaries.set(name, stats);
        } catch (e) {
          if (valid()) fail(e);
        }
      }
      if (stamp === generation) {
        if (enabled.value) await list();
        else runner.stop();
      }
    } finally {
      working = false;
      if (dirty.size || stamp !== generation) schedule();
      else busy.value = false;
    }
  }
  function observe() {
    if (!enabled.value && !overlapping.size) return;
    for (const [name, board] of feed.recent) {
      if (
        !index.has(name) ||
        (!enabled.value && !overlapping.has(name)) ||
        last.get(name) === board
      )
        continue;
      last.set(name, board);
      dirty.add(name);
    }
    for (const name of last.keys()) {
      if (!feed.recent.has(name)) {
        last.delete(name);
        dirty.add(name);
      }
    }
    if (dirty.size) schedule();
  }
  function reset(sameScope) {
    // Keep only list coordinates across tabs. Release the pixel runs and worker.
    if (!sameScope || kind.value === 'regressed') resume = undefined;
    else if (!enabled.value && result.value) {
      const row = result.value.rows[selected.value];
      resume = row && { row, cursors: [...cursors], center, groups: result.value.groups };
    }
    generation++;
    invalidate();
    runner.stop();
    last.clear();
    dirty.clear();
    overlapping.clear();
    summaries.clear();
    error.value = '';
    baseline.value = '';
    if (kind.value === 'regressed') kind.value = 'wrong';
    snapshots.value = [];
    index =
      enabled.value || store.enabledTemplates.length > 1
        ? indexSources(store.enabledTemplates)
        : new Map();
    for (const [name, parts] of index)
      if (overlap(parts)) {
        overlapping.add(name);
        dirty.add(name);
      }
    if (enabled.value) {
      const stamp = generation;
      center = resume?.center ?? viewCenter();
      if (resume) {
        cursors.push(...resume.cursors);
        page.value = cursors.length;
      }
      db.reviewHistory()
        .then((items) => {
          if (stamp === generation) snapshots.value = items;
        })
        .catch(fail);
    }
    observe();
    if (enabled.value) schedule();
  }
  async function compare(id) {
    const stamp = generation;
    const item = snapshots.value.find((s) => s.id === id);
    if (item && item.scope !== scope.value) return;
    try {
      const entries = item ? await db.reviewSample(id) : [];
      if (stamp !== generation) return;
      await runner.request({ type: 'baseline', entries: entries ?? [] });
      if (stamp !== generation) return;
      baseline.value = entries?.length ? id : '';
      if (!baseline.value && kind.value === 'regressed') kind.value = 'wrong';
      await list(true);
    } catch (e) {
      if (stamp === generation) fail(e);
    }
  }
  async function capture() {
    const stamp = generation;
    try {
      const entries = await runner.request({ type: 'capture' });
      if (stamp !== generation) return;
      const id = crypto.randomUUID();
      const items = await db.saveReviewSample(id, scope.value, entries);
      if (stamp !== generation) return;
      snapshots.value = items;
      await compare(id);
    } catch (e) {
      if (stamp === generation) fail(e);
    }
  }
  async function remove(id) {
    try {
      snapshots.value = await db.saveReviewSample(id);
      if (id === baseline.value) await compare('');
    } catch (e) {
      fail(e);
    }
  }
  watch([() => tools.current.follow, () => tools.selected, enabled], ([follow, index, on]) => {
    if (on && follow) color.value = index || 0;
  });
  // Switching tabs also changes the tool profile. Apply both together so
  // options cannot start a second list request before the first measurement.
  watch(
    [enabled, scope, options],
    ([on, current], [wasOn, previous]) => {
      if (on !== wasOn || current !== previous) return reset(current === previous);
      if (on) {
        invalidate();
        list(true);
      }
    },
    { immediate: true }
  );
  watch(feed.recent, observe, { deep: false });
  onScopeDispose(() => {
    disposed = true;
    generation++;
    invalidate();
    dirty.clear();
    runner.stop();
  });
  return {
    enabled,
    kind,
    sort,
    diagonal,
    color,
    hidden,
    dim,
    busy,
    error,
    conflicts,
    deductions,
    overlapping,
    summaries,
    totals,
    unsupported,
    detail,
    result,
    selected,
    page,
    step,
    choose,
    currentPage,
    browse,
    list,
    snapshots,
    scope,
    baseline,
    compare,
    capture,
    remove,
    screen,
    screenAt: (block, kind, color) => runner.request({ type: 'screen', block, kind, color }),
    checkDraft: (tiles) =>
      runner.request({
        type: 'draft',
        tiles,
        known: tiles.map((row) => row.name).filter((name) => index.has(name)),
      }),
    inspect: (x, y) => runner.request({ type: 'inspect', x, y }),
  };
});
