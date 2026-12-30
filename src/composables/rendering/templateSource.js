// SPDX-License-Identifier: MPL-2.0

import { decodeIndexed, encodeIndexed, INDEXED_TILE } from '@/utils/indexedTile.js';
import { cropIndexed, decodeChunk } from '@/utils/workArea.js';

async function loadChunk(db, { id, key, crop, clip }) {
  const blob = await db.loadTile(id, key);
  if (!blob || !crop) return blob;
  if (blob.type === INDEXED_TILE) {
    const cropped = cropIndexed(await decodeIndexed(blob), crop, clip);
    if (cropped) return encodeIndexed(cropped);
  }
  const bitmap = await decodeChunk(blob, crop, clip);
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
