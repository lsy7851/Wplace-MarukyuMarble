// SPDX-License-Identifier: MPL-2.0
import { boundsOf, validBox } from '@/utils/areaGeometry.js';

// Work in original image pixels, not a bitmap of the whole template. Adjacent
// spans that persist across rows are a single rectangle, regardless of grid size.
function merge(rects) {
  const events = new Map();
  for (const r of rects) {
    for (const y of [r.y, r.y + r.height]) {
      if (!events.has(y)) events.set(y, []);
      events.get(y).push(r);
    }
  }
  const edges = [...events.keys()].sort((a, b) => a - b);
  const result = [],
    active = new Map();
  const band = new Set();
  for (let i = 1; i < edges.length; i++) {
    const y = edges[i - 1],
      bottom = edges[i];
    for (const r of events.get(y)) {
      if (r.y === y) band.add(r);
      else band.delete(r);
    }
    const spans = [];
    for (const r of [...band].sort((a, b) => a.x - b.x)) {
      const last = spans.at(-1);
      if (!last || r.x > last.right) spans.push({ x: r.x, right: r.x + r.width });
      else last.right = Math.max(last.right, r.x + r.width);
    }
    for (const { x, right } of spans) {
      const prev = active.get(x);
      if (prev && prev.y + prev.height === y && prev.width === right - x)
        prev.height = bottom - prev.y;
      else {
        const rect = { x, y, width: right - x, height: bottom - y };
        result.push(rect);
        active.set(x, rect);
      }
    }
  }
  return result;
}

function cut(r, stamp) {
  const left = Math.max(r.x, stamp.x),
    top = Math.max(r.y, stamp.y);
  const right = Math.min(r.x + r.width, stamp.x + stamp.width),
    bottom = Math.min(r.y + r.height, stamp.y + stamp.height);
  if (left >= right || top >= bottom) return [r];
  return [
    { ...r, height: top - r.y },
    { ...r, y: bottom, height: r.y + r.height - bottom },
    { x: r.x, y: top, width: left - r.x, height: bottom - top },
    { x: right, y: top, width: r.x + r.width - right, height: bottom - top },
  ].filter((p) => p.width && p.height);
}

export function stampAt(template, { width, height }, { x, y }) {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    !Number.isFinite(x) ||
    !Number.isFinite(y)
  )
    return;
  // A short final block ends at the image, even when the rest of its
  // nominal grid cell extends into the gutter.
  if (x < 0 || y < 0 || x >= template.imageWidth || y >= template.imageHeight) return;
  x = Math.floor(x / width) * width;
  y = Math.floor(y / height) * height;
  return {
    x,
    y,
    width: Math.min(width, template.imageWidth - x),
    height: Math.min(height, template.imageHeight - y),
  };
}

// Walk grid crossings, including a short last row/column. A fast drag must
// not skip cells between pointer events. A diagonal corner crosses both axes.
export function paintBlocks(template, rects, size, a, b, erase) {
  const first = stampAt(template, size, a),
    last = stampAt(template, size, b);
  if (!first || !last) return rects;
  let { x, y } = first;
  const { width, height } = size;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const stamps = [];
  while (true) {
    const cell = stampAt(template, size, { x, y });
    const prev = stamps.at(-1);
    if (prev && prev.y === cell.y && prev.height === cell.height) {
      prev.x = Math.min(prev.x, cell.x);
      prev.width += cell.width;
    } else if (prev && prev.x === cell.x && prev.width === cell.width) {
      prev.y = Math.min(prev.y, cell.y);
      prev.height += cell.height;
    } else stamps.push(cell);
    if (stamps.length > 4096)
      throw new Error('Too many edges. Choose a larger block or simplify the shape.');
    if (x === last.x && y === last.y) break;
    const tx = x === last.x ? Infinity : (x + (dx > 0 ? width : 0) - a.x) / dx;
    const ty = y === last.y ? Infinity : (y + (dy > 0 ? height : 0) - a.y) / dy;
    if (tx <= ty) x += Math.sign(dx) * width;
    if (ty <= tx) y += Math.sign(dy) * height;
  }
  if (!erase) return merge([...rects, ...stamps]);
  for (const stamp of merge(stamps)) rects = rects.flatMap((r) => cut(r, stamp));
  return merge(rects);
}

// Store a disconnected brush shape as ONE existing even-odd polygon. Each
// rectangle runs back along the same horizontal edge to a common vertical
// line. Traversals of that line cancel in pairs, so no connector pixels leak
// into old readers, reports, exports, or exclusions. Only integer edges.
export function blocksRegion(rects) {
  if (!rects.length) return { x: 0, y: 0, width: 0, height: 0, points: [] };
  const bounds = boundsOf(rects);
  const points = rects.flatMap(({ x, y, width, height }) => [
    [bounds.x, y],
    [x + width, y],
    [x + width, y + height],
    [x, y + height],
    [x, y],
    [bounds.x, y],
  ]);
  return { ...bounds, points };
}

// Only recognise our canonical encoding. Imported hand-drawn polygons, even
// self-intersecting ones, must never be reinterpreted as a union of boxes.
export function regionBlocks(region) {
  const p = region.points;
  if (!p || p.length % 6) return null;
  const rects = [];
  for (let i = 0; i < p.length; i += 6) {
    const [x, y] = p[i + 4],
      [right, bottom] = p[i + 2];
    if (
      right <= x ||
      bottom <= y ||
      p[i][0] !== region.x ||
      p[i][1] !== y ||
      p[i + 1][0] !== right ||
      p[i + 1][1] !== y ||
      p[i + 3][0] !== x ||
      p[i + 3][1] !== bottom ||
      p[i + 5][0] !== region.x ||
      p[i + 5][1] !== y
    )
      return null;
    rects.push({ x, y, width: right - x, height: bottom - y });
  }
  const merged = merge(rects);
  return merged.length === rects.length && merged.every((r, i) => validBox(r, rects[i]))
    ? merged
    : null;
}
