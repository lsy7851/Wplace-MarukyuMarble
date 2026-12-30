// SPDX-License-Identifier: MPL-2.0
import { cellAt, WORLD, WRONG, MISSING, boardName, keys } from '@/workers/reviewPixels.js';

const wrap = (x) => (x + WORLD) % WORLD;
const maskFor = (kind) => (kind === 'missing' ? MISSING : WRONG);
export const GROUP_PAGE_SIZE = 80;

// Flood horizontal runs. A single bit per visited cell keeps checkerboards
// cheap. Only a bounded page of summaries survives the pass.
function scanner(grids, diagonal) {
  const visited = new Map();
  for (const g of grids.values()) visited.set(g, new Uint8Array(Math.ceil(g.flags.length / 8)));
  function visit(grid, start, take) {
    const value = grid.flags[start];
    let total = 0,
      minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    const origin = grid.x + (start % grid.width);
    const pending = [grid, start];
    function queue(x, y) {
      const g = grids.get(boardName(wrap(x), y));
      if (!g) return;
      const col = wrap(x) - g.x,
        row = y - g.y;
      if (row < 0 || col < 0 || col >= g.width || row >= g.height) return;
      const i = row * g.width + col;
      if (g.flags[i] === value && !(visited.get(g)[i >> 3] & (1 << (i & 7)))) pending.push(g, i);
    }
    while (pending.length) {
      const i = pending.pop(),
        g = pending.pop(),
        seen = visited.get(g);
      if (seen[i >> 3] & (1 << (i & 7))) continue;
      const w = g.width,
        flags = g.flags,
        top = i - (i % w),
        end = top + w;
      let first = i,
        last = i;
      while (first > top && flags[first - 1] === value) first--;
      while (last + 1 < end && flags[last + 1] === value) last++;
      let x = g.x + first - top;
      if (x - origin > WORLD / 2) x -= WORLD;
      if (x - origin < -WORLD / 2) x += WORLD;
      const y = g.y + top / w,
        length = last - first + 1;
      total += length;
      minX = Math.min(x, minX);
      maxX = Math.max(maxX, x + length - 1);
      minY = Math.min(y, minY);
      maxY = Math.max(maxY, y);
      take?.(x, y, length, g, first);
      for (let p = first; p <= last; p++) seen[p >> 3] |= 1 << (p & 7);
      if (first === top) queue(x - 1, y);
      if (last === end - 1) queue(x + length, y);
      for (let dy = -1; dy <= 1; dy += 2) {
        const prev = top + dy * w;
        if (prev < 0 || prev >= flags.length) {
          for (let c = x - Number(diagonal); c < x + length + Number(diagonal); c++)
            queue(c, y + dy);
          continue;
        }
        if (diagonal && first === top) queue(x - 1, y + dy);
        if (diagonal && last === end - 1) queue(x + length, y + dy);
        let adjoining = false;
        const limit = Math.min(end - 1, last + Number(diagonal)) + dy * w;
        for (let p = Math.max(top, first - Number(diagonal)) + dy * w; p <= limit; p++) {
          if (flags[p] === value) {
            if (!adjoining && !(seen[p >> 3] & (1 << (p & 7)))) pending.push(g, p);
            adjoining = true;
          } else adjoining = false;
        }
      }
    }
    return {
      x: origin,
      y: grid.y + Math.floor(start / grid.width),
      color: value & 63,
      count: total,
      left: minX,
      top: minY,
      width: maxX - minX + 1,
      height: maxY - minY + 1,
    };
  }
  return { visit, visited };
}

