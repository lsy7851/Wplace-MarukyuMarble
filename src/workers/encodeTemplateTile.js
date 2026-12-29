// SPDX-License-Identifier: MPL-2.0
import { drawTemplatePixels } from '@/workers/templatePixels.js';
import { indexColors } from '@/workers/templateDots.js';
import { MIN_TEXTURE_PIXELS, packTexture } from '@/workers/textureCache.js';

// Each call owns the source pixels and one output surface. The worker and
// local fallback use the same PNG encoder and WebGL cache eligibility rules.
export async function encodeTemplateTile({ image, step, prepareTexture }) {
  const output = new OffscreenCanvas(image.width * step, image.height * step);
  try {
    const target = output.getContext('2d');
    const dots = target.createImageData(output.width, output.height);
    const stats = drawTemplatePixels(image, dots, step);
    target.putImageData(dots, 0, 0);
    const texture = prepareTexture && stats.exact
      ? packTexture(indexColors(image, MIN_TEXTURE_PIXELS))
      : undefined;
    const blob = await output.convertToBlob({ type: 'image/png' });
    return { blob, texture, stats };
  } finally {
    output.width = 0;
  }
}
