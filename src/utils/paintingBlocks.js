// SPDX-License-Identifier: MPL-2.0
import { WORLD } from '@/workers/reviewPixels.js';

// Return a single empty rectangle. Summing disjoint fragments would place
// some pixels behind a palette or panel.
export function usableSpace(view, obstacles) {
  const cuts = [view.left, view.right];
  const panels = obstacles.filter(
    (p) =>
      p &&
      p.left < p.right &&
      p.top < p.bottom &&
      p.right > view.left &&
      p.left < view.right &&
      p.top < view.bottom &&
      p.bottom > view.top
  );
  for (const p of panels) cuts.push(Math.max(view.left, p.left), Math.min(view.right, p.right));
  const edges = Array.from(new Set(cuts)).sort((a, b) => a - b);
  panels.sort((a, b) => a.top - b.top);
  let best = null,
    score = 0;
  for (let i = 0; i < edges.length; i++)
    for (let j = i + 1; j < edges.length; j++) {
      const left = edges[i],
        right = edges[j],
        width = right - left;
      let top = view.top;
      function consider(bottom) {
        const height = bottom - top;
        // Prefer space that can be used as a square or landscape screen.
        const area = width * Math.min(width, height);
        if (area > score) {
          score = area;
          best = { left, top, right, bottom, width, height };
        }
      }
      for (const p of panels) {
        if (p.left >= right || p.right <= left) continue;
        consider(p.top);
        top = Math.max(top, p.bottom);
      }
      consider(view.bottom);
    }
  return best;
}

export const cellSizes = [16, 18, 20, 22, 24, 28, 32, 36, 40, 44, 48];
export const paintZoom = (cell) => Math.log2((cell * WORLD) / 512);

