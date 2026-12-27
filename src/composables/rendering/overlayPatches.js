// SPDX-License-Identifier: MPL-2.0

import { Template } from '@/models/Template.js';

// A tile is painted in library order with diagnostics last. Each patch is
// transparent outside the extension's marks. Never put board pixels in it.
export function createOverlay() {
  const patches = [];
  const step = Template.SHREAD_SIZE;
  return {
    needsDots: () => true,
    add({ coords }, image, enhancement) {
      enhancement?.apply();
      patches.push({ image, x: coords.pixelX * step, y: coords.pixelY * step, scale: 1 });
    },
    finish(errorMap) {
      if (errorMap) patches.push(errorMap.rasterize());
      return patches;
    },
  };
}

export function paintPatches(canvas, patches) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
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
