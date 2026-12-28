// SPDX-License-Identifier: MPL-2.0

import { sampleTemplate, usePixelProgress } from '@/composables/rendering/usePixelProgress.js';
import { crosshairPadding } from '@/composables/rendering/useEnhancedRendering.js';
import { CANVAS_TILE_LIMIT } from '@/utils/renderingOptions.js';
import { bandBytes, countBands } from '@/workers/progressBands.js';
import { createSampleCache } from '@/workers/sampleCache.js';
import { changedDots, compactDots, expandDots, indexColors } from '@/workers/templateDots.js';

if (typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function') {
  throw new Error('Image decoding is unavailable in this worker');
}

const { measureTile } = usePixelProgress();

const samples = createSampleCache(CANVAS_TILE_LIMIT.max);

async function cachedTemplate(chunk, server, { id, previous, effects, chunks }) {
  const shader = effects?.shader;
  // Offscreen progress samples have not been checked for noncentral pixels.
  const kind = shader ? 'mask' : effects ? 'dots' : 'plain';
  const name = `${kind}:${chunk.id}:${chunk.key}`;
  const pad = shader ? 0 : crosshairPadding(effects, chunk);
  let sample = samples.get(name);
  let original;
  if (!sample) {
    original = chunk.sample ?? (await sampleTemplate(chunk, !!effects && !shader));
    if (!samples.canCache(chunk.coords)) return { image: original };
    const dots = effects && !shader ? compactDots(original) : original;
    if (!dots) return { image: original };
    const image = dots.indices ? dots : indexColors(dots);
    const single = chunks.length === 1;
    sample = {
      image,
      trackChanges: single && !!effects,
      counterBytes: single && image.indices ? bandBytes(image) : 0,
    };
    samples.put(name, chunk.coords, sample);
  }
  const { image, states, bands } = sample;
  if (!states) {
    if (!effects || shader) return { image };
    return { image, patches: [{ x: 0, y: 0, image: original ?? expandDots(image) }] };
  }

  // Plain counts have no paint acknowledgement. The last complete worker
  // calculation is their base even if the page discarded its reply.
  const base = effects ? previous : sample.revision;
  const regions = changedDots(sample, server, chunk.coords, pad, base, id);
  const count = bands
    ? (stats, options) => {
        try {
          countBands(sample, regions, chunk.coords, stats, options);
        } catch (error) {
          sample.revision = undefined;
          throw error;
        }
      }
    : undefined;
  if (!effects || shader) return { image, patches: regions, count };
  const patches = original
    ? [{ x: 0, y: 0, image: original }]
    : regions.map((region) => ({
        x: region.x,
        y: region.y,
        image: expandDots(image, region),
      }));
  return { image, patches, count };
}

// Keep the board in the worker. Only transfer transparent overlay pixels
// when a diagnostic view needs them, alongside the original statistics.
self.onmessage = async ({ data }) => {
  if (data.type === 'viewport') {
    samples.resize(data.names, data.budget);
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
