// SPDX-License-Identifier: MPL-2.0

import { sampleTemplate, usePixelProgress } from '@/composables/rendering/usePixelProgress.js';

if (typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function') {
  throw new Error('Image decoding is unavailable in this worker');
}

const { measureTile } = usePixelProgress();

// Template chunks are immutable for the lifetime of this worker. Keep at most
// eight full 1000×1000 RGBA samples, or a bounded set of smaller fragments.
const MAX_BYTES = 32 * 1024 * 1024;
const MAX_ENTRIES = 128;
const samples = new Map();
let bytes = 0;

async function cachedTemplate(chunk) {
  const name = `${chunk.id}:${chunk.key}`;
  let image = samples.get(name);
  if (image) {
    samples.delete(name);
  } else {
    image = await sampleTemplate(chunk);
    const size = image.data.byteLength;
    if (size > MAX_BYTES) return image;
    while (samples.size >= MAX_ENTRIES || bytes + size > MAX_BYTES) {
      const oldest = samples.keys().next().value;
      bytes -= samples.get(oldest).data.byteLength;
      samples.delete(oldest);
    }
    bytes += size;
  }
  samples.set(name, image);
  return image;
}

// The page's observation queue sends one compressed board at a time. Keep
// decoded pixels here and send back only counts and first-error coordinates.
self.onmessage = async ({ data: { id, board, chunks, cacheEnabled } }) => {
  try {
    if (!cacheEnabled) {
      samples.clear();
      bytes = 0;
    }
    const sample = cacheEnabled ? cachedTemplate : sampleTemplate;
    const progress = await measureTile(board, chunks, { sample });
    self.postMessage({ id, progress });
  } catch {
    self.postMessage({ id, failed: true });
  }
};
