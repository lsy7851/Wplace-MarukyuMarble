// SPDX-License-Identifier: MPL-2.0

import { sampleTemplate, usePixelProgress } from '@/composables/rendering/usePixelProgress.js';
import { CANVAS_TILE_LIMIT } from '@/utils/renderingOptions.js';
import { createSampleCache } from '@/workers/sampleCache.js';
import { compactDots, expandDots } from '@/workers/templateDots.js';

if (typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function') {
  throw new Error('Image decoding is unavailable in this worker');
}

const { measureTile } = usePixelProgress();

const samples = createSampleCache(CANVAS_TILE_LIMIT.max);

async function cachedTemplate(chunk, full) {
  const name = `${chunk.id}:${chunk.key}`;
  const cached = samples.get(name);
  if (cached && !full) return cached.image;
  if (cached?.dots) return expandDots(cached.image);
  const image = await sampleTemplate(chunk, full);
  const original = full ? compactDots(image) : image;
  if (original) samples.put(name, chunk.coords, { image: original, dots: full });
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
