// SPDX-License-Identifier: MPL-2.0
import { attachCanvas, detachCanvas } from '@/composables/rendering/canvasSource.js';
import { Template } from '@/models/Template.js';
import { tileToLatLng } from '@/utils/coordinates.js';

// A canvas-only host cannot draw the sparse GL layer. Limit each fallback
// surface to the actual bounds of the visible continuation, at full resolution.
function rasterize({ x, y, name, runs }, fill) {
  let left = Infinity,
    top = Infinity,
    right = 0,
    bottom = 0;
  for (let i = 0; i < runs.length; i += 4) {
    left = Math.min(left, runs[i]);
    top = Math.min(top, runs[i + 1]);
    right = Math.max(right, runs[i] + runs[i + 2]);
    bottom = Math.max(bottom, runs[i + 1] + runs[i + 3]);
  }
  const canvas = document.createElement('canvas');
  canvas.width = right - left;
  canvas.height = bottom - top;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = fill;
  for (let i = 0; i < runs.length; i += 4) {
    ctx.fillRect(runs[i] - left, runs[i + 1] - top, runs[i + 2], runs[i + 3]);
  }
  const point = (px, py) =>
    tileToLatLng(x, y, px / Template.SHREAD_SIZE, py / Template.SHREAD_SIZE);
  return {
    id: `mm-template-marks-${x}-${y}`,
    name,
    runs,
    fill,
    canvas,
    tile: { nw: point(left, top), se: point(right, bottom) },
  };
}

export function createCrosshairRaster(map) {
  const visible = new Map();
  function update(entries, color, before) {
    const fill = color && `rgba(${color.rgb.join(',')},${color.alpha / 255})`;
    const targets = new Map(entries.map((entry) => [entry.name, entry]));
    for (const [name, surface] of visible) {
      if (targets.get(name)?.runs === surface.runs && fill === surface.fill) continue;
      visible.delete(name);
      detachCanvas(map, surface);
    }
    for (const entry of entries) {
      const surface = visible.get(entry.name) ?? rasterize(entry, fill);
      visible.set(entry.name, surface);
      attachCanvas(map, surface, before);
    }
  }
  return { update, clear: () => update([]), reset: () => update([]) };
}
