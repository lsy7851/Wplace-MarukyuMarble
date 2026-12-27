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

const MISSING = 1;
const WRONG = 2;
const CORRECT = 3;

export function useErrorMap(settings) {
  function createErrorMap() {
    if (!settings.errorMapEnabled || (!settings.showCorrectPixels && !settings.showWrongPixels)) {
      return null;
    }
    const { showCorrectPixels, showWrongPixels, showUnpaintedAsWrong } = settings;
    const size = Template.TILE_SIZE;
    const step = Template.SHREAD_SIZE;
    const center = Math.floor(step / 2);
    // One byte per site pixel, independent of the number of overlapping layers.
    const marks = new Uint8Array(size * size);

    function mark(x, y, kind) {
      let value;
      if (kind === 'painted' && showCorrectPixels) value = CORRECT;
      else if (kind === 'wrong' && showWrongPixels) value = WRONG;
      else if (kind === 'missing' && showWrongPixels && showUnpaintedAsWrong) value = MISSING;
      else return;
      const index = y * size + x;
      // Correct marks are drawn last in the original map.
      marks[index] = Math.max(marks[index], value);
    }

    function draw(ctx) {
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < marks.length; i++) {
        const value = marks[i];
        if (!value) continue;
        const x = (i % size) * step;
        const y = Math.floor(i / size) * step;
        ctx.fillStyle = value === CORRECT ? 'rgba(0, 128, 0, 0.6)' : 'rgba(255, 0, 0, 0.8)';
        if (value === MISSING) ctx.fillRect(x + center, y + center, 1, 1);
        else ctx.fillRect(x, y, step, step);
      }
      ctx.restore();
    }

    // Transfer one sample per site pixel and nearest-neighbour scale it when
    // displaying. Only the optional one-subpixel missing mark needs full size.
    function rasterize() {
      const stride = showUnpaintedAsWrong && marks.includes(MISSING) ? step : 1;
      const width = size * stride;
      const image = new ImageData(width, width);
      const pixels = new Uint32Array(image.data.buffer);
      const correct = new Uint32Array(Uint8Array.of(0, 128, 0, 153).buffer)[0];
      const wrong = new Uint32Array(Uint8Array.of(255, 0, 0, 204).buffer)[0];
      for (let i = 0; i < marks.length; i++) {
        const value = marks[i];
        if (!value) continue;
        const color = value === CORRECT ? correct : wrong;
        if (stride === 1) {
          pixels[i] = color;
          continue;
        }
        const start = ((i % size) + Math.floor(i / size) * width) * step;
        if (value === MISSING) pixels[start + center * (width + 1)] = color;
        else {
          for (let row = start; row < start + step * width; row += width) {
            pixels.fill(color, row, row + step);
          }
        }
      }
      return { image, x: 0, y: 0, scale: step / stride };
    }

    return { mark, draw, rasterize };
  }

  return { createErrorMap };
}
