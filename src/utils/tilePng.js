// SPDX-License-Identifier: MPL-2.0
import { compactDots, expandDots } from '@/workers/templateDots.js';
import { decodeIndexed, encodeIndexed, indexTile, INDEXED_TILE } from '@/utils/indexedTile.js';

// Inspect all nine subpixels before replacing an imported PNG with center dots.
export async function readDots(blob) {
  const bitmap = await createImageBitmap(blob);
  const { width, height } = bitmap;
  const canvas = new OffscreenCanvas(width, height);
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0);
    return compactDots(ctx.getImageData(0, 0, width, height));
  } finally {
    bitmap.close();
    canvas.width = 0;
  }
}

// For a preview and color counts, sample the exact center of each 3×3
// group. This operation never changes the underlying PNG or its extra marks.
export async function pngCenters(blob, width, height) {
  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(width, height);
  try {
    if (bitmap.width !== width * 3 || bitmap.height !== height * 3)
      throw new Error('Invalid PNG size');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bitmap, 0, 0, width, height);
    return ctx.getImageData(0, 0, width, height);
  } finally {
    bitmap.close();
    canvas.width = 0;
  }
}

// A compatibility export uses traditional 3x PNGs. Original PNGs pass
// through untouched, including guide/checkerboard and noncentral pixels.
export async function toPng(blob) {
  if (blob.type !== INDEXED_TILE) return blob;
  const dots = expandDots(await decodeIndexed(blob));
  const canvas = new OffscreenCanvas(dots.width, dots.height);
  try {
    canvas.getContext('2d').putImageData(dots, 0, 0);
    return await canvas.convertToBlob({ type: 'image/png' });
  } finally {
    canvas.width = 0;
  }
}

// Conversion is confined to the exported copy. Do not migrate a working
// library in-place, or spend a canvas decode to save a handful of bytes.
export async function compactPng(blob) {
  if (blob.type === INDEXED_TILE || blob.size < 512) return blob;
  const dots = await readDots(blob);
  const tile = dots && indexTile(dots);
  if (!tile) return blob;
  const packed = await encodeIndexed(tile);
  return packed.size + 3 < blob.size ? packed : blob;
}
