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

// The scratch image holds whole rows of dots. Flush it synchronously before
// reuse. Color counts and checkerboard parity always refer to the full tile.
export function drawTemplatePixels({ width, height, data }, dots, step, write) {
  const input = new Uint32Array(data.buffer, data.byteOffset, width * height);
  const output = new Uint32Array(dots.data.buffer, dots.data.byteOffset, dots.width * dots.height);
  const colors = new Map();
  const center = Math.floor(step / 2);
  let exact = true;
  let transparentPixelCount = 0;
  for (let y = 0; y < height; y++) {
    const top = (y * step) % dots.height;
    const row = (top + center) * dots.width + center;
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      const i = index * 4;
      const alpha = data[i + 3];
      // Partial alpha can round during the PNG round trip.
      if (alpha !== 255 && alpha !== 0) exact = false;
      if (alpha < 64) {
        transparentPixelCount++;
        continue;
      }
      const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      const left = x * step;
      // Skirk's #deface guide counts as valid, but is never a paint target.
      if (rgb === 0xdeface) {
        exact = false;
        for (let dy = 0; dy < step; dy++) {
          for (let dx = (left + y * step + dy) & 1; dx < step; dx += 2) {
            dots.data[((top + dy) * dots.width + left + dx) * 4 + 3] = 32;
          }
        }
        continue;
      }
      colors.set(rgb, (colors.get(rgb) ?? 0) + 1);
      // Copy all four bytes without assuming a particular CPU byte order.
      output[row + left] = input[index];
    }
    if (top + step === dots.height || y + 1 === height) {
      write?.(dots, y * step - top);
      if (y + 1 < height) output.fill(0);
    }
  }
  return { colors, transparentPixelCount, validPixelCount: width * height - transparentPixelCount, exact };
}

// The library stores comma-separated RGB keys in first-occurrence order.
export function mergeTileStats(stats, { colors, transparentPixelCount, validPixelCount }) {
  stats.transparentPixelCount += transparentPixelCount;
  stats.validPixelCount += validPixelCount;
  mergePalette(stats.colorPalette, colors);
}

export function mergePalette(palette, colors) {
  for (const [rgb, count] of colors) {
    const key = `${rgb >>> 16},${(rgb >>> 8) & 255},${rgb & 255}`;
    palette[key] = (palette[key] ?? 0) + count;
  }
}
