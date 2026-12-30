// SPDX-License-Identifier: MPL-2.0

import { styleDots } from '@/composables/rendering/displayDots.js';
import { Template } from '@/models/Template.js';
import { useErrorMap } from '@/composables/rendering/useErrorMap.js';
import {
  crosshairPadding,
  useEnhancedRendering,
} from '@/composables/rendering/useEnhancedRendering.js';

// A tile is painted in library order with diagnostics last. Each patch is
// transparent outside the extension's marks. Never put board pixels in it.
export function createOverlay(effects, chunkCount) {
  const patches = [];
  const step = Template.SHREAD_SIZE;
  const single = chunkCount === 1;
  const { createErrorMap } = useErrorMap(effects);
  const { createEnhancement } = useEnhancedRendering(effects);
  // Overlaps share one error map so correct pixels always win. A single
  // layer can restore each affected rectangle by itself.
  const shared = single ? null : createErrorMap();
  return {
    prepare(chunk, original, server, regions) {
      if (regions?.length === 0) return;
      const rows = regions && new Array(original.height);
      const pad = crosshairPadding(effects, chunk);
      const painters = (regions ?? [undefined]).map((patch) => {
        const image = patch?.image ?? original;
        const pixelX = chunk.coords.pixelX + (patch?.x ?? 0);
        const pixelY = chunk.coords.pixelY + (patch?.y ?? 0);
        const coords = { pixelX, pixelY };
        const errorMap = single
          ? createErrorMap({ ...coords, width: image.width / step, height: image.height / step })
          : shared;
        const enhancement = createEnhancement(chunk, image, server, coords, patch);
        const painter = { enhancement, errorMap };
        if (rows) {
          // The worker leaves room for arms originating outside each band.
          rows.fill(painter, Math.max(0, patch.y - pad), patch.y + image.height / step + pad);
        }
        const base = { image, x: pixelX * step, y: pixelY * step, scale: 1, partial: single };
        return { painter, base };
      });
      return {
        ...(rows ? { rows } : painters[0].painter),
        disabled: painters[0].painter.errorMap && new Set(chunk.disabledColors),
        apply() {
          for (const { painter, base } of painters) {
            painter.enhancement?.apply();
            styleDots(base.image, chunk.display);
            patches.push(base);
            if (single && painter.errorMap) patches.push(painter.errorMap.rasterize());
          }
        },
      };
    },
    finish() {
      if (shared) patches.push(shared.rasterize());
      return patches;
    },
  };
}

export function paintPatches(canvas, patches) {
  if (!patches.length) return;
  const ctx = canvas.getContext('2d');
  // A partial patch starts with the restored dots. putImageData replaces
  // old arms and error pixels, including places that are now transparent.
  if (!patches[0]?.partial) ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  let empty = true;
  for (const { image, x, y, scale, partial } of patches) {
    if (partial || (empty && scale === 1)) {
      ctx.putImageData(image, x, y);
    } else {
      // putImageData replaces transparent pixels. Later patches must blend
      // over the existing dots and any lower template in library order.
      const layer = new OffscreenCanvas(image.width, image.height);
      layer.getContext('2d').putImageData(image, 0, 0);
      ctx.drawImage(layer, x, y, image.width * scale, image.height * scale);
    }
    empty = false;
  }
}
