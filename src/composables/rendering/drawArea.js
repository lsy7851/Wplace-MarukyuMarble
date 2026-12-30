// SPDX-License-Identifier: MPL-2.0
import { clamp, onScreen, resizeHandles } from '@/utils/areaViewport.js';
import { validAreaBox } from '@/utils/areaGeometry.js';
import { regionBlocks, stampAt } from '@/utils/areaBlocks.js';

// Double strokes stay legible on black, white and patterned artwork.
const ink = '#091426',
  paper = '#ffffff',
  blue = '#185cc6',
  accent = '#80d4ff',
  red = '#ffaaa6';

function pathOf(row, t, blocks) {
  const path = new Path2D();
  if (blocks || !row.points) {
    for (const part of blocks ?? [row]) {
      const b = onScreen(t, part);
      path.rect(b.x, b.y, b.width, b.height);
    }
  } else {
    for (const [x, y] of row.points) path.lineTo(t.x + x * t.k, t.y + y * t.k);
    path.closePath();
  }
  return path;
}

function contrast(ctx, path, color = paper, width = 2) {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = ink;
  ctx.lineWidth = width + 2;
  ctx.stroke(path);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke(path);
}

function grid(ctx, template, view, t, { width, height }) {
  if (Math.min(width, height) * t.k < 5) return;
  const right = t.x + template.imageWidth * t.k,
    bottom = t.y + template.imageHeight * t.k;
  const path = new Path2D();
  const dx = t.k * width,
    dy = t.k * height;
  for (
    let x = t.x + Math.max(0, Math.ceil(-t.x / dx)) * dx;
    x < Math.min(right, view.width);
    x += dx
  ) {
    path.moveTo(x, t.y);
    path.lineTo(x, bottom);
  }
  for (
    let y = t.y + Math.max(0, Math.ceil(-t.y / dy)) * dy;
    y < Math.min(bottom, view.height);
    y += dy
  ) {
    path.moveTo(t.x, y);
    path.lineTo(right, y);
  }
  ctx.save();
  ctx.globalAlpha = 0.38;
  contrast(ctx, path, paper, 0.6);
  ctx.restore();
}

function handles(ctx, box, touch, frame) {
  if (frame) {
    const corners = new Path2D();
    const length = Math.min(18, box.width / 3, box.height / 3);
    for (const [side, x, y] of resizeHandles(box, touch).slice(0, 4)) {
      corners.moveTo(x + (side.includes('w') ? length : -length), y);
      corners.lineTo(x, y);
      corners.lineTo(x, y + (side.includes('n') ? length : -length));
    }
    contrast(ctx, corners, paper, 3);
    return;
  }
  const size = touch ? 12 : 9;
  for (const [, x, y] of resizeHandles(box, touch)) {
    const marker = new Path2D();
    marker.roundRect(x - size / 2, y - size / 2, size, size, 2);
    ctx.fillStyle = paper;
    ctx.fill(marker);
    ctx.strokeStyle = blue;
    ctx.lineWidth = 1.5;
    ctx.stroke(marker);
  }
}

function loupe(ctx, view, template, draft, focus, draw) {
  const step = Math.max(
    6,
    Math.min(view.width < 380 ? 10 : 13, Math.floor((view.height - 18) / 8))
  );
  const side = step * 8,
    left = focus.p.x > view.width / 2 ? 8 : view.width - side - 8;
  const top = 8;
  const lens = new Path2D();
  lens.roundRect(left, top, side, side, 8);
  const cx = left + side / 2,
    cy = top + side / 2;
  const t = { k: step, x: cx - focus.x * step, y: cy - focus.y * step };
  ctx.save();
  ctx.clip(lens);
  ctx.fillStyle = ink;
  ctx.fill(lens);
  draw(ctx, t);
  grid(ctx, template, view, t, { width: 1, height: 1 });
  if (draft.valid && draft.state.mode === 'rectangle') contrast(ctx, pathOf(draft.row, t), accent);
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, 2 * Math.PI);
  ctx.fillStyle = paper;
  ctx.fill();
  ctx.strokeStyle = blue;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
  contrast(ctx, lens);
}

// Intersect the complements, rather than XORing all areas together. This
// preserves the overlap of two included polygons in the review preview.
function maskPreview(ctx, view, rows, t) {
  ctx.save();
  for (const r of rows) {
    if (!r.selected || r.exclude) continue;
    const outside = pathOf(r, t);
    outside.rect(0, 0, view.width, view.height);
    ctx.clip(outside, 'evenodd');
  }
  ctx.clearRect(0, 0, view.width, view.height);
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = ink;
  for (const r of rows) if (r.selected && r.exclude) ctx.fill(pathOf(r, t), 'evenodd');
  ctx.restore();
}

export function drawArea(ctx, template, draft, view, t, draw, options) {
  const { touch, unit, hover, focus, preview, erase } = options;
  const { mode, drawing, rows, index } = draft.state;
  const { row, blocks } = draft;
  ctx.clearRect(0, 0, view.width, view.height);
  draw(ctx, t);
  if (preview && draft.ready) return maskPreview(ctx, view, rows, t);
  const active = draft.valid && !drawing.length;
  if (active) {
    const shade = pathOf(row, t, blocks);
    shade.rect(0, 0, view.width, view.height);
    ctx.fillStyle = 'rgba(9,20,38,.48)';
    ctx.fill(shade, 'evenodd');
  }
  if (mode === 'blocks') grid(ctx, template, view, t, unit);
  else if (t.k >= 10 && mode !== 'map') grid(ctx, template, view, t, { width: 1, height: 1 });
  rows.forEach((r, i) => {
    if (i === index || !validAreaBox(template, r)) return;
    ctx.save();
    ctx.globalAlpha = r.selected ? 0.86 : 0.45;
    ctx.setLineDash(r.exclude ? [4, 3] : [8, 4]);
    contrast(ctx, pathOf(r, t, regionBlocks(r)), r.exclude ? red : accent, 1.5);
    ctx.restore();
  });
  if (active) {
    const path = pathOf(row, t, blocks);
    contrast(ctx, path, row.exclude ? red : paper, mode === 'map' ? 1 : 1.65);
    if (mode === 'rectangle' || mode === 'map')
      handles(ctx, onScreen(t, row), touch, mode === 'map');
  }
  if (drawing.length) {
    const path = new Path2D();
    for (const [x, y] of drawing) path.lineTo(t.x + x * t.k, t.y + y * t.k);
    contrast(ctx, path, accent);
    if (mode === 'polygon') {
      for (const [x, y] of drawing) {
        ctx.fillStyle = paper;
        ctx.strokeStyle = blue;
        ctx.beginPath();
        ctx.arc(t.x + x * t.k, t.y + y * t.k, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }
  if (mode === 'blocks' && hover) {
    const cell = stampAt(template, unit, hover);
    if (cell) {
      const path = pathOf(cell, t);
      ctx.fillStyle = erase ? red : accent;
      ctx.save();
      ctx.globalAlpha = 0.42;
      ctx.fill(path);
      ctx.restore();
      contrast(ctx, path, erase ? red : accent);
    }
  }
  if (focus) loupe(ctx, view, template, draft, focus, draw);
  if (active && mode === 'map') {
    const b = onScreen(t, row);
    const text = row.width + ' × ' + row.height + ' px';
    ctx.font = '600 12px system-ui';
    const span = ctx.measureText(text).width + 16;
    const center = clamp(view.width / 2, span / 2, view.width - span / 2);
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.roundRect(center - span / 2, b.y + 7, span, 22, 6);
    ctx.fill();
    ctx.fillStyle = paper;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, center, b.y + 18);
  }
}
