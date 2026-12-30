<script setup>
// SPDX-License-Identifier: MPL-2.0
import { onScopeDispose, ref, watch } from 'vue';
import { useEventListener } from '@vueuse/core';
import { useToolStore } from '@/stores/toolStore.js';
import { useReviewStore } from '@/stores/reviewStore.js';
import { usePaletteLayout } from '@/composables/ui/usePaletteLayout.js';
import { tileToLatLng } from '@/utils/coordinates.js';
import { keys } from '@/workers/reviewPixels.js';

const tools = useToolStore();
const { bounds: palette } = usePaletteLayout();
const review = useReviewStore(),
  canvas = ref(null);
let map, frame;
const events = ['move', 'resize', 'load', 'moveend'];
function detach() {
  if (frame) cancelAnimationFrame(frame);
  frame = null;
  for (const event of events) map?.off?.(event, queue);
  map = undefined;
}
function connect() {
  if (!canvas.value || window.mmmap !== map) detach();
  if (!canvas.value) return;
  if (!map) {
    map = window.mmmap;
    for (const event of events) map?.on?.(event, queue);
  }
  queue();
}
function queue() {
  if (!frame) frame = requestAnimationFrame(paint);
}
function paint() {
  frame = null;
  const surface = canvas.value,
    group = review.screen ?? review.detail;
  if (!surface || !map?.getCanvas || !map?.project || !group) return;
  const rect = map.getCanvas().getBoundingClientRect();
  if (surface.width !== Math.round(rect.width)) surface.width = Math.round(rect.width);
  if (surface.height !== Math.round(rect.height)) surface.height = Math.round(rect.height);
  surface.style.left = rect.left + 'px';
  surface.style.top = rect.top + 'px';
  const ctx = surface.getContext('2d');
  ctx.clearRect(0, 0, surface.width, surface.height);
  drawGroup(ctx, rect, group);
  // The canvas sits above Wplace. Keep the controls clear even while the
  // palette animates, the user drags the map or no guided view is active.
  const dock = palette.value;
  if (dock) {
    const x = Math.floor(dock.left - rect.left),
      y = Math.floor(dock.top - rect.top);
    ctx.clearRect(
      x,
      y,
      Math.ceil(dock.right - rect.left) - x,
      Math.ceil(dock.bottom - rect.top) - y
    );
  }
}
function drawGroup(ctx, rect, group) {
  const project = (x, y) => map.project(tileToLatLng(0, 0, x, y));
  const p = project(group.x, group.y),
    edge = project(group.x + 1, group.y);
  const cell = Math.hypot(edge.x - p.x, edge.y - p.y);
  if (!Number.isFinite(cell)) return;
  // At low zoom mark only one target per screen bucket. Never expand the
  // group into individual DOM markers or alter the totals with a zoom cutoff.
  if (cell < 2 || (group.runs.length > 150000 && cell < 6)) {
    const occupied = new Set();
    for (const row of [group, ...review.result.rows]) {
      const a = project(row.x + 0.5, row.y + 0.5);
      const key = Math.floor(a.x / 42) + ',' + Math.floor(a.y / 32);
      if (occupied.has(key) || a.x < 0 || a.y < 0 || a.x > rect.width || a.y > rect.height)
        continue;
      occupied.add(key);
      ctx.beginPath();
      const radius = row === group ? 9 : 5;
      ctx.rect(a.x - radius, a.y - radius, radius * 2, radius * 2);
      ctx.fillStyle = 'rgb(' + keys[row.color] + ')';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#11213d';
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      const label =
        (tools.current.contrast ? '#' + row.color + ' ' : '') +
        (row.kind === 'missing' ? '□ ' : '× ') +
        row.count;
      ctx.lineWidth = 3;
      ctx.font = 'bold 12px system-ui';
      ctx.strokeStyle = '#11213d';
      ctx.strokeText(label, a.x + 10, a.y + 4);
      ctx.fillStyle = '#fff';
      ctx.fillText(label, a.x + 10, a.y + 4);
    }
    return;
  }
  // MapLibre projects each run's four corners, including pitched or rotated
  // maps. A shared path keeps interiors and holes free of double outlines.
  const path = new Path2D(),
    runs = group.runs;
  const flat = !map.getPitch?.() && !map.getBearing?.();
  const south = flat ? project(group.x, group.y + 1) : null;
  const dx = edge.x - p.x,
    dy = south?.y - p.y;
  for (let i = 0; i < runs.length; i += 3) {
    const x = runs[i],
      y = runs[i + 1],
      w = runs[i + 2];
    if (flat) {
      const left = p.x + (x - group.x) * dx,
        top = p.y + (y - group.y) * dy;
      if (left > rect.width + 5 || top > rect.height + 5 || left + w * dx < -5 || top + dy < -5)
        continue;
      path.rect(left, top, w * dx, dy);
    } else {
      const a = project(x, y),
        b = project(x + w, y),
        c = project(x + w, y + 1),
        d = project(x, y + 1);
      path.moveTo(a.x, a.y);
      path.lineTo(b.x, b.y);
      path.lineTo(c.x, c.y);
      path.lineTo(d.x, d.y);
      path.closePath();
    }
  }
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#122039';
  // The interior is punched out below, leaving only half of each stroke.
  // Keep the outside rim distinct without closing narrow gaps at low zoom.
  const rim = Math.min(6, Math.max(1.5, cell / 4));
  ctx.lineWidth = rim * 2;
  ctx.stroke(path);
  if (group.kind === 'missing') ctx.setLineDash([9, 4]);
  ctx.strokeStyle = tools.current.contrast
    ? 'white'
    : group.kind === 'missing'
      ? '#8ddaff'
      : '#ffcf63';
  ctx.lineWidth = rim * 1.2;
  ctx.stroke(path);
  if (review.dim) {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = 'rgba(9,20,34,.48)';
    ctx.fillRect(0, 0, rect.width, rect.height);
  }
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000';
  ctx.fill(path);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = 'rgba(' + keys[group.color] + ',0.13)';
  ctx.fill(path);
  ctx.restore();
  if (tools.current.contrast && cell >= 16 && flat) {
    ctx.font = 'bold 11px system-ui';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#000';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < runs.length; i += 3) {
      const y = p.y + (runs[i + 1] - group.y + 0.5) * dy;
      if (y < 0 || y > rect.height) continue;
      const x = p.x + (runs[i] - group.x + 0.5) * dx;
      for (
        let j = Math.max(0, Math.floor(-x / dx));
        j < runs[i + 2] && x + j * dx < rect.width;
        j++
      ) {
        const label = (group.kind === 'missing' ? '□' : '×') + group.color;
        ctx.strokeText(label, x + j * dx, y);
        ctx.fillText(label, x + j * dx, y);
      }
    }
  }
}
watch(
  [
    canvas,
    palette,
    () => review.screen,
    () => review.detail,
    () => review.dim,
    () => tools.current.contrast,
  ],
  connect,
  {
    flush: 'post',
  }
);
useEventListener(window, 'message', (e) => {
  if (
    e.source === window &&
    e.data?.source === 'marukyu-marble-main' &&
    e.data.type === 'MAP_READY'
  )
    connect();
});
onScopeDispose(detach);
</script>
<template>
  <canvas
    v-if="review.enabled && review.detail"
    id="mm-review-outline"
    ref="canvas"
    aria-hidden="true"
    class="pointer-events-none fixed z-mm-review max-w-none"
  />
</template>
