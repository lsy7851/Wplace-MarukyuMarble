// SPDX-License-Identifier: MPL-2.0
// Coordinates are always relative to the original template. Rectangles are
// half-open, and polygons select pixel centres using the even-odd rule.
export const MAX_AREA_POINTS = 4096;
export const MAX_REGIONS = 128;

export function validAreaBox(template, rect) {
  if (!rect) return false;
  const { x, y, width, height } = rect;
  return (
    [x, y, width, height].every(Number.isSafeInteger) &&
    x >= 0 &&
    y >= 0 &&
    width > 0 &&
    height > 0 &&
    x + width <= template.imageWidth &&
    y + height <= template.imageHeight
  );
}

export function boundsOf(items) {
  const x = Math.min(...items.map((r) => r.x));
  const y = Math.min(...items.map((r) => r.y));
  return {
    x,
    y,
    width: Math.max(...items.map((r) => r.x + r.width)) - x,
    height: Math.max(...items.map((r) => r.y + r.height)) - y,
  };
}

export function polygonBox(points) {
  return boundsOf(points.map(([x, y]) => ({ x, y, width: 0, height: 0 })));
}

export const validBox = (a, b) => ['x', 'y', 'width', 'height'].every((k) => a[k] === b[k]);

function invalid() {
  throw new Error('Invalid template work area.');
}

export function normalizeRegions(template, rows, enabled = true) {
  if (
    !Array.isArray(rows) ||
    rows.length < 1 ||
    rows.length > MAX_REGIONS ||
    typeof enabled !== 'boolean'
  )
    invalid();
  let vertices = 0;
  const regions = rows.map((row) => {
    if (!validAreaBox(template, row)) invalid();
    const {
      x,
      y,
      width,
      height,
      selected = true,
      exclude = false,
      name = '',
      assignee = '',
      points,
    } = row;
    if (
      typeof selected !== 'boolean' ||
      typeof exclude !== 'boolean' ||
      typeof name !== 'string' ||
      name.length > 80 ||
      typeof assignee !== 'string' ||
      assignee.length > 80
    )
      invalid();
    const region = {
      x,
      y,
      width,
      height,
      name: name.trim(),
      assignee: assignee.trim(),
      selected,
      exclude,
    };
    if (points !== undefined) {
      if (
        !Array.isArray(points) ||
        points.length < 3 ||
        (vertices += points.length) > MAX_AREA_POINTS
      )
        invalid();
      region.points = points.map((point) => {
        if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isSafeInteger))
          invalid();
        return [...point];
      });
      if (!validBox(polygonBox(region.points), region)) invalid();
    }
    return region;
  });
  const active = regions.filter((r) => r.selected && !r.exclude);
  if (!active.length) throw new Error('Select at least one included area.');
  return { ...boundsOf(active), regions, enabled };
}

export function areaFields({ x, y, width, height, enabled, regions }) {
  return { x, y, width, height, enabled, ...(regions && { regions }) };
}

function insideRow(region, y, fill) {
  if (y < region.y || y >= region.y + region.height) return;
  const pts = region.points;
  if (!pts) {
    fill(region.x, region.x + region.width);
    return;
  }
  const cuts = [],
    cy = y + 0.5;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [a, b] = pts[j],
      [c, d] = pts[i];
    if (b > cy !== d > cy) cuts.push(Math.ceil(a + ((cy - b) * (c - a)) / (d - b) - 0.5));
  }
  cuts.sort((a, b) => a - b);
  for (let i = 0; i + 1 < cuts.length; i += 2) fill(cuts[i], cuts[i + 1]);
}

// Build only the current tile's mask. Include overlapping cells once, then
// subtract exclusions irrespective of the order chosen in the editor.
export function areaMask(clip, width, height) {
  if (!clip) return;
  const { x, y, regions } = clip;
  const mask = new Uint8Array(width * height);
  for (const r of regions) {
    const end = Math.min(y + height, r.y + r.height);
    for (let row = Math.max(y, r.y); row < end; row++) {
      insideRow(r, row, (l, h) => {
        const start = Math.max(x, l),
          stop = Math.min(x + width, h);
        const offset = (row - y) * width - x;
        if (stop > start) mask.fill(r.exclude ? 0 : 1, offset + start, offset + stop);
      });
    }
  }
  return mask;
}

// Avoid Vue proxies in worker messages. The cache key must change even when
// a new exclusion leaves the bounding rectangle untouched.
let revision = 0;
const cache = new WeakMap();
function activeRows(area) {
  if (!cache.has(area)) {
    const regions = JSON.parse(JSON.stringify(area.regions.filter((r) => r.selected)));
    regions.sort((a, b) => Number(a.exclude) - Number(b.exclude));
    cache.set(area, { regions, revision: ++revision });
  }
  return cache.get(area);
}
export function clipFor(area, x, y, width, height) {
  if (!area?.regions) return;
  const rows = activeRows(area);
  const regions = rows.regions.filter(
    (r) => r.x < x + width && r.x + r.width > x && r.y < y + height && r.y + r.height > y
  );
  if (!regions.some((r) => !r.exclude)) return null;
  const covers = (r) =>
    !r.points && r.x <= x && r.y <= y && r.x + r.width >= x + width && r.y + r.height >= y + height;
  if (regions.some((r) => r.exclude && covers(r))) return null;
  if (!regions.some((r) => r.exclude) && regions.some(covers)) return;
  return { x, y, regions, revision: rows.revision };
}

export function applyMask(image, mask, step = 1) {
  if (!mask) return image;
  const data = new Uint32Array(
    image.data.buffer,
    image.data.byteOffset,
    image.width * image.height
  );
  const stride = image.width / step;
  for (let i = 0; i < mask.length; ) {
    if (mask[i]) {
      i++;
      continue;
    }
    const start = i;
    const row = Math.floor(i / stride);
    while (i < (row + 1) * stride && !mask[i]) i++;
    const offset = row * step * image.width + (start % stride) * step;
    for (let j = 0; j < step; j++) {
      const p = offset + j * image.width;
      data.fill(0, p, p + (i - start) * step);
    }
  }
  return image;
}
