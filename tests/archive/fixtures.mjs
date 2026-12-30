// SPDX-License-Identifier: MPL-2.0
import { paintColors } from '../../src/utils/colorPalette.js';

// Reproducible workloads independent of live tiles, saved templates and the network.
export const scenarios = [
  { name: 'icon', width: 32, height: 32, pattern: 'art' },
  { name: 'corners', width: 100, height: 200, pattern: 'art', origin: [950, 900] },
  { name: 'stickers', width: 64, height: 64, pattern: 'art', count: 16 },
  { name: 'sparse', width: 1000, height: 1000, pattern: 'sparse' },
  { name: 'poster', width: 1000, height: 1000, pattern: 'art' },
  { name: 'dither', width: 1000, height: 1000, pattern: 'dither' },
  { name: 'noise', width: 1000, height: 1000, pattern: 'noise' },
  { name: '530-colors', width: 256, height: 256, pattern: 'overflow' },
  { name: 'guides', width: 100, height: 200, pattern: 'guides' },
];

export function fixture({ width, height, pattern }, seed = 1) {
  const palette = [[0, 0, 0, 0], ...paintColors.map(({ rgb }) => [...rgb, 255])];
  const data = new Uint8ClampedArray(width * height * 4);
  const packed = new Uint32Array(data.buffer);
  const table = new Uint32Array(Uint8Array.from(palette.flat()).buffer);
  let state = seed;
  function random() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return state >>> 0;
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (pattern === 'overflow') {
        const n = i % 530;
        data.set([n & 255, n >> 8, 123, 255], i * 4);
      } else if (pattern === 'guides') {
        data.set(i % 11 === 0 ? [222, 250, 206, 255] : [100, 76, 10, 128], i * 4);
      } else if (pattern === 'noise') {
        packed[i] = table[random() % table.length];
      } else if (pattern === 'dither') {
        const band = Math.floor((x + 2 * y) / 63);
        packed[i] = table[(band + (random() % 5) + ((x ^ y) & 1)) % table.length];
      } else if (pattern === 'sparse') {
        if (x % 173 < 17 && y % 149 < 27) packed[i] = table[random() % table.length];
      } else {
        // Curved borders, solid regions, transparency and fine details.
        const dx = x - width / 2;
        const dy = y - height / 2;
        const r = Math.hypot(dx, dy);
        const band = Math.floor((r + Math.sin(x / 8) * 5) / 11);
        let k = 1 + ((band * 7 + Math.floor(y / 37) + seed) % (table.length - 1));
        if (r > 0.47 * Math.min(width, height)) k = 0;
        else if (random() % 103 === 0) k = random() % table.length;
        packed[i] = table[k];
      }
    }
  }
  return { data, width, height };
}

export function sliceRegion(image, { x, y, width, height }) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) {
    const from = ((row + y) * image.width + x) * 4;
    data.set(image.data.subarray(from, from + width * 4), row * width * 4);
  }
  return { data, width, height };
}
