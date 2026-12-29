// SPDX-License-Identifier: MPL-2.0

// The tile index owns immutable chunk identities. Share compressed reads only
// while the independent surface is alive, including simultaneous first reads.
const sources = new WeakMap();

export async function readChunk(db, tile, chunk) {
  if (!tile.visible) return db.loadTile(chunk.id, chunk.key);
  let pending = sources.get(chunk);
  if (!pending) {
    pending = db.loadTile(chunk.id, chunk.key);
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
