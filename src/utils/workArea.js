// SPDX-License-Identifier: MPL-2.0
import { Template } from '@/models/Template.js';
import { mergePalette } from '@/workers/templatePixels.js';
import { decodeIndexed, indexedStats, INDEXED_TILE } from '@/utils/indexedTile.js';
import { expandDots } from '@/workers/templateDots.js';

const SIZE = Template.TILE_SIZE;
const STEP = Template.SHREAD_SIZE;

export function validArea(template, rect) {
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
  if (x === pixelX && y === pixelY && x + width === right && y + height === bottom) {
    return { key, coords };
  }
  return {
    key,
    coords: { tileX, tileY, pixelX: x, pixelY: y },
    crop: [x - pixelX, y - pixelY, width, height],
  };
}

export async function decodeChunk(blob, crop) {
  if (blob.type === INDEXED_TILE) {
    const tile = await decodeIndexed(blob);
    const [x, y, width, height] = crop ?? [0, 0, tile.width, tile.height];
    return createImageBitmap(expandDots(tile, { x, y, width, height }));
  }
  return crop ? createImageBitmap(blob, ...crop.map((n) => n * STEP)) : createImageBitmap(blob);
}

// Scan just the intersecting original dots once on save. These totals cover
// even unvisited boards and are independent of visibility and exclusions.
export async function measureArea(template, rect, load) {
  if (!validArea(template, rect)) throw new Error('Choose an area inside the template.');
  const { x, y, width, height } = rect;
  const area = { x, y, width, height, enabled: true, colorPalette: {} };
  const view = workAreaView({ ...template, workArea: area });
  const canvas = new OffscreenCanvas(1, 1);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  try {
    for (const { key } of Template.regions(
      template.coords,
      template.imageWidth,
      template.imageHeight
    )) {
      const part = renderChunk(view, key);
      if (!part) continue;
      const blob = await load(key);
      if (!blob) throw new Error('A template tile is missing. Reload the page and try again.');
      if (blob.type === INDEXED_TILE) {
        const tile = await decodeIndexed(blob);
        const [x, y, width, height] = part.crop ?? [0, 0, tile.width, tile.height];
        mergePalette(area.colorPalette, indexedStats(tile, { x, y, width, height }).colors);
        continue;
      }
      const bitmap = await decodeChunk(blob, part.crop);
      try {
        canvas.width = bitmap.width / STEP;
        canvas.height = bitmap.height / STEP;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        let previous = -1,
          color;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 64) continue;
          const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
          if (rgb === 0xdeface) continue;
          if (rgb !== previous) {
            previous = rgb;
            color = `${data[i]},${data[i + 1]},${data[i + 2]}`;
          }
          area.colorPalette[color] = (area.colorPalette[color] ?? 0) + 1;
        }
      } finally {
        bitmap.close();
      }
    }
  } finally {
    canvas.width = 0;
  }
  if (!Object.keys(area.colorPalette).length)
    throw new Error('This area contains no paintable pixels.');
  return area;
}
