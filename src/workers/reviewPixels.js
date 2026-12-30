// SPDX-License-Identifier: MPL-2.0
import { paintColors } from '@/utils/colorPalette.js';

export const WORLD = 2048000;
export const WRONG = 64,
  MISSING = 128,
  CONFLICT = 192;
export const keys = ['', ...paintColors.map((c) => c.rgb.join(','))];
const colors = new Map(
  paintColors.map(({ rgb: [r, g, b] }, i) => [(r << 16) | (g << 8) | b, i + 1])
);
const PRIORITY = 1 << 25,
  CLASH = 0x1000001;
const rgbKey = (n) => [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(',');
const rgb = (a, i) => (a[i] << 16) | (a[i + 1] << 8) | a[i + 2];
export const boardName = (x, y) => Math.floor(x / 1000) + ',' + Math.floor(y / 1000);
export function mapCoords(x, y) {
  x = ((x % WORLD) + WORLD) % WORLD;
  return [Math.floor(x / 1000), Math.floor(y / 1000), x % 1000, y % 1000];
}

// One disposable map of targets per board. Keep individual template stats
// unchanged. Deduct duplicates and unresolved conflicts only in the combined view.
export function targetGrid(parts, priority) {
  const left = Math.min(...parts.map((p) => p.x)),
    top = Math.min(...parts.map((p) => p.y));
  const width = Math.max(...parts.map((p) => p.x + p.width)) - left;
  const height = Math.max(...parts.map((p) => p.y + p.height)) - top;
  const cells = new Uint32Array(width * height);
  const removed = new Map();
  let conflicts = 0,
    firstConflict;
  function drop(value) {
    removed.set(value - 1, (removed.get(value - 1) || 0) + 1);
  }
  // Priority is local to coordinates where that particular template has paint.
  const order = priority
    ? [...parts].sort((a, b) => Number(b.id === priority) - Number(a.id === priority))
    : parts;
  function place({ id, x, y, width: w, height: h }, { data, indices, width: stride }) {
    const lock = priority && id === priority ? PRIORITY : 0;
    for (let row = 0; row < h; row++) {
      let pos = (y - top + row) * width + x - left;
      for (let col = 0; col < w; col++, pos++) {
        const at = row * stride + col;
        const i = (indices ? indices[at] : at) * 4;
        if (data[i + 3] < 64) continue;
        const color = rgb(data, i);
        if (color === 0xdeface) continue;
        const next = color + 1,
          prev = cells[pos];
        if (!prev) {
          cells[pos] = next | lock;
          continue;
        }
        drop(next);
        if (prev === next || prev === CLASH || prev & PRIORITY) continue;
        drop(prev);
        cells[pos] = CLASH;
        firstConflict ??= [x + col, y + row];
        conflicts++;
      }
    }
  }
  function finish(tx, ty, board, review) {
    const deductions = Object.fromEntries([...removed].map(([color, n]) => [rgbKey(color), n]));
    const stats = { colorBreakdown: {}, required: 0, painted: 0, wrong: 0, missing: 0 };
    const flags = board && review ? new Uint8Array(width * height) : null;
    const actual = board?.data;
    const seen = flags ? new Uint8Array(flags.length) : null;
    let unsupported = 0;
    if (actual) {
      const lookup = new Map();
      for (let row = 0, i = 0; row < height; row++) {
        for (let col = 0; col < width; col++, i++) {
          const v = cells[i] & ~PRIORITY;
          if (!v) continue;
          if (v === CLASH) {
            if (flags) flags[i] = CONFLICT;
            continue;
          }
          const target = v - 1;
          let entry = lookup.get(target);
          if (!entry) {
            const key = rgbKey(target),
              index = colors.get(target);
            const info = (stats.colorBreakdown[key] ??= {
              required: 0,
              painted: 0,
              wrong: 0,
              missing: 0,
              firstWrongPixel: null,
              firstMissingPixel: null,
            });
            entry = { index, info };
            if (lookup.size < 65536) lookup.set(target, entry);
          }
          const { index, info } = entry;
          const x = left + col,
            y = top + row,
            j = (board.width * y + x) * 4;
          const kind = actual[j + 3] < 64 ? MISSING : rgb(actual, j) === target ? 0 : WRONG;
          stats.required++;
          info.required++;
          if (kind === WRONG) {
            stats.wrong++;
            info.wrong++;
            info.firstWrongPixel ??= [x, y];
          } else if (kind === MISSING) {
            stats.missing++;
            info.missing++;
            info.firstMissingPixel ??= [x, y];
          } else {
            stats.painted++;
            info.painted++;
          }
          if (!index) {
            unsupported++;
            if (flags) flags[i] = 255;
          } else if (flags) {
            flags[i] = index | kind;
            seen[i] =
              kind === MISSING ? 0 : kind === WRONG ? (colors.get(rgb(actual, j)) ?? 255) : index;
          }
        }
      }
    }
    return {
      deductions,
      conflicts,
      firstConflict,
      unsupported,
      stats: board ? stats : null,
      grid: flags ? { x: tx * 1000 + left, y: ty * 1000 + top, width, height, flags, seen } : null,
    };
  }
  return { order, place, finish };
}

export function overlap(parts) {
  for (let i = 0; i < parts.length; i++) {
    const a = parts[i];
    for (let j = 0; j < i; j++) {
      const b = parts[j];
      if (
        a.x < b.x + b.width &&
        b.x < a.x + a.width &&
        a.y < b.y + b.height &&
        b.y < a.y + a.height
      )
        return true;
    }
  }
  return false;
}

export function cellAt(grids, x, y) {
  const grid = grids.get(boardName(x, y));
  if (!grid) return 0;
  x -= grid.x;
  y -= grid.y;
  return x >= 0 && y >= 0 && x < grid.width && y < grid.height ? grid.flags[y * grid.width + x] : 0;
}
