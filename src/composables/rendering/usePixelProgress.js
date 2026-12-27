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

async function samplePixels(blob, isBoard, fullSize = false) {
  const bitmap = await createImageBitmap(blob);
  try {
    const divisor = fullSize ? 1 : Template.SHREAD_SIZE;
    const width = isBoard ? Template.TILE_SIZE : bitmap.width / divisor;
    const height = isBoard ? Template.TILE_SIZE : bitmap.height / divisor;
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    // Nearest-neighbour downsampling selects the centre of each 3×3 dot.
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bitmap, 0, 0, width, height);
    return ctx.getImageData(0, 0, width, height);
  } finally {
    bitmap.close();
  }
}

export function sampleTemplate({ blob }, fullSize = false) {
  return samplePixels(blob, false, fullSize);
}

// Analyze each original server tile before any disabled colors, crosshairs or
// error markers affect it. Store only one destination per kind and color.
export function usePixelProgress() {
  function createTileProgress() {
    return { required: 0, painted: 0, wrong: 0, missing: 0, colorBreakdown: {} };
  }

  function countPixelProgress(stats, server, image, coords, options) {
    const {
      errorMap,
      enhancement,
      disabled,
      step = Template.SHREAD_SIZE,
      start = 0,
      end = image.height,
    } = options;
    const center = Math.floor(step / 2);
    const boardStep = server.width / Template.TILE_SIZE;
    const boardCenter = Math.floor(boardStep / 2);
    const pixels = image.data;
    // Look up repeated palette colors by packed RGB. Limit extra entries for
    // photos while still reporting every color in the public breakdown.
    const palette = new Map();
    let previous = -1,
      entry;

    for (let y = start + center; y < end; y += step) {
      const py = coords.pixelY + Math.floor(y / step);
      const gy = py * boardStep + boardCenter;
      if (gy < 0 || gy >= server.height) continue;
      for (let x = center; x < image.width; x += step) {
        const px = coords.pixelX + Math.floor(x / step);
        const gx = px * boardStep + boardCenter;
        if (gx < 0 || gx >= server.width) continue;

        const i = (y * image.width + x) * 4;
        if (pixels[i + 3] < 64) continue;
        const r = pixels[i],
          g = pixels[i + 1],
          b = pixels[i + 2];
        if (r === 222 && g === 250 && b === 206) continue;

        const rgb = (r << 16) | (g << 8) | b;
        if (rgb !== previous) {
          previous = rgb;
          entry = palette.get(rgb);
          if (!entry) {
            const key = `${r},${g},${b}`;
            const color = (stats.colorBreakdown[key] ??= {
              required: 0,
              painted: 0,
              wrong: 0,
              missing: 0,
              firstWrongPixel: null,
              firstMissingPixel: null,
            });
            entry = { key, color };
            if (palette.size < 128) palette.set(rgb, entry);
          }
        }
        const { key, color } = entry;
        const j = (gy * server.width + gx) * 4;
        let kind;
        if (server.data[j + 3] < 64) {
          kind = 'missing';
          stats.missing++;
          color.missing++;
          color.firstMissingPixel ??= [px, py];
        } else if (server.data[j] === r && server.data[j + 1] === g && server.data[j + 2] === b) {
          kind = 'painted';
          stats.painted++;
          color.painted++;
        } else {
          kind = 'wrong';
          stats.wrong++;
          color.wrong++;
          color.firstWrongPixel ??= [px, py];
        }

        stats.required++;
        color.required++;
        if (errorMap && !disabled.has(key)) errorMap.mark(px, py, kind);
        enhancement?.mark(x, y, key, kind);
      }
    }
  }

  // Independent layers share no pixels with the board. Read each original
  // chunk separately so even completely covered templates keep their stats.
  async function measureTile(
    blob,
    chunks,
    { current = () => true, sample = sampleTemplate, yieldToMain = false } = {}
  ) {
    const server = await samplePixels(blob, true);
    const progress = new Map();
    for (const chunk of chunks) {
      if (!current()) return;
      const { id, coords } = chunk;
      const image = await sample(chunk);
      const stats = progress.get(id) ?? createTileProgress();
      progress.set(id, stats);
      if (!yieldToMain) {
        countPixelProgress(stats, server, image, coords, { step: 1 });
        continue;
      }
      // Yield during large scans so input and MapLibre frames can run.
      let since = performance.now();
      for (let start = 0; start < image.height; start += 32) {
        if (!current()) return;
        countPixelProgress(stats, server, image, coords, {
          step: 1,
          start,
          end: Math.min(start + 32, image.height),
        });
        if (performance.now() - since > 6) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          since = performance.now();
        }
      }
    }
    return current() ? progress : undefined;
  }

  return { createTileProgress, countPixelProgress, measureTile };
}