// The map controls on both sides and the closed Paint bar reach about 68 CSS
// pixels into the viewport. Leave 12px for the outline and a little space.
// An open panel or palette already covers that edge, so count it only once.
const controlInset = 80;
// Wplace floats a one-line painting hint just outside the palette.
const paletteInset = 56;
export function paintingFrame(space, cell, viewportWidth, viewportHeight, palette) {
  const left = Math.max(space.left + cell, controlInset);
  const right = Math.min(space.right - cell, viewportWidth - controlInset);
  let top = space.top + cell;
  let bottom = Math.min(space.bottom - cell, viewportHeight - controlInset);
  if (palette && left < palette.right && right > palette.left) {
    if (space.bottom <= palette.top) bottom = Math.min(bottom, palette.top - paletteInset);
    if (space.top >= palette.bottom) top = Math.max(top, palette.bottom + paletteInset);
  }
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

export function capacity(frame, cell) {
  const cols = Math.floor(frame.width / cell);
  const rows = Math.min(cols, Math.floor(frame.height / cell));
  if (cols < 1 || rows < 1) throw new Error('Make more room on the map or minimize the panel.');
  return { cols, rows };
}

// Partition exactly, distributing a partial last column among its neighbours.
// Keep only occupied ranges in each row. Never build an array the size of the
// whole world when a thin diagonal spans boards.
export function screenPlan(group, cap, anchor) {
  const { cols, rows } = cap;
  if (cols < 1 || rows < 1) throw new Error('Make more room on the map or minimize the panel.');
  const { left, top, width, height, runs } = group;
  const nx = Math.ceil(width / cols),
    ny = Math.ceil(height / rows);
  const bands = new Map();
  for (let i = 0; i < runs.length; i += 3) {
    const row = Math.floor(((runs[i + 1] - top) * ny) / height);
    const start = Math.floor(((runs[i] - left) * nx) / width),
      end = Math.floor(((runs[i] + runs[i + 2] - 1 - left) * nx) / width);
    if (!bands.has(row)) bands.set(row, new Uint8Array(nx));
    bands.get(row).fill(1, start, end + 1);
  }
  const order = [...bands.keys()].sort((a, b) => a - b);
  // Page numbers change when the palette changes height. Follow the same
  // target across partitions, including groups crossing the antimeridian.
  const x = anchor && anchor[0] + WORLD * Math.round((left + width / 2 - anchor[0]) / WORLD);
  const col = anchor && Math.floor(((x - left) * nx) / width);
  const row = anchor && Math.floor(((anchor[1] - top) * ny) / height);
  let count = 0,
    index = 0,
    nearest = Infinity;
  for (const r of order) {
    const band = bands.get(r);
    for (let j = 0; j < nx; j++) {
      const c = r % 2 ? nx - j - 1 : j;
      if (!band[c]) continue;
      if (anchor && nearest) {
        const d = (r - row) ** 2 + (c - col) ** 2;
        if (d < nearest) {
          nearest = d;
          index = count;
        }
      }
      count++;
    }
  }
  function at(index) {
    let n = ((index % count) + count) % count;
    for (const r of order) {
      const cells = bands.get(r);
      for (let j = 0; j < nx; j++) {
        const c = r % 2 ? nx - j - 1 : j;
        if (!cells[c] || n-- > 0) continue;
        const x = Math.ceil((c * width) / nx),
          y = Math.ceil((r * height) / ny);
        const w = Math.ceil(((c + 1) * width) / nx) - x,
          h = Math.ceil(((r + 1) * height) / ny) - y;
        // If a group fits comfortably, include nearby targets of the same
        // color in this screen. Adjacent subdivisions stay disjoint.
        const extraX = nx === 1 ? Math.max(0, cols - w) : 0;
        const extraY = ny === 1 ? Math.max(0, rows - h) : 0;
        return {
          left: left + x - Math.floor(extraX / 2),
          top: top + y - Math.floor(extraY / 2),
          width: w + extraX,
          height: h + extraY,
        };
      }
    }
  }
  return { count, at, index };
}

// Screen subdivisions may include empty space to pick up nearby targets.
// Only the actual pixels must fit before deciding whether to move the map.
export function targetBounds(block) {
  if (!block.runs?.length) return block;
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  const { runs } = block;
  for (let i = 0; i < runs.length; i += 3) {
    left = Math.min(left, runs[i]);
    right = Math.max(right, runs[i] + runs[i + 2]);
    top = Math.min(top, runs[i + 1]);
    bottom = Math.max(bottom, runs[i + 1] + 1);
  }
  return { left, top, width: right - left, height: bottom - top };
}

export function fitsScreen(frame, points) {
  // Allow for subpixel differences after a map projection round trip.
  const epsilon = 0.01;
  return points.every(
    ({ x, y }) =>
      x >= frame.left - epsilon &&
      y >= frame.top - epsilon &&
      x <= frame.right + epsilon &&
      y <= frame.bottom + epsilon
  );
}

// Screen centre adjusted for the offset between the map canvas and the
// unobscured rectangle. Input pixels are world coordinates at zoom 11.
export function cameraForBlock(block, view, frame, cell) {
  const x =
    block.left +
    block.width / 2 +
    (view.left + view.right - (frame.left + frame.right)) / (2 * cell);
  const y =
    block.top +
    block.height / 2 +
    (view.top + view.bottom - (frame.top + frame.bottom)) / (2 * cell);
  return { x: (x + WORLD) % WORLD, y: Math.min(WORLD, Math.max(0, y)), zoom: paintZoom(cell) };
}

// The entire stroke must stay within its lane, including both endpoints.
export const practice = [
  [1, 1, 1, 1],
  [5, 2, 5, 2],
  [3, 4, 3, 4],
  [0, 5, 0, 5],
  [0, 1, 5, 1],
  [5, 4, 0, 4],
  [1, 0, 1, 5],
  [4, 5, 4, 0],
];
export function checkStroke([x1, y1, x2, y2], points, cell) {
  if (points.length < 2) return false;
  const inBox = ([x, y], a, b, c, d) =>
    x >= a * cell + 2 && y >= b * cell + 2 && x <= (c + 1) * cell - 2 && y <= (d + 1) * cell - 2;
  return (
    inBox(points[0], x1, y1, x1, y1) &&
    inBox(points.at(-1), x2, y2, x2, y2) &&
    points.every((p) =>
      inBox(p, Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2))
    )
  );
}
