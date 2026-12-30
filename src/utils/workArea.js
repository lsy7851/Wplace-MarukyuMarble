// SPDX-License-Identifier: MPL-2.0
import {
  validAreaBox as validArea,
  normalizeRegions,
  clipFor,
  areaMask,
  applyMask,
} from '@/utils/areaGeometry.js';
export { validArea };
import { Template } from '@/models/Template.js';
import { mergePalette } from '@/workers/templatePixels.js';
import { decodeIndexed, indexedStats, INDEXED_TILE } from '@/utils/indexedTile.js';
import { pngCenters } from '@/utils/tilePng.js';
import { expandDots } from '@/workers/templateDots.js';

const SIZE = Template.TILE_SIZE;
const STEP = Template.SHREAD_SIZE;

export function selectionBetween(a, b) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x) + 1,
    height: Math.abs(a.y - b.y) + 1,
  };
}

// An area is local to the original image. Derive its map position only at
// display time. The stored origin and original tile keys never change.
export function workAreaView(template) {
  const area = template.workArea;
  if (template.original || !area?.enabled || !validArea(template, area)) return template;
  const [tx, ty, px, py] = template.coords;
  const x = px + area.x,
    y = py + area.y;
  return {
    ...template,
    original: template,
    coords: [tx + Math.floor(x / SIZE), ty + Math.floor(y / SIZE), x % SIZE, y % SIZE],
    imageWidth: area.width,
    imageHeight: area.height,
    pixelCount: area.width * area.height,
    colorPalette: area.colorPalette,
  };
}

export function renderChunk(template, key) {
  const coords = Template.parseTileKey(key);
  if (!template.original) return { key, coords };
  const { tileX, tileY, pixelX, pixelY } = coords;
  const [tx, ty, px, py] = template.coords;
  const left = (tx - tileX) * SIZE + px;
  const top = (ty - tileY) * SIZE + py;
  const x = Math.max(pixelX, left),
    y = Math.max(pixelY, top);
  const width = Math.min(SIZE, left + template.imageWidth) - x;
  const height = Math.min(SIZE, top + template.imageHeight) - y;
  if (width <= 0 || height <= 0) return null;
  const source = template.original;
  const [sx, sy, ox, oy] = source.coords;
  const right = Math.min(SIZE, (sx - tileX) * SIZE + ox + source.imageWidth);
  const bottom = Math.min(SIZE, (sy - tileY) * SIZE + oy + source.imageHeight);
  const clip = clipFor(
    source.workArea,
    (tileX - sx) * SIZE + x - ox,
    (tileY - sy) * SIZE + y - oy,
    width,
    height
  );
  if (clip === null) return null;
  if (!clip && x === pixelX && y === pixelY && x + width === right && y + height === bottom) {
    return { key, coords };
  }
  return {
    key,
    coords: { tileX, tileY, pixelX: x, pixelY: y },
    crop: [x - pixelX, y - pixelY, width, height],
    ...(clip && { clip }),
  };
}

// A transparent index keeps a clipped tile on the compact path. Fall back
// to PNG only when adding that entry to a full palette is impossible.
export function cropIndexed(tile, crop, clip) {
  const [x, y, width, height] = crop;
  if (x < 0 || y < 0 || x + width > tile.width || y + height > tile.height)
    throw new Error('Invalid template work area.');
  const indices = new Uint8Array(width * height);
  let data = tile.data;
  for (let row = 0; row < height; row++) {
    const at = (row + y) * tile.width + x;
    indices.set(tile.indices.subarray(at, at + width), row * width);
  }
  if (clip) {
    const mask = areaMask(clip, width, height);
    let blank = 0;
    while (data[blank * 4 + 3]) blank++;
    if (blank === 256) return null;
    if (blank * 4 === data.length) {
      data = new Uint8ClampedArray(data.length + 4);
      data.set(tile.data);
    }
    for (let i = 0; i < indices.length; i++) if (!mask[i]) indices[i] = blank;
  }
  return { data, indices, width, height };
}

// One logical pixel per cell for area statistics, review and file exchange.
export async function logicalPixels(blob, width, height) {
  if (blob.type !== INDEXED_TILE) return pngCenters(blob, width, height);
  const tile = await decodeIndexed(blob);
  if (tile.width !== width || tile.height !== height)
    throw new Error('Invalid template tile size.');
  return tile;
}

export async function decodeChunk(blob, crop, clip) {
  if (blob.type === INDEXED_TILE) {
    const tile = await decodeIndexed(blob);
    const [x, y, width, height] = crop ?? [0, 0, tile.width, tile.height];
    return createImageBitmap(
      applyMask(expandDots(tile, { x, y, width, height }), areaMask(clip, width, height), STEP)
    );
  }
  if (!crop) return createImageBitmap(blob);
  const bitmap = await createImageBitmap(blob, ...crop.map((n) => n * STEP));
  if (!clip) return bitmap;
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return await createImageBitmap(applyMask(image, areaMask(clip, crop[2], crop[3]), STEP));
  } finally {
    bitmap.close();
    canvas.width = 0;
  }
}

// Scan just the intersecting original dots once on save. These totals cover
// even unvisited boards and are independent of visibility and exclusions.
export async function measureArea(template, rect, load) {
  if (rect?.regions) rect = normalizeRegions(template, rect.regions);
  if (!validArea(template, rect)) throw new Error('Choose an area inside the template.');
  const { x, y, width, height } = rect;
  const area = {
    x,
    y,
    width,
    height,
    enabled: true,
    colorPalette: {},
    ...(rect.regions && { regions: rect.regions }),
  };
  const view = workAreaView({ ...template, workArea: area });
  for (const region of Template.regions(
    template.coords,
    template.imageWidth,
    template.imageHeight
  )) {
    const part = renderChunk(view, region.key);
    if (!part) continue;
    const blob = await load(region.key);
    if (!blob) throw new Error('A template tile is missing. Reload the page and try again.');
    const tile = await logicalPixels(blob, region.width, region.height);
    const [x, y, width, height] = part.crop ?? [0, 0, tile.width, tile.height];
    if (tile.indices && !part.clip) {
      mergePalette(area.colorPalette, indexedStats(tile, { x, y, width, height }).colors);
      continue;
    }
    const mask = areaMask(part.clip, width, height);
    const { data, indices } = tile;
    const colors = new Map();
    for (let row = 0; row < height; row++) {
      let at = (row + y) * tile.width + x;
      for (let col = 0; col < width; col++, at++) {
        if (mask && !mask[row * width + col]) continue;
        const i = 4 * (indices ? indices[at] : at);
        if (data[i + 3] < 64) continue;
        const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
        if (rgb !== 0xdeface) colors.set(rgb, (colors.get(rgb) ?? 0) + 1);
      }
    }
    mergePalette(area.colorPalette, colors);
  }
  if (!Object.keys(area.colorPalette).length)
    throw new Error('This area contains no paintable pixels.');
  return area;
}
