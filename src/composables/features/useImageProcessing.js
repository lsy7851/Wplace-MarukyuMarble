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
import { applyImportColors, countImportColors } from '@/utils/templateImportColors.js';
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

// Use the same readback for the preflight and for each independently encoded tile.
// Release the decoded source while the user chooses a color mode and coordinates.
async function withSource(file, maxHeight, use, signal) {
  signal?.throwIfAborted();
  const bitmap = await decodeImage(file);
  let canvas;
  try {
    signal?.throwIfAborted();
    const width = Math.min(Template.TILE_SIZE, bitmap.width);
    const height = Math.min(maxHeight, bitmap.height);
    canvas = new OffscreenCanvas(width, height);
    const input = canvas.getContext('2d', { willReadFrequently: true });
    function readPixels(x, y, w, h) {
      input.clearRect(0, 0, w, h);
      input.drawImage(bitmap, x, y, w, h, 0, 0, w, h);
      return input.getImageData(0, 0, w, h).data;
    }
    return await use(bitmap, readPixels);
  } finally {
    bitmap.close?.();
    if (canvas) canvas.width = 0;
  }
}

// Keep only a small, locally generated preview in the library metadata.
export function makeThumbnail(image, colorMode = 'original') {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 128 / Math.max(image.width, image.height));
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  if (colorMode !== 'original') {
    const preview = ctx.getImageData(0, 0, canvas.width, canvas.height);
    applyImportColors(preview.data, colorMode);
    ctx.putImageData(preview, 0, 0);
  }
  return canvas.toDataURL('image/png');
}

// Inspect every pixel, even when it won't appear in a 128px preview. Read at
// most 1000 × 256 pixels at a time and let the user cancel a large image.
async function inspectTemplateColors(file, { signal } = {}) {
  const rows = 256;
  return withSource(
    file,
    rows,
    async (bitmap, readPixels) => {
      const result = { supportedPixels: 0, unsupportedPixels: 0, hasPartialAlpha: false };
      let deadline = performance.now() + 8;
      for (let y = 0; y < bitmap.height; y += rows) {
        const h = Math.min(rows, bitmap.height - y);
        for (let x = 0; x < bitmap.width; x += Template.TILE_SIZE) {
          if (performance.now() >= deadline) {
            await new Promise((resolve) => setTimeout(resolve, 0));
            signal?.throwIfAborted();
            deadline = performance.now() + 8;
          }
          const w = Math.min(Template.TILE_SIZE, bitmap.width - x);
          const counts = countImportColors(readPixels(x, y, w, h));
          result.supportedPixels += counts.supportedPixels;
          result.unsupportedPixels += counts.unsupportedPixels;
          result.hasPartialAlpha ||= counts.hasPartialAlpha;
        }
      }
      if (result.unsupportedPixels) {
        result.previews = {
          original: makeThumbnail(bitmap),
          nearest: makeThumbnail(bitmap, 'nearest'),
          transparent: makeThumbnail(bitmap, 'transparent'),
        };
      }
      return result;
    },
    signal
  );
}

export function useImageProcessing() {
  async function createTemplateTiles(
    file,
    coords,
    { onProgress, prepareTextures, colorMode = 'original' } = {}
  ) {
    if (!Template.validateCoordinates(...coords)) throw new Error('Invalid template coordinates');
    return withSource(file, Template.TILE_SIZE, async (bitmap, readPixels) => {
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
        thumbnail: makeThumbnail(bitmap, colorMode),
      };
      const chunks = new Map();
      const textures = prepareTextures ? new Map() : undefined;
      function read({ x, y, width: w, height: h }) {
        return {
          image: { data: readPixels(x, y, w, h), width: w, height: h },
          colorMode,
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
    });
  }

  return { inspectTemplateColors, createTemplateTiles };
}
