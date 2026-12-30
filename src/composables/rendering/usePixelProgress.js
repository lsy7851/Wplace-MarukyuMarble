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
import { decodeIndexed, densePixels, INDEXED_TILE } from '@/utils/indexedTile.js';
import { expandDots } from '@/workers/templateDots.js';
import { crosshairEdges } from '@/composables/rendering/crosshairEdges.js';
import { createShaderMask } from '@/workers/shaderMask.js';
import { createOverlay } from '@/composables/rendering/overlayPatches.js';

async function samplePixels(blob, isBoard, fullSize = false, prepare) {
  const bitmap = await createImageBitmap(blob);
  try {
    if (prepare && bitmap.width === Template.TILE_SIZE && bitmap.height === Template.TILE_SIZE) {
      const regions = await prepare(bitmap);
      if (regions) return regions;
    }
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

export function sampleBoard(blob, prepare) {
  return samplePixels(blob, true, false, prepare);
}

export function sampleTemplate({ blob }, fullSize = false) {
  if (blob.type === INDEXED_TILE) {
    return decodeIndexed(blob).then(fullSize ? expandDots : densePixels);
  }
  return samplePixels(blob, false, fullSize);
}

// Analyze each original server tile before any disabled colors, crosshairs or
// error markers affect it. Store only one destination per kind and color.
export function usePixelProgress() {
  function createTileProgress() {
    return { required: 0, painted: 0, wrong: 0, missing: 0, colorBreakdown: {} };
  }

  function countPixelProgress(stats, server, image, coords, options) {
    const { disabled, step = Template.SHREAD_SIZE, start = 0, end = image.height } = options;
    const center = Math.floor(step / 2);
    const boardStep = server.width / Template.TILE_SIZE;
    const boardCenter = Math.floor(boardStep / 2);
    const stride = server.stride ?? server.width;
    const offset = server.offset ?? 0;
    const { data: pixels, indices } = image;
    // Look up repeated palette colors by packed RGB. Limit extra entries for
    // photos while still reporting every color in the public breakdown.
    const palette = indices ? [] : new Map();
    let previous = -1,
      entry;

    for (let y = start + center; y < end; y += step) {
      const { errorMap, enhancement } = options.rows?.[y] ?? options;
      const py = coords.pixelY + Math.floor(y / step);
      const gy = py * boardStep + boardCenter;
      if (gy < 0 || gy >= server.height) continue;
      for (let x = center; x < image.width; x += step) {
        const px = coords.pixelX + Math.floor(x / step);
        const gx = px * boardStep + boardCenter;
        if (gx < 0 || gx >= server.width) continue;

        const pos = y * image.width + x;
        const i = (indices ? indices[pos] : pos) * 4;
        if (pixels[i + 3] < 64) continue;
        const r = pixels[i],
          g = pixels[i + 1],
          b = pixels[i + 2];
        if (r === 222 && g === 250 && b === 206) continue;

        const rgb = (r << 16) | (g << 8) | b;
        if (rgb !== previous) {
          previous = rgb;
          entry = indices ? palette[i >> 2] : palette.get(rgb);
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
            if (indices) palette[i >> 2] = entry;
            else if (palette.size < 128) palette.set(rgb, entry);
          }
        }
        const { key, color } = entry;
        const j = (offset + gy * stride + gx) * 4;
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
    { current = () => true, sample, yieldToMain = false, effects, board } = {}
  ) {
    board ??= await sampleBoard(blob);
    const progress = new Map();
    const edges = [];
    const shader = effects?.shader;
    const overlay = effects && (shader ? createShaderMask : createOverlay)(effects, chunks.length);
    for (const chunk of chunks) {
      if (!current()) return;
      const { id, coords } = chunk;
      const server = board instanceof Map ? board.get(chunk) : board;
      const { image, patches, count } = sample
        ? await sample(chunk, server)
        : { image: await sampleTemplate(chunk, !!effects && !shader) };
      if (!current()) return;
      const stats = progress.get(id) ?? createTileProgress();
      progress.set(id, stats);
      // Cropped patches are painted separately from the complete 1× sample.
      // An empty list needs new statistics but no texture update.
      const step = overlay && !shader && !patches ? Template.SHREAD_SIZE : 1;
      const edge = crosshairEdges(effects, chunk, image, server, step);
      if (edge) edges.push(edge);
      const options = { step, ...overlay?.prepare(chunk, image, server, patches) };
      if (count) {
        count(stats, options);
        options.apply?.();
        continue;
      }
      // Run an uninterrupted scan in the worker. The page fallback still
      // yields every few milliseconds, on whole dot boundaries.
      const rows = yieldToMain ? 32 * step : image.height;
      let since = performance.now();
      for (let start = 0; start < image.height; start += rows) {
        if (!current()) return;
        options.start = start;
        options.end = Math.min(start + rows, image.height);
        countPixelProgress(stats, server, image, coords, options);
        if (yieldToMain && performance.now() - since > 6) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          since = performance.now();
        }
      }
      options.apply?.();
    }
    if (current()) return { progress, patches: overlay?.finish(), edges };
  }

  return { createTileProgress, countPixelProgress, measureTile };
}
