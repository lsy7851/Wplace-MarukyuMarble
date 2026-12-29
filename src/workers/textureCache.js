// SPDX-License-Identifier: MPL-2.0

// Cache only lossless single-chunk samples. Keeping the palette unfiltered
// allows a visibility edit to reuse the same bytes and preserves progress.
export const MAX_TEXTURES = 32;
// Small uploads took as long to persist and read back as to decode directly.
export const MIN_TEXTURE_PIXELS = 500 * 500;

export function packTexture({ width, height, data, original, indices }) {
  if (!indices || indices.length < MIN_TEXTURE_PIXELS || indices.length !== width * height) return;
  return { version: 1, width, height, blob: new Blob([indices, original ?? data]) };
}

export async function unpackTexture(record, coords) {
  if (record?.version !== 1) return;
  const { width, height, blob } = record;
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width + coords.pixelX > 1000 ||
    height + coords.pixelY > 1000 ||
    !(blob instanceof Blob)
  )
    return;
  const count = width * height;
  const palette = blob.size - count;
  if (count < MIN_TEXTURE_PIXELS || palette < 4 || palette > 1024 || palette % 4) return;
  const bytes = await blob.arrayBuffer();
  const indices = new Uint8Array(bytes, 0, count);
  for (let i = 0; i < count; i++) if (indices[i] * 4 >= palette) return;
  return { width, height, indices, data: new Uint8ClampedArray(bytes.slice(count)) };
}
