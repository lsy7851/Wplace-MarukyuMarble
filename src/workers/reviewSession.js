// SPDX-License-Identifier: MPL-2.0
import { reportAreas } from '@/workers/areaReview.js';
import { checkDraft } from '@/utils/pixelInspection.js';
import { sampleBoard } from '@/composables/rendering/usePixelProgress.js';
import { logicalPixels } from '@/utils/workArea.js';
import { targetGrid, boardName, keys, WRONG, MISSING, CONFLICT } from '@/workers/reviewPixels.js';
import { findGroups, groupDetail, screenTargets } from '@/workers/reviewGroups.js';

function summary(g) {
  let comparable = 0,
    changed = 0,
    lost = 0,
    gained = 0;
  const old = g.previous;
  if (old)
    for (let i = 0; i < g.flags.length; i++) {
      const a = old[i],
        b = g.flags[i];
      if (a === 255 || b === 255 || !(a & 63) || (a & 63) !== (b & 63)) continue;
      comparable++;
      if (a === b && (!g.beforeColors || g.beforeColors[i] === g.seen[i])) continue;
      changed++;
      if (a < 64) lost++;
      if (b < 64) gained++;
    }
  return { comparable, changed, lost, gained };
}

export function createReviewSession() {
  const grids = new Map();
  let baseline = new Map();
  function visible(kind) {
    if (kind !== 'regressed') return grids;
    const filtered = new Map();
    for (const [name, g] of grids) {
      if (!g.previous) continue;
      const flags = new Uint8Array(g.flags.length);
      for (let i = 0; i < flags.length; i++) {
        const old = g.previous[i],
          v = g.flags[i];
        if (old && old < 64 && v !== 255 && (v & 63) === old && v >= 64) flags[i] = WRONG | old;
      }
      filtered.set(name, { ...g, flags });
    }
    return filtered;
  }
  async function measure({ name, parts, priority, blob, review }) {
    const [tx, ty] = name.split(',').map(Number);
    const targets = targetGrid(parts, priority);
    for (const part of targets.order) {
      targets.place(part, await logicalPixels(part.blob, part.width, part.height));
    }
    const { grid, ...result } = targets.finish(
      tx,
      ty,
      blob ? await sampleBoard(blob) : null,
      review
    );
    if (grid) {
      const old = baseline.get(name);
      if (
        old &&
        old.x === grid.x &&
        old.y === grid.y &&
        old.width === grid.width &&
        old.flags.length === grid.flags.length
      ) {
        grid.previous = old.flags;
        grid.beforeColors = old.seen;
      }
      grids.set(name, grid);
    } else grids.delete(name);
    return result;
  }
  return async function dispatch(msg) {
    switch (msg.type) {
      case 'reset':
        grids.clear();
        baseline.clear();
        return true;
      case 'drop':
        grids.delete(msg.name);
        return true;
      case 'measure':
        return measure(msg);
      case 'capture': {
        if (!grids.size) throw new Error('No observed pixels to save.');
        let bytes = 0;
        const entries = [];
        for (const [name, { x, y, width, flags, seen }] of grids) {
          bytes += flags.length + seen.length;
          if (bytes > 16 * 1024 * 1024) throw new Error('Choose a smaller area for this snapshot.');
          entries.push([name, { x, y, width, flags: flags.slice(), seen: seen.slice() }]);
        }
        return entries;
      }
      case 'baseline': {
        baseline = new Map(msg.entries);
        for (const [name, g] of grids) {
          const old = baseline.get(name);
          g.previous =
            old &&
            old.x === g.x &&
            old.y === g.y &&
            old.width === g.width &&
            old.flags.length === g.flags.length
              ? old.flags
              : undefined;
          g.beforeColors = g.previous ? old.seen : undefined;
        }
        return true;
      }
      case 'inspect': {
        const { x, y } = msg;
        const g = grids.get(boardName(x, y));
        if (!g || x < g.x || y < g.y || x >= g.x + g.width || y >= g.y + g.height) return null;
        const at = (y - g.y) * g.width + x - g.x,
          flag = g.flags[at];
        return {
          color: keys[flag & 63],
          kind:
            flag === CONFLICT
              ? 'conflict'
              : !flag
                ? 'outside'
                : flag & MISSING
                  ? 'missing'
                  : flag & WRONG
                    ? 'wrong'
                    : 'painted',
          before: g.previous?.[at],
          currentColor: keys[g.seen[at]],
          beforeColor: keys[g.beforeColors?.[at]],
        };
      }
      case 'list': {
        const rows = findGroups(visible(msg.options.kind), msg.options);
        const comparison = { comparable: 0, changed: 0, lost: 0, gained: 0 };
        for (const g of grids.values()) {
          const s = summary(g);
          for (const k in s) comparison[k] += s[k];
        }
        return { ...rows, comparison };
      }
      case 'areas':
        return reportAreas(msg);
      case 'draft':
        return checkDraft(grids, msg.tiles, msg.known);
      case 'screen':
        return screenTargets(visible(msg.kind), msg.block, msg.kind, msg.color);
      case 'detail':
        return groupDetail(visible(msg.options.kind), msg.row, msg.options);
      default:
        throw new Error('Unsupported review operation.');
    }
  };
}
