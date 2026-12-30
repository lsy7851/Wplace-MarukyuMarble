// SPDX-License-Identifier: MPL-2.0

import { decodeIndexed, encodeIndexed, INDEXED_TILE } from '@/utils/indexedTile.js';
import { decodeChunk } from '@/utils/workArea.js';

async function loadChunk(db, { id, key, crop }) {
  const blob = await db.loadTile(id, key);
  if (!blob || !crop) return blob;
  if (blob.type === INDEXED_TILE) {
    // Retain the palette and copy only selected rows. The temporary crop is
    // shared by the renderers, not written back over the original template.
    const tile = await decodeIndexed(blob);
    const [x, y, width, height] = crop;
    if (x < 0 || y < 0 || x + width > tile.width || y + height > tile.height)
      throw new Error('Invalid template work area.');
    const indices = new Uint8Array(width * height);
    for (let row = 0; row < height; row++) {
      const start = (y + row) * tile.width + x;
      indices.set(tile.indices.subarray(start, start + width), row * width);
    }
    return encodeIndexed({ width, height, data: tile.data, indices });
  }
  const bitmap = await decodeChunk(blob, crop);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  try {
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    return await canvas.convertToBlob({ type: 'image/png' });
  } finally {
    bitmap.close();
    canvas.width = 0;
  }
}

// The tile index owns immutable chunk identities. Share compressed reads only
// while the independent surface is alive, including simultaneous first reads.
const sources = new WeakMap();

export async function readChunk(db, tile, chunk) {
  if (!tile.visible) return loadChunk(db, chunk);
  let pending = sources.get(chunk);
  if (!pending) {
    pending = loadChunk(db, chunk);
    sources.set(chunk, pending);
  }
  try {
    const blob = await pending;
    if (!blob && sources.get(chunk) === pending) sources.delete(chunk);
    return blob;
  } catch (error) {
    if (sources.get(chunk) === pending) sources.delete(chunk);
    throw error;
  }
}

export function releaseChunks(tile) {
  for (const chunk of tile.chunks) sources.delete(chunk);
}
