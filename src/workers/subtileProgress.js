// SPDX-License-Identifier: MPL-2.0

import { crosshairEdges } from '@/composables/rendering/crosshairEdges.js';
import { crosshairPadding } from '@/composables/rendering/useEnhancedRendering.js';
import { createOverlay } from '@/composables/rendering/overlayPatches.js';
import { usePixelProgress } from '@/composables/rendering/usePixelProgress.js';
import {
  bandBytes,
  countBands,
  subtileAt,
  subtileGrid,
  visitRegion,
} from '@/workers/progressBands.js';
import { createShaderMask } from '@/workers/shaderMask.js';
import { changedBlock, expandDots } from '@/workers/templateDots.js';

const { createTileProgress } = usePixelProgress();

export function trackSubtiles(chunks, prepared, cache) {
  const plans = [];
  for (const chunk of chunks) {
    const { name, sample } = prepared.get(chunk);
    if (!sample.image.indices) return false;
    const grid = sample.grid ?? subtileGrid(sample.image, chunk.coords);
    plans.push({ name, sample, grid, counterBytes: bandBytes(sample.image, grid) });
  }
  if (!cache.track(plans)) return false;
  for (const { sample, grid } of plans) sample.grid = grid;
  return true;
}

function padded(region, pad, image) {
  const x = Math.max(0, region.x - pad);
  const y = Math.max(0, region.y - pad);
  return {
    x,
    y,
    width: Math.min(image.width, region.x + region.width + pad) - x,
    height: Math.min(image.height, region.y + region.height + pad) - y,
  };
}

// Join consecutive cells before expanding the repair. Bound transfers for
// scattered edits, even on a chunk covering most of the tile.
function repairs(dirty, { grid, image }) {
  const whole = { x: 0, y: 0, width: image.width, height: image.height };
  if (dirty.length === grid.count) return [whole];
  const rows = [];
  for (const block of dirty) {
    const last = rows.at(-1);
    if (last && last.y === block.y && last.x + last.width === block.x) last.width += block.width;
    else rows.push(block);
  }
  const result = [];
  const columns = new Map();
  for (const row of rows) {
    const above = columns.get(row.x);
    if (above && above.width === row.width && above.y + above.height === row.y) {
      above.height += row.height;
    } else {
      if (result.length === 32) return [whole];
      columns.set(row.x, row);
      result.push(row);
    }
  }
  return result;
}

// Each region restores the original dots, then replays every arm that can
// reach into it. Adjacent patches may touch or overlap after padding.
function paint(overlay, effects, chunk, sample, server, dirty, keys) {
  const { image } = sample;
  const pad = effects.shader ? 0 : crosshairPadding(effects, chunk);
  for (const region of repairs(dirty, sample)) {
    const patch = padded(region, pad, image);
    const sources = padded(region, 2 * pad, image);
    if (!effects.shader) patch.image = expandDots(image, patch);
    const options = overlay.prepare(chunk, image, server, [patch]);
    visitRegion(sample, keys, sources, chunk.coords, options);
    options.apply?.();
  }
}

export function measureSubtiles({ chunks, effects, previous, id }, prepared, servers) {
  // All chunks share one painted surface. A cold, evicted or dropped base
  // invalidates the entire mask, including otherwise unchanged chunks.
  const reset = chunks.some((chunk) => {
    const { revision } = prepared.get(chunk).sample;
    return revision === undefined || (effects && revision !== previous);
  });
  // Disjoint canvas rectangles can use the single-layer error map. WebGL
  // needs one complete mask first, then absolute subrectangles of that mask.
  const overlay =
    effects &&
    (effects.shader ? createShaderMask(effects, chunks.length, !reset) : createOverlay(effects, 1));
  const progress = new Map();
  const edges = [];
  for (const chunk of chunks) {
    const { sample } = prepared.get(chunk);
    sample.revision = undefined;
    const server = servers.get(chunk);
    const edge = crosshairEdges(effects, chunk, sample.image, server, 1);
    if (edge) edges.push(edge);
    const dirty = [];
    for (let i = 0; i < sample.grid.count; i++) {
      const block = subtileAt(sample, i);
      if (changedBlock(sample, server, chunk.coords, block) || reset) dirty.push(block);
    }
    const stats = createTileProgress();
    const keys = countBands(sample, dirty, chunk.coords, stats);
    if (overlay && dirty.length) paint(overlay, effects, chunk, sample, server, dirty, keys);
    progress.set(chunk.id, stats);
  }
  const patches = overlay?.finish();
  for (const chunk of chunks) prepared.get(chunk).sample.revision = id;
  return { progress, patches, edges };
}
