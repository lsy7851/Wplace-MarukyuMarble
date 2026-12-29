/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * Original work Copyright (c) SwingTheVine
 * Derived from works by Hao-1337 and pixelkat5
 * Modified work Copyright (c) Seris0
 * Modified work Copyright (c) 2025 lsy7851 and Marukyu Marble Contributors
 */

import { Template } from '@/models/Template.js';
import { drawTemplatePixels, mergeTileStats } from '@/workers/templatePixels.js';
import { indexColors } from '@/workers/templateDots.js';
import { MAX_TEXTURES, MIN_TEXTURE_PIXELS, packTexture } from '@/workers/textureCache.js';

async function decodeImage(file) {
  try {
    return await createImageBitmap(file);
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

// Keep only a small, locally generated preview in the library metadata.
export function makeThumbnail(image) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 128 / Math.max(image.width, image.height));
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

export function useImageProcessing() {
  async function createTemplateTiles(file, coords, { onProgress, prepareTextures } = {}) {
    if (!Template.validateCoordinates(...coords)) throw new Error('Invalid template coordinates');
    const bitmap = await decodeImage(file);
    try {
      const { width, height } = bitmap;
      const stats = {
        imageWidth: width,
        imageHeight: height,
        pixelCount: width * height,
        validPixelCount: 0,
        transparentPixelCount: 0,
        colorPalette: {},
        thumbnail: makeThumbnail(bitmap),
      };
      const chunks = new Map();
      const textures = prepareTextures ? new Map() : undefined;
      const size = Template.TILE_SIZE;
      const step = Template.SHREAD_SIZE;
      const count = Math.ceil((coords[2] + width) / size) * Math.ceil((coords[3] + height) / size);
      // Process at most one Wplace tile of source data at a time.
      const source = new OffscreenCanvas(Math.min(size, width), Math.min(size, height));
      const input = source.getContext('2d', { willReadFrequently: true });
      const output = new OffscreenCanvas(1, 1);
      const target = output.getContext('2d');
      for (const region of Template.regions(coords, width, height)) {
        const { key, x, y, width: w, height: h } = region;
        if (region.tileX > 2047 || region.tileY > 2047) {
          throw new Error('The image extends beyond the edge of the map.');
        }
        input.clearRect(0, 0, w, h);
        input.drawImage(bitmap, x, y, w, h, 0, 0, w, h);
        output.width = w * step;
        output.height = h * step;
        const image = input.getImageData(0, 0, w, h);
        const dots = target.createImageData(output.width, output.height);
        const tileStats = drawTemplatePixels(image, dots, step);
        target.putImageData(dots, 0, 0);
        mergeTileStats(stats, tileStats);
        if (tileStats.exact && textures && textures.size < MAX_TEXTURES) {
          const texture = packTexture(indexColors(image, MIN_TEXTURE_PIXELS));
          if (texture) textures.set(key, texture);
        }
        chunks.set(key, await output.convertToBlob({ type: 'image/png' }));
        onProgress?.(Math.round((100 * chunks.size) / count));
      }
      return { tiles: chunks, textures, ...stats };
    } finally {
      bitmap.close?.();
    }
  }

  return { createTemplateTiles };
}
