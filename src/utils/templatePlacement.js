// SPDX-License-Identifier: MPL-2.0
import { Template } from '@/models/Template.js';
import { intersectingRegions, readImageRect } from '@/utils/templateImage.js';
import { decodeChunk } from '@/utils/workArea.js';
import { INDEXED_TILE } from '@/utils/indexedTile.js';
import { encodeTemplateTile } from '@/workers/encodeTemplateTile.js';

const world = 2048 * 1000;
export function shiftedCoords([tx, ty, px, py], dx, dy) {
  const x = tx * 1000 + px + dx,
    y = ty * 1000 + py + dy;
  return [Math.floor(x / 1000), Math.floor(y / 1000), x % 1000, y % 1000];
}
export function validPlacement(template, coords) {
  return (
    Template.validateCoordinates(...coords) &&
    coords[0] * 1000 + coords[2] + template.imageWidth <= world &&
    coords[1] * 1000 + coords[3] + template.imageHeight <= world
  );
}

async function assemble(source, rect, load) {
  const parts = [...intersectingRegions(source, rect)];
  const cache = new Map();
  for (const { key } of parts) {
    const blob = await load(key);
    if (!blob?.size) throw new Error('A template tile is missing. Reload the page and try again.');
    cache.set(key, blob);
  }
  const first = parts[0];
  if (parts.length === 1 && first.width === rect.width && first.height === rect.height)
    return cache.get(first.key);
  if ([...cache.values()].every((blob) => blob.type === INDEXED_TILE)) {
    const image = await readImageRect(source, (key) => cache.get(key), rect);
    return (await encodeTemplateTile({ image, step: 3 })).blob;
  }
  // An imported PNG may contain off-centre guide dots. Preserve the full
  // 3× raster instead of round-tripping the centre colour through an editor.
  const canvas = new OffscreenCanvas(rect.width * 3, rect.height * 3);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  try {
    for (const part of parts) {
      const x = Math.max(rect.x, part.x),
        y = Math.max(rect.y, part.y);
      const w = Math.min(rect.x + rect.width, part.x + part.width) - x;
      const h = Math.min(rect.y + rect.height, part.y + part.height) - y;
      const bitmap = await decodeChunk(cache.get(part.key), [x - part.x, y - part.y, w, h]);
      try {
        ctx.drawImage(bitmap, (x - rect.x) * 3, (y - rect.y) * 3);
      } finally {
        bitmap.close();
      }
    }
    return await canvas.convertToBlob({ type: 'image/png' });
  } finally {
    canvas.width = 0;
  }
}

export async function moveEntry(source, coords, load) {
  if (!validPlacement(source, coords)) throw new Error('Keep the entire template inside the map.');
  const template = new Template({
    ...JSON.parse(JSON.stringify(source.toJSON())),
    id: crypto.randomUUID(),
    previousCoords: source.options?.unplaced ? null : [...source.coords],
    enabled: source.options?.unplaced || source.enabled,
    options: { ...source.options, unplaced: false },
    coords: [...coords],
    updatedAt: new Date().toISOString(),
  });
  const tiles = new Map();
  for (const rect of Template.regions(coords, source.imageWidth, source.imageHeight)) {
    tiles.set(rect.key, await assemble(source, rect, load));
  }
  template.optimizedTiles = [...tiles.values()].every((b) => b.type === INDEXED_TILE);
  return { template, tiles, replaceId: source.id, movedAt: source.updatedAt };
}