function compare(a, b) {
  return a.rank - b.rank || a.y - b.y || a.x - b.x;
}
export function findGroups(
  grids,
  {
    kind = 'wrong',
    color = 0,
    diagonal = false,
    sort = 'size',
    center = [0, 0],
    after,
    hidden = [],
  } = {}
) {
  const { visited, visit } = scanner(grids, diagonal);
  const type = maskFor(kind),
    ignore = new Set(hidden);
  const rows = [],
    numbers = new Uint32Array(keys.length);
  let total = 0,
    groups = 0,
    skipped = 0,
    candidates = 0;
  for (const [name, g] of [...grids].sort(([a], [b]) => a.localeCompare(b))) {
    const seen = visited.get(g);
    for (let i = 0; i < g.flags.length; i++) {
      const flag = g.flags[i],
        target = flag & 63;
      if (!target || (kind === 'both' ? flag < 64 || flag >= 192 : (flag & 192) !== type)) continue;
      numbers[target]++;
      if (color && target !== color) continue;
      if (ignore.has(target)) {
        skipped++;
        continue;
      }
      if (seen[i >> 3] & (1 << (i & 7))) continue;
      const row = visit(g, i);
      row.kind = flag & MISSING ? 'missing' : kind === 'regressed' ? 'regressed' : 'wrong';
      total += row.count;
      groups++;
      const dx = Math.abs(row.x - center[0]);
      row.rank =
        sort === 'nearest'
          ? Math.hypot(Math.min(dx, WORLD - dx), row.y - center[1])
          : sort === 'color'
            ? target
            : -row.count;
      if (after && compare(row, after) <= 0) continue;
      candidates++;
      if (rows.length === GROUP_PAGE_SIZE && compare(row, rows.at(-1)) >= 0) continue;
      let lo = 0,
        hi = rows.length;
      while (lo < hi) {
        const mid = (hi + lo) >>> 1;
        if (compare(row, rows[mid]) < 0) hi = mid;
        else lo = mid + 1;
      }
      rows.splice(lo, 0, row);
      if (rows.length > GROUP_PAGE_SIZE) rows.pop();
    }
  }
  return { total, groups, rows, more: candidates > GROUP_PAGE_SIZE, skipped, numbers };
}

// Expand only the chosen component. Horizontal runs retain holes and allow
// exact next-pixel navigation without one object or map marker per dot.
export function groupDetail(grids, row, { kind = 'wrong', diagonal = false } = {}) {
  if (!row) return null;
  const grid = grids.get(boardName(row.x, row.y));
  if (!grid) return null;
  const { x, y } = row;
  if (x < grid.x || x >= grid.x + grid.width || y < grid.y || y >= grid.y + grid.height)
    return null;
  const start = (y - grid.y) * grid.width + x - grid.x;
  if (kind === 'both') kind = row.kind;
  if (grid.flags[start] !== (maskFor(kind) | row.color)) return null;
  let runs = new Int32Array(768),
    length = 0;
  const group = scanner(grids, diagonal).visit(grid, start, (x, y, w) => {
    if (length >= runs.length) {
      const next = new Int32Array(runs.length * 2);
      next.set(runs);
      runs = next;
    }
    runs[length++] = x;
    runs[length++] = y;
    runs[length++] = w;
  });
  const point = closestTarget(
    runs.subarray(0, length),
    group.left + (group.width - 1) / 2,
    group.top + (group.height - 1) / 2
  );
  return { ...group, kind, point, runs: runs.slice(0, length) };
}

// Never land in a hole or on an already correct neighbour of a thin outline.
export function closestTarget(runs, cx, cy) {
  let best = Infinity,
    point;
  for (let i = 0; i < runs.length; i += 3) {
    const x = Math.max(runs[i], Math.min(Math.round(cx), runs[i] + runs[i + 2] - 1)),
      y = runs[i + 1];
    const d = (x - cx) ** 2 + (y - cy) ** 2;
    if (d < best) {
      point = [wrap(x), y];
      best = d;
    }
  }
  return point;
}

// Slice the current type and target across all observed boards in the
// screen. Neighbouring disconnected islands can be painted without panning.
export function screenTargets(grids, block, kind, color) {
  const { left, top, width, height } = block;
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width * height > 1000000
  )
    throw new Error('Invalid screen size.');
  const value = maskFor(kind) | color;
  const points = [];
  let count = 0;
  for (let y = top; y < top + height; y++) {
    let start;
    for (let x = left; x <= left + width; x++) {
      if (x < left + width && cellAt(grids, wrap(x), y) === value) {
        start ??= x;
        count++;
      } else if (start !== undefined) {
        points.push(start, y, x - start);
        start = undefined;
      }
    }
  }
  if (!count) return null;
  const runs = Int32Array.from(points);
  const point = closestTarget(runs, left + (width - 1) / 2, top + (height - 1) / 2);
  return { ...block, runs, point, count, x: point[0], y: point[1], kind, color };
}

export function pixelAt(group, offset) {
  if (!group?.count) return;
  offset = ((offset % group.count) + group.count) % group.count;
  const a = group.runs;
  for (let i = 0; i < a.length; i += 3) {
    if (offset < a[i + 2]) return [wrap(a[i] + offset), a[i + 1]];
    offset -= a[i + 2];
  }
}
