// SPDX-License-Identifier: MPL-2.0
import { applyImportColors } from '@/utils/templateImportColors.js';
import { drawTemplatePixels } from '@/workers/templatePixels.js';
import { packTexture } from '@/workers/textureCache.js';
import { encodeIndexed, indexedStats, indexTile } from '@/utils/indexedTile.js';

// Encode a regular tile directly from the source before allocating a 3×
// canvas. The optional texture cache and the archive see the same palette.
export async function encodeTemplateTile({ image, step, prepareTexture, colorMode }) {
  applyImportColors(image.data, colorMode);
  const indexed = step === 3 && indexTile(image);
  if (indexed) {
    const stats = indexedStats(indexed);
    const texture = prepareTexture ? packTexture(indexed) : undefined;
    return { blob: await encodeIndexed(indexed), texture, stats };
  }

  // Partial alpha, special guide cells and large palettes need the original PNG.
  const output = new OffscreenCanvas(image.width * step, image.height * step);
  try {
    // PNG encoding reads every output pixel back. Request a read-optimized surface.
    const target = output.getContext('2d', { willReadFrequently: true });
    // At 1000 source pixels wide, 64 rows need 2.2 MiB of scratch space.
    // putImageData clips the last partial strip to the canvas.
    const dots = target.createImageData(output.width, Math.min(64, image.height) * step);
    const stats = drawTemplatePixels(image, dots, step, (strip, y) =>
      target.putImageData(strip, 0, y)
    );
    const blob = await output.convertToBlob({ type: 'image/png' });
    return { blob, stats };
  } finally {
    output.width = 0;
  }
}
