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

import { shapeOffsets } from '@/composables/rendering/crosshairShape.js';
import { Template } from '@/models/Template.js';

const HIDE = 1;
const ARM = 2;
const CORNER = 3;
// Pack bytes using the same native order as the ImageData view.
function rgba(bytes) {
  return new Uint32Array(Uint8ClampedArray.from(bytes).buffer)[0];
}

const BORDER = rgba([0, 100, 255, 200]);

// How many neighboring site pixels a crosshair can reach from a dot center.
export function crosshairPadding(settings, chunk) {
  if (!settings?.crosshairEnhancedSize) return 0;
  if (!settings.enhanceWrongColors && !chunk.enhancedColors.length) return 0;
  const step = Template.SHREAD_SIZE;
  return Math.floor((settings.crosshairRadius + Math.floor(step / 2)) / step);
}

export function useEnhancedRendering(settings) {
  function createEnhancement(filters, image, server, coords, patch) {
    const disabled = new Set(filters.disabledColors);
    const enhanced = new Set(filters.enhancedColors);
    const {
      enhanceWrongColors,
      crosshairEnhancedSize,
      crosshairRadius,
      crosshairBorder,
      crosshairOverArt,
      crosshairColor,
    } = settings;
    if (!disabled.size && !enhanced.size && !enhanceWrongColors) return null;

    const { width, height, data } = image;
    // Native samples span a 3×3 cell. Nonstandard composite tiles retain
    // one board sample per subpixel.
    const scale = (Template.TILE_SIZE * Template.SHREAD_SIZE) / server.width;
    const stride = server.stride ?? server.width;
    const offset = server.offset ?? 0;
    const dx = coords.pixelX * Template.SHREAD_SIZE;
    const dy = coords.pixelY * Template.SHREAD_SIZE;
    const radius = crosshairEnhancedSize ? crosshairRadius : 1;
    const offsets =
      settings.crosshairShape && settings.crosshairShape !== 'cross'
        ? shapeOffsets(settings.crosshairShape, radius)
        : null;
    const color = rgba([...crosshairColor.rgb, crosshairColor.alpha]);
    // Keep original transparency intact while neighboring crosshairs overlap.
    const marks = new Uint8Array(width * height);
    let changed = false;

    function place(x, y, style, allowPainted) {
      if (x < 0 || y < 0 || x >= width || y >= height) return;
      const index = y * width + x;
      if (marks[index] || data[index * 4 + 3] !== 0) return;
      if (!allowPainted && !crosshairOverArt) {
        const serverIndex =
          offset + Math.floor((y + dy) / scale) * stride + Math.floor((x + dx) / scale);
        if (server.data[serverIndex * 4 + 3] >= 64) return;
      }
      marks[index] = style;
      changed = true;
    }

    function mark(x, y, key, kind) {
      if (disabled.has(key)) {
        if (x < 0 || y < 0 || x >= width || y >= height) return;
        marks[y * width + x] = HIDE;
        changed = true;
        return;
      }

      const wrong = enhanceWrongColors && kind === 'wrong';
      if (!wrong && (kind !== 'missing' || !enhanced.has(key))) return;
      if (offsets) {
        for (let i = 0; i < offsets.length; i += 2) {
          place(x + offsets[i], y + offsets[i + 1], ARM, wrong);
        }
      } else
        for (let d = 1; d <= radius; d++) {
          place(x - d, y, ARM, wrong);
          place(x + d, y, ARM, wrong);
          place(x, y - d, ARM, wrong);
          place(x, y + d, ARM, wrong);
        }
      if (crosshairBorder) {
        place(x - 1, y - 1, CORNER, false);
        place(x + 1, y - 1, CORNER, false);
        place(x - 1, y + 1, CORNER, false);
        place(x + 1, y + 1, CORNER, false);
      }
    }

    function apply() {
      if (!changed) return false;
      const target = new Uint32Array(data.buffer, data.byteOffset, width * height);
      for (let i = 0; i < marks.length; i++) {
        const style = marks[i];
        if (!style) continue;
        if (style === HIDE) data[i * 4 + 3] = 0;
        else target[i] = style === ARM ? color : BORDER;
      }
      return true;
    }

    function markSample(x, y, key, kind) {
      // Centers just outside the restored rectangle can still reach into
      // it. Replay those arms in the same order as a complete redraw.
      const px = (x - patch.x) * Template.SHREAD_SIZE + 1;
      const py = (y - patch.y) * Template.SHREAD_SIZE + 1;
      if (px < -radius || py < -radius || px >= width + radius || py >= height + radius) return;
      mark(px, py, key, kind);
    }

    return { mark: patch ? markSample : mark, apply };
  }

  return { createEnhancement };
}
