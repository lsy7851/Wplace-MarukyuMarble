// SPDX-License-Identifier: MPL-2.0
import { Template } from '@/models/Template.js';
import { filterDots } from '@/composables/rendering/templateFilter.js';
import { readDots } from '@/utils/tilePng.js';
import { indexColors } from '@/workers/templateDots.js';
import { unpackTexture } from '@/workers/textureCache.js';
import { decodeIndexed, densePixels, INDEXED_TILE } from '@/utils/indexedTile.js';

// The original PNG path checks noncentral pixels before minification.
// A single indexed tile can go straight to the GPU without a 3× surface.
async function prepare(chunks) {
  const size = Template.TILE_SIZE;
  const stack = chunks.length > 1 && new OffscreenCanvas(size, size);
  const merged = stack && stack.getContext('2d', { willReadFrequently: true });
  for (const { blob, coords, disabledColors } of chunks) {
    const indexed = blob.type === INDEXED_TILE && (await decodeIndexed(blob));
    if (indexed && !stack) return indexed;
    const dots = indexed ? densePixels(indexed) : await readDots(blob);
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
      const { width, height, data, indices } = dots.indices ? dots : indexColors(dots, 0);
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
