// SPDX-License-Identifier: MPL-2.0
import { Template } from '@/models/Template.js';
import { WORLD, mapCoords } from '@/workers/reviewPixels.js';

// MapLibre's pixel hover uses the cell containing a point. The placement
// conversion rounds to grid lines, so snap down explicitly for selection.
export function containingCell({ lng, lat }) {
  const x = Math.floor(((lng + 180) * WORLD) / 360);
  const y = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * WORLD) / 2);
  return { x: ((x % WORLD) + WORLD) % WORLD, y: Math.max(0, Math.min(WORLD - 1, y)) };
}
export async function observedRect(feed, rect) {
  const { x, y, width, height } = rect;
  if (
    ![x, y, width, height].every(Number.isInteger) ||
    x < 0 ||
    y < 0 ||
    width < 1 ||
    height < 1 ||
    x + width > WORLD ||
    y + height > WORLD ||
    width > 4096 ||
    height > 4096 ||
    width * height > 4194304
  )
    throw new Error('Select a smaller rectangle inside the map.');
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  const missing = new Uint8Array(width * height);
  let unseen = 0,
    oldest = Infinity,
    newest = 0;
  try {
    for (const r of Template.regions(mapCoords(x, y), width, height)) {
      const row = feed.get(r.tileX + ',' + r.tileY);
      if (!row) {
        unseen += r.width * r.height;
        for (let j = r.y; j < r.y + r.height; j++)
          missing.fill(1, j * width + r.x, j * width + r.x + r.width);
        continue;
      }
      const bitmap = await createImageBitmap(row.blob);
      try {
        const sx = bitmap.width / 1000,
          sy = bitmap.height / 1000;
        ctx.drawImage(
          bitmap,
          r.pixelX * sx,
          r.pixelY * sy,
          r.width * sx,
          r.height * sy,
          r.x,
          r.y,
          r.width,
          r.height
        );
        oldest = Math.min(oldest, row.at);
        newest = Math.max(newest, row.at);
      } finally {
        bitmap.close();
      }
    }
    if (unseen === width * height) throw new Error('This selection has not been observed yet.');
    return { image: ctx.getImageData(0, 0, width, height), missing, unseen, oldest, newest, x, y };
  } finally {
    canvas.width = 0;
  }
}

export function isolateArt(source, { seed, background, diagonal = false } = {}) {
  const {
    image: { width, height, data },
    missing,
  } = source;
  const packed = new Uint32Array(data.buffer, data.byteOffset, width * height);
  const allowed = (i) => data[i * 4 + 3] >= 64 && packed[i] !== background;
  const visited = seed ? new Uint8Array(width * height) : null;
  let left = width,
    right = -1,
    top = height,
    bottom = -1,
    count = 0,
    boundary = false;
  function take(i) {
    const x = i % width,
      y = Math.floor(i / width);
    left = Math.min(x, left);
    right = Math.max(x, right);
    top = Math.min(y, top);
    bottom = Math.max(y, bottom);
    count++;
  }
  if (seed) {
    const first = seed.y * width + seed.x;
    if (seed.x < 0 || seed.x >= width || seed.y < 0 || seed.y >= height || !allowed(first))
      throw new Error('Pick a painted pixel inside the image.');
    const queue = new Uint32Array(width * height);
    queue[0] = first;
    visited[first] = 1;
    let length = 1;
    for (let head = 0; head < length; head++) {
      const index = queue[head],
        x = index % width,
        y = Math.floor(index / width);
      take(index);
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          if (!diagonal && a * b) continue;
          const i = index + b * width + a;
          if (x + a < 0 || x + a >= width || y + b < 0 || y + b >= height || missing[i]) {
            boundary = true;
            continue;
          }
          if (!visited[i] && allowed(i)) {
            visited[i] = 1;
            queue[length++] = i;
          }
        }
    }
  } else {
    for (let i = 0; i < packed.length; i++) if (allowed(i)) count++;
    left = top = 0;
    right = width - 1;
    bottom = height - 1;
  }
  if (!count) throw new Error('This area contains no paintable pixels.');
  const w = right - left + 1,
    h = bottom - top + 1;
  const image = new ImageData(w, h);
  const out = new Uint32Array(image.data.buffer);
  for (let row = 0; row < h; row++)
    for (let col = 0; col < w; col++) {
      const i = (top + row) * width + left + col;
      if (visited ? visited[i] : allowed(i)) out[row * w + col] = packed[i];
    }
  const coords = mapCoords(source.x + left, source.y + top);
  return { image, coords, count, boundary, left, top };
}

export async function imageBlob(image) {
  const canvas = new OffscreenCanvas(image.width, image.height);
  try {
    canvas.getContext('2d').putImageData(image, 0, 0);
    return await canvas.convertToBlob({ type: 'image/png' });
  } finally {
    canvas.width = 0;
  }
}
