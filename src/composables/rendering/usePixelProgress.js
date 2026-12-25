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

// Analyze each original server tile before any disabled colors, crosshairs or
// error markers affect it. Store only one destination per kind and color.
export function usePixelProgress() {
  function createTileProgress() {
    return { required: 0, painted: 0, wrong: 0, missing: 0, colorBreakdown: {} };
  }

  function countPixelProgress(stats, server, bitmap, coords, errorMap) {
    const step = Template.SHREAD_SIZE;
    const center = Math.floor(step / 2);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

    for (let y = center; y < canvas.height; y += step) {
      const gy = coords.pixelY * step + y;
      if (gy < 0 || gy >= server.height) continue;
      for (let x = center; x < canvas.width; x += step) {
        const gx = coords.pixelX * step + x;
        if (gx < 0 || gx >= server.width) continue;

        const i = (y * canvas.width + x) * 4;
        if (pixels[i + 3] < 64) continue;
        const r = pixels[i],
          g = pixels[i + 1],
          b = pixels[i + 2];
        if (r === 222 && g === 250 && b === 206) continue;

        const key = [r, g, b].join(',');
        const color = (stats.colorBreakdown[key] ??= {
          required: 0,
          painted: 0,
          wrong: 0,
          missing: 0,
          firstWrongPixel: null,
          firstMissingPixel: null,
        });
        const j = (gy * server.width + gx) * 4;
        const px = Math.floor(gx / step);
        const py = Math.floor(gy / step);
        let kind;
        if (server.data[j + 3] < 64) {
          kind = 'missing';
          color.firstMissingPixel ??= [px, py];
        } else if (server.data[j] === r && server.data[j + 1] === g && server.data[j + 2] === b) {
          kind = 'painted';
        } else {
          kind = 'wrong';
          color.firstWrongPixel ??= [px, py];
        }

        stats.required++;
        stats[kind]++;
        color.required++;
        color[kind]++;
        errorMap?.mark(px, py, key, kind);
      }
    }
  }

  return { createTileProgress, countPixelProgress };
}
