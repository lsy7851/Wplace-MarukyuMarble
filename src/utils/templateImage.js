// SPDX-License-Identifier: MPL-2.0
import { Template } from '@/models/Template.js';
import { decodeIndexed, densePixels, INDEXED_TILE } from '@/utils/indexedTile.js';
import { pngCenters } from '@/utils/tilePng.js';

// A rectangle in original image coordinates, independent of the current
// placement and visibility. At most four source chunks per 1000² request.
export async function readImageRect(template, load, { x, y, width, height }) {
  if (
    ![x, y, width, height].every(Number.isSafeInteger) ||
    x < 0 ||
    y < 0 ||
    width < 1 ||
    height < 1 ||
    width > 1000 ||
    height > 1000 ||
    x + width > template.imageWidth ||
    y + height > template.imageHeight
  )
    throw new Error('Invalid template work area.');
  const out = new ImageData(width, height);
  for (const r of intersectingRegions(template, { x, y, width, height })) {
    const blob = await load(r.key);
    if (!blob) throw new Error('A template tile is missing. Reload the page and try again.');
    const image =
      blob.type === INDEXED_TILE
        ? densePixels(await decodeIndexed(blob))
        : await pngCenters(blob, r.width, r.height);
    if (image.width !== r.width || image.height !== r.height)
      throw new Error('Invalid template tile size.');
    const left = Math.max(r.x, x),
      right = Math.min(x + width, r.x + r.width);
    for (let row = Math.max(r.y, y); row < Math.min(r.y + r.height, y + height); row++) {
      const start = ((row - r.y) * r.width + left - r.x) * 4;
      out.data.set(
        image.data.subarray(start, start + 4 * (right - left)),
        ((row - y) * width + left - x) * 4
      );
    }
  }
  return out;
}
export function* intersectingRegions(template, rect) {
  const [tx, ty, px, py] = template.coords;
  const startX = Math.floor((px + rect.x) / 1000),
    startY = Math.floor((py + rect.y) / 1000);
  for (let j = startY; j * 1000 < py + rect.y + rect.height; j++) {
    for (let i = startX; i * 1000 < px + rect.x + rect.width; i++) {
      const x = Math.max(0, i * 1000 - px),
        y = Math.max(0, j * 1000 - py);
      const dx = i ? 0 : px,
        dy = j ? 0 : py;
      yield {
        x,
        y,
        width: Math.min(1000 - dx, template.imageWidth - x),
        height: Math.min(1000 - dy, template.imageHeight - y),
        key: Template.getTileKey(tx + i, ty + j, dx, dy),
      };
    }
  }
}
