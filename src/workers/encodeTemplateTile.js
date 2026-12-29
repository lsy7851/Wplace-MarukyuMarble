// SPDX-License-Identifier: MPL-2.0
import { drawTemplatePixels } from '@/workers/templatePixels.js';
import { indexColors } from '@/workers/templateDots.js';
import { MIN_TEXTURE_PIXELS, packTexture } from '@/workers/textureCache.js';

// Each call owns the source pixels and one output surface. The worker and
// local fallback use the same PNG encoder and WebGL cache eligibility rules.
export async function encodeTemplateTile({ image, step, prepareTexture }) {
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
    const texture = prepareTexture && stats.exact
      ? packTexture(indexColors(image, MIN_TEXTURE_PIXELS))
      : undefined;
    const blob = await output.convertToBlob({ type: 'image/png' });
    return { blob, texture, stats };
  } finally {
    output.width = 0;
  }
}
