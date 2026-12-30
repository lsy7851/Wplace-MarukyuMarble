// SPDX-License-Identifier: MPL-2.0
import { intersectingRegions } from '@/utils/templateImage.js';
import { logicalPixels } from '@/utils/workArea.js';
import { densePixels } from '@/utils/indexedTile.js';

const maxPixels = 4 * 1000 * 1000;
const missing = 'A template tile is missing. Reload the page and try again.';

// Select visible *original* tiles, even when the saved work area crops them.
// The wide overview of a giant template stays on its existing thumbnail.
export function previewTiles(template, { x, y, k }, { width, height }) {
  const left = Math.max(0, Math.floor(-x / k)),
    top = Math.max(0, Math.floor(-y / k));
  const right = Math.min(template.imageWidth, Math.ceil((width - x) / k));
  const bottom = Math.min(template.imageHeight, Math.ceil((height - y) / k));
  if (right <= left || bottom <= top) return [];
  const tiles = [];
  let pixels = 0;
  for (const rect of intersectingRegions(template, {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  })) {
    if (tiles.length === 25) return null;
    tiles.push(rect);
    pixels += rect.width * rect.height;
  }
  const stride = Math.ceil(Math.sqrt(pixels / maxPixels));
  return tiles.map((r) => ({ ...r, stride, id: r.key + '/' + stride }));
}

async function decode(blob, r) {
  if (!blob) throw new Error(missing);
  const tile = await logicalPixels(blob, r.width, r.height);
  if (r.stride === 1) return createImageBitmap(tile.indices ? densePixels(tile) : tile);
  const w = Math.ceil(r.width / r.stride),
    h = Math.ceil(r.height / r.stride);
  const scaled = new ImageData(w, h);
  const pixels = new Uint32Array(scaled.data.buffer);
  const colors = new Uint32Array(tile.data.buffer, tile.data.byteOffset, tile.data.byteLength / 4);
  for (let j = 0; j < h; j++) {
    const row = Math.floor(((j + 0.5) * r.height) / h) * r.width;
    for (let i = 0; i < w; i++) {
      const at = row + Math.floor(((i + 0.5) * r.width) / w);
      pixels[j * w + i] = colors[tile.indices ? tile.indices[at] : at];
    }
  }
  return createImageBitmap(scaled);
}

// Only one decode in flight. A pan replaces the queue, and a stale result
// cannot overwrite another viewport or outlive the editor.
export function createAreaPreview(template, load, invalidate) {
  const images = new Map(),
    errors = new Map();
  let wanted = new Map(),
    running = false,
    closed = false,
    overview = false;
  function status() {
    if (overview) return 'Zoom in to load the original pixels.';
    if (errors.size) return errors.values().next().value;
    return images.size === wanted.size ? '' : 'Loading original pixels…';
  }
  async function pump() {
    if (running || closed) return;
    running = true;
    try {
      while (!closed) {
        const next = [...wanted.values()].find((r) => !images.has(r.id) && !errors.has(r.id));
        if (!next) break;
        try {
          const blob = await load(next.key);
          if (!wanted.has(next.id)) continue;
          const image = await decode(blob, next);
          if (wanted.has(next.id)) images.set(next.id, image);
          else image.close();
        } catch (e) {
          if (wanted.has(next.id)) errors.set(next.id, e.message || missing);
        }
        if (!closed) invalidate(status());
      }
    } finally {
      running = false;
    }
  }
  function update(transform, view) {
    if (closed) return;
    const tiles = previewTiles(template, transform, view);
    overview = !tiles;
    wanted = new Map((tiles ?? []).map((r) => [r.id, r]));
    for (const [key, image] of images)
      if (!wanted.has(key)) {
        image.close();
        images.delete(key);
      }
    for (const key of errors.keys()) if (!wanted.has(key)) errors.delete(key);
    void pump();
    return status();
  }
  function draw(ctx, transform, thumbnail) {
    const { x, y, k } = transform;
    ctx.imageSmoothingEnabled = false;
    if (thumbnail?.naturalWidth && (images.size < wanted.size || !wanted.size)) {
      ctx.drawImage(thumbnail, x, y, template.imageWidth * k, template.imageHeight * k);
    }
    for (const r of wanted.values()) {
      const image = images.get(r.id);
      if (!image) continue;
      const left = x + r.x * k,
        top = y + r.y * k;
      if (images.size < wanted.size) ctx.clearRect(left, top, r.width * k, r.height * k);
      ctx.drawImage(image, left, top, r.width * k, r.height * k);
    }
  }
  function dispose() {
    closed = true;
    wanted.clear();
    for (const image of images.values()) image.close();
    images.clear();
    errors.clear();
  }
  return { update, draw, dispose };
}
