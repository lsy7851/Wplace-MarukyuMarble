// SPDX-License-Identifier: MPL-2.0

import { sampleTemplate, usePixelProgress } from '@/composables/rendering/usePixelProgress.js';
import { CANVAS_TILE_LIMIT } from '@/utils/renderingOptions.js';
import { createSampleCache } from '@/workers/sampleCache.js';

if (typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function') {
  throw new Error('Image decoding is unavailable in this worker');
}

const { measureTile } = usePixelProgress();

const samples = createSampleCache(CANVAS_TILE_LIMIT.max);

async function cachedTemplate(chunk, full) {
  // Full-resolution patches may be edited and transferred, so they cannot
  // share a buffer with the read-only progress sample cache.
  if (full) return sampleTemplate(chunk, true);
  const name = `${chunk.id}:${chunk.key}`;
  const cached = samples.get(name);
  if (cached) return cached;
  const image = await sampleTemplate(chunk);
  samples.put(name, chunk.coords, image);
  return image;
}

// Keep the board in the worker. Only transfer transparent overlay pixels
// when a diagnostic view needs them, alongside the original statistics.
self.onmessage = async ({ data }) => {
  if (data.type === 'viewport') {
    samples.resize(data.names);
    return;
  }
  const { id, board, chunks, cacheEnabled, effects } = data;
  try {
    const sample = cacheEnabled ? cachedTemplate : sampleTemplate;
    const { progress, patches } = await measureTile(board, chunks, { sample, effects });
    const transfers = patches?.map(({ image }) => image.data.buffer) ?? [];
    self.postMessage({ id, progress, patches }, transfers);
  } catch {
    self.postMessage({ id, failed: true });
  }
};
