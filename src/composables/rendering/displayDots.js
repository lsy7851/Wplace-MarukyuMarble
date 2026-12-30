// SPDX-License-Identifier: MPL-2.0
const offsets = {
  square: [
    [-1, -1],
    [0, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
  ],
  plus: [
    [0, -1],
    [-1, 0],
    [1, 0],
    [0, 1],
  ],
  slash: [
    [1, -1],
    [-1, 1],
  ],
  cross: [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
};

export function displayStyle(options, zoom) {
  if (!options) return;
  const shape = zoom < (options.minZoom ?? 0) ? 'dot' : (options.shape ?? 'dot');
  const opacity = options.opacity ?? 100;
  if (shape !== 'dot' || opacity !== 100) return { shape, opacity };
}

// Apply to a disposable 3× display raster after target counting. Neither
// the indexed source nor the original board is ever modified.
export function styleDots({ data, width, height }, style) {
  if (!style) return false;
  const positions = offsets[style.shape];
  const alpha = style.opacity / 100;
  const pixels = new Uint32Array(data.buffer, data.byteOffset, width * height);
  for (let y = 1; y < height; y += 3) {
    for (let x = 1; x < width; x += 3) {
      const i = y * width + x;
      if (data[4 * i + 3] < 64) continue;
      if (alpha !== 1) data[4 * i + 3] = Math.round(data[4 * i + 3] * alpha);
      if (positions) {
        for (const [dx, dy] of positions) {
          const target = i + dy * width + dx;
          if (!data[4 * target + 3]) pixels[target] = pixels[i];
        }
      }
    }
  }
  return true;
}
