// SPDX-License-Identifier: MPL-2.0

import { styleDots } from '@/composables/rendering/displayDots.js';
import { Template } from '@/models/Template.js';

// Filter each original chunk before stacking it. Erasing from a finished tile
// would also erase visible dots in templates underneath this one.
export function filteredChunk(bitmap, colors, display) {
  if (!colors.length && !display) return bitmap;
  const { width, height } = bitmap;
  const layer = new OffscreenCanvas(width, height);
  const ctx = layer.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0);
  const image = ctx.getImageData(0, 0, width, height);
  filterDots(image, colors, Template.SHREAD_SIZE);
  styleDots(image, display);
  ctx.putImageData(image, 0, 0);
  return layer;
}

export function filterDots({ data, width, height }, colors, step) {
  if (!colors.length) return;
  const disabled = new Set(
    colors.map((key) => {
      const [r, g, b] = key.split(',').map(Number);
      return (r << 16) | (g << 8) | b;
    })
  );
  const center = Math.floor(step / 2);
  for (let y = center; y < height; y += step) {
    for (let x = center; x < width; x += step) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 64) continue;
      const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      if (rgb !== 0xdeface && disabled.has(rgb)) data[i + 3] = 0;
    }
  }
}
