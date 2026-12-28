// SPDX-License-Identifier: MPL-2.0

import { sampleTemplate, usePixelProgress } from '@/composables/rendering/usePixelProgress.js';
import { crosshairPadding } from '@/composables/rendering/useEnhancedRendering.js';
import { CANVAS_TILE_LIMIT } from '@/utils/renderingOptions.js';
import { createSampleCache } from '@/workers/sampleCache.js';
import { changedDots, compactDots, expandDots, indexColors } from '@/workers/templateDots.js';

if (typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function') {
  throw new Error('Image decoding is unavailable in this worker');
}

const { measureTile } = usePixelProgress();

const samples = createSampleCache(CANVAS_TILE_LIMIT.max);

async function cachedTemplate(chunk, server, { id, previous, effects, chunks }) {
  const name = `${effects?.shader ? 'mask:' : ''}${chunk.id}:${chunk.key}`;
  const cached = samples.get(name);
  if (cached && !effects) return { image: cached.image };
  if (effects?.shader) {
    // Only the origin and target cells are stateful. Neighbor lookups happen
    // in the shader, so even long arms need no padding on incremental uploads.
    if (cached?.states) {
      return {
        image: cached.image,
        patches: changedDots(cached, server, chunk.coords, 0, previous, id),
      };
    }
    if (cached) return { image: cached.image };
    const image = await sampleTemplate(chunk);
    if (!samples.canCache(chunk.coords)) return { image };
    const sample = { image: indexColors(image), trackChanges: chunks.length === 1 };
    samples.put(name, chunk.coords, sample);
    if (sample.states) changedDots(sample, server, chunk.coords, 0, undefined, id);
    return { image: sample.image };
  }
  const pad = crosshairPadding(effects, chunk);
  if (cached?.states) {
    const regions = changedDots(cached, server, chunk.coords, pad, previous, id);
    return {
      image: cached.image,
      patches: regions.map((region) => ({
        x: region.x,
        y: region.y,
        image: expandDots(cached.image, region),
      })),
    };
  }
  if (cached?.dots) {
    return { image: cached.image, patches: [{ x: 0, y: 0, image: expandDots(cached.image) }] };
  }

  const image = await sampleTemplate(chunk, !!effects);
  if (!samples.canCache(chunk.coords)) return { image };
  const original = effects ? compactDots(image) : image;
  if (!original) return { image };
  const sample = {
    image: indexColors(original),
    dots: !!effects,
    trackChanges: !!effects && chunks.length === 1,
  };
  samples.put(name, chunk.coords, sample);
  if (sample.states) changedDots(sample, server, chunk.coords, pad, undefined, id);
  return { image: sample.image, patches: effects ? [{ x: 0, y: 0, image }] : undefined };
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
    const sample = cacheEnabled
      ? (chunk, server) => cachedTemplate(chunk, server, data)
      : undefined;
    const { progress, patches } = await measureTile(board, chunks, { sample, effects });
    const transfers = patches?.map(({ image }) => image.data.buffer) ?? [];
    self.postMessage({ id, progress, patches }, transfers);
  } catch {
    self.postMessage({ id, failed: true });
  }
};
