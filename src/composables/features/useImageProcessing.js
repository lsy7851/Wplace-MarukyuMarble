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
import { generateTiles } from '@/composables/features/templateGeneration.js';
import { mergeTileStats } from '@/workers/templatePixels.js';
import { MAX_TEXTURES } from '@/workers/textureCache.js';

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
      const size = Template.TILE_SIZE;
      const columns = Math.ceil((coords[2] + width) / size);
      const rows = Math.ceil((coords[3] + height) / size);
      if (!Template.validateCoordinates(coords[0] + columns - 1, coords[1] + rows - 1, 0, 0)) {
        throw new Error('The image extends beyond the edge of the map.');
      }
      const count = columns * rows;
      const stats = {
        // Any remaining PNGs were already checked by the tile encoder.
        optimizedTiles: true,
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
      const source = new OffscreenCanvas(Math.min(size, width), Math.min(size, height));
      const input = source.getContext('2d', { willReadFrequently: true });
      function read({ x, y, width: w, height: h }) {
        input.clearRect(0, 0, w, h);
        input.drawImage(bitmap, x, y, w, h, 0, 0, w, h);
        const { data } = input.getImageData(0, 0, w, h);
        return {
          image: { data, width: w, height: h },
          step: Template.SHREAD_SIZE,
          prepareTexture: !!textures && textures.size < MAX_TEXTURES,
        };
      }

      const regions = Template.regions(coords, width, height);
      for await (const tile of generateTiles(regions, read, stats.pixelCount, count)) {
        chunks.set(tile.key, tile.blob);
        mergeTileStats(stats, tile.stats);
        // Both workers can finish near the limit. Admit textures in tile order.
        if (tile.texture && textures && textures.size < MAX_TEXTURES) {
          textures.set(tile.key, tile.texture);
        }
        onProgress?.(Math.round((100 * chunks.size) / count));
      }
      return { tiles: chunks, textures, ...stats };
    } finally {
      bitmap.close?.();
    }
  }

  return { createTemplateTiles };
}
