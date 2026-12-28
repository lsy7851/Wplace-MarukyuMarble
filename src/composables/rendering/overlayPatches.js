// SPDX-License-Identifier: MPL-2.0

import { Template } from '@/models/Template.js';
import { useErrorMap } from '@/composables/rendering/useErrorMap.js';
import { useEnhancedRendering } from '@/composables/rendering/useEnhancedRendering.js';

// A tile is painted in library order with diagnostics last. Each patch is
// transparent outside the extension's marks. Never put board pixels in it.
export function createOverlay(effects, chunkCount) {
  const patches = [];
  const step = Template.SHREAD_SIZE;
  let errorMap;
  return {
    prepare(chunk, original, server, patch) {
      if (patch === null) return;
      const image = patch?.image ?? original;
      const pixelX = chunk.coords.pixelX + (patch?.x ?? 0);
      const pixelY = chunk.coords.pixelY + (patch?.y ?? 0);
      const coords = { pixelX, pixelY };
      // A single layer owns only its rectangle. Multiple layers share one
      // error map so that correct marks always win over wrong marks.
      const area =
        chunkCount === 1
          ? { pixelX, pixelY, width: image.width / step, height: image.height / step }
          : undefined;
      errorMap ??= useErrorMap(effects).createErrorMap(area);
      const enhancement = useEnhancedRendering(effects).createEnhancement(
        chunk,
        image,
        server,
        coords,
        patch
      );
      patches.push({ image, x: pixelX * step, y: pixelY * step, scale: 1, partial: !!area });
      return { enhancement, errorMap, disabled: errorMap && new Set(chunk.disabledColors) };
    },
    finish() {
      if (errorMap) patches.push(errorMap.rasterize());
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
  for (const { image, x, y, scale } of patches) {
    if (empty && scale === 1) {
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
