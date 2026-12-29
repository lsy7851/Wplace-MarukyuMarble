// SPDX-License-Identifier: MPL-2.0
import { Template } from '@/models/Template.js';
import { filterDots } from '@/composables/rendering/templateFilter.js';
import { compactDots, indexColors } from '@/workers/templateDots.js';
import { unpackTexture } from '@/workers/textureCache.js';

async function decode(blob) {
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

// The archive is unchanged. Prove that no subpixel would be lost on every
// decode. Compose overlapping dots before minification, in library order.
async function prepare(chunks) {
  const size = Template.TILE_SIZE;
  const stack = chunks.length > 1 && new OffscreenCanvas(size, size);
  const merged = stack && stack.getContext('2d', { willReadFrequently: true });
  for (const { blob, coords, disabledColors } of chunks) {
    const dots = await decode(blob);
    if (!dots) return;
    if (!stack) return dots;
    filterDots(dots, disabledColors, 1);
    const layer = new OffscreenCanvas(dots.width, dots.height);
    layer.getContext('2d').putImageData(dots, 0, 0);
    merged.drawImage(layer, coords.pixelX, coords.pixelY);
    layer.width = 0;
  }
  return merged.getImageData(0, 0, size, size);
}

self.onmessage = async ({ data: chunks }) => {
  try {
    const { texture, coords } = chunks[0];
    const cached = texture
      ? await unpackTexture(texture, coords).catch(() => undefined)
      : undefined;
    const dots = cached ?? (await prepare(chunks));
    if (dots) {
      // Index after compositing, including alpha. More than 256 distinct
      // RGBA values keep the original image, without quantization.
      const { width, height, data, indices } = cached ?? indexColors(dots, 0);
      const transfers = [data.buffer];
      if (indices) transfers.push(indices.buffer);
      let original;
      if (chunks.length === 1 && chunks[0].disabledColors.length) {
        if (indices) {
          original = data.slice();
          transfers.push(original.buffer);
          filterDots({ width: data.length / 4, height: 1, data }, chunks[0].disabledColors, 1);
        } else filterDots(dots, chunks[0].disabledColors, 1);
      }
      self.postMessage({ width, height, data, indices, original, cached: !!cached }, transfers);
      return;
    }
  } catch {
    // Some hosts restrict worker decoding. Use the independent canvas path.
  }
  self.postMessage(null);
};
