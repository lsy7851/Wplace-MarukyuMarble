// SPDX-License-Identifier: MPL-2.0

import { decodeIndexed, INDEXED_TILE } from '@/utils/indexedTile.js';
import { Template } from '@/models/Template.js';
import { packRegions, readRegions } from '@/workers/boardRegions.js';
import {
  sampleBoard,
  sampleTemplate,
  usePixelProgress,
} from '@/composables/rendering/usePixelProgress.js';
import { crosshairPadding } from '@/composables/rendering/useEnhancedRendering.js';
import { CANVAS_TILE_LIMIT } from '@/utils/renderingOptions.js';
import { bandBytes, countBands } from '@/workers/progressBands.js';
import { measureSubtiles, trackSubtiles } from '@/workers/subtileProgress.js';
import { createSampleCache, sampleBuffers } from '@/workers/sampleCache.js';
import { changedDots, compactDots, expandDots, indexColors } from '@/workers/templateDots.js';

if (typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function') {
  throw new Error('Image decoding is unavailable in this worker');
}

const { measureTile } = usePixelProgress();

const samples = createSampleCache(CANVAS_TILE_LIMIT.max);

async function loadSample(chunk, { effects, chunks }) {
  const shader = effects?.shader;
  // Offscreen progress samples have not been checked for noncentral pixels.
  const kind = shader ? 'mask' : effects ? 'dots' : 'plain';
  const single = chunks.length === 1;
  const name = `${kind}:${single}:${chunk.id}:${chunk.key}:${chunk.crop?.join(',') ?? ''}:${chunk.clip?.revision??0}`;
  let sample = samples.get(name);
  let original;
  if (!sample) {
    let image;
    if (!chunk.sample && chunk.blob?.type === INDEXED_TILE) {
      // The source is already a losslessly indexed sample. Expand only
      // the changed regions needed by a Canvas 2D overlay.
      image = await decodeIndexed(chunk.blob);
    } else {
      original = chunk.sample ?? (await sampleTemplate(chunk, !!effects && !shader));
      if (!samples.canCache(chunk.coords)) return { original };
      const dots = effects && !shader ? compactDots(original) : original;
      if (!dots) return { original };
      image = dots.indices ? dots : indexColors(dots, single ? undefined : 0);
    }
    sample = {
      image,
      trackChanges: single && !!effects,
      counterBytes: single && image.indices ? bandBytes(image) : 0,
    };
    sample.cached = samples.put(name, chunk.coords, sample);
  }
  // A single cold canvas can transfer the decoded original. Do not hold
  // multiple full-resolution decodes while validating a sparse layout.
  return { name, sample, original: single ? original : undefined };
}

function cachedTemplate(chunk, server, { id, previous, effects }, { sample, original }) {
  if (!sample) return { image: original };
  const shader = effects?.shader;
  const pad = shader ? 0 : crosshairPadding(effects, chunk);
  const { image, states, bands } = sample;
  if (!states || sample.grid) {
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

async function measure(job) {
  const { board, chunks, effects, cacheEnabled } = job;
  if (!cacheEnabled || !samples.canCache(chunks[0].coords)) {
    return measureTile(board, chunks, { effects });
  }

  const prepared = new Map();
  async function prepare(bitmap) {
    for (const chunk of chunks) {
      const loaded = await loadSample(chunk, job);
      prepared.set(chunk, loaded);
      // Stop preloading at the first unsupported or over-budget chunk.
      // The regular path consumes what we have already decoded.
      if (!loaded.sample?.cached) return;
    }
    const layout = packRegions(chunks, prepared, Template.TILE_SIZE);
    if (!layout) return;
    if (chunks.length > 1 && !trackSubtiles(chunks, prepared, samples)) return;
    return readRegions(bitmap, layout, Template.TILE_SIZE);
  }
  const pixels = await sampleBoard(board, prepare);
  if (pixels instanceof Map && chunks.length > 1) return measureSubtiles(job, prepared, pixels);
  const sample = async (chunk, server) =>
    cachedTemplate(chunk, server, job, prepared.get(chunk) ?? (await loadSample(chunk, job)));
  return measureTile(board, chunks, { board: pixels, sample, effects });
}

// Keep the board in the worker. Only transfer transparent overlay pixels
// when a diagnostic view needs them, alongside the original statistics.
self.onmessage = async ({ data }) => {
  if (data.type === 'viewport') {
    samples.resize(data.names, data.budget);
    return;
  }
  if (data.type === 'adopt') {
    samples.adopt(data.entries);
    return;
  }
  const { id } = data;
  try {
    if (data.type === 'take') {
      const entries = samples.take(data.tile);
      self.postMessage({ type: 'samples', id, entries }, sampleBuffers(entries));
      return;
    }
    const { progress, patches, edges } = await measure(data);
    const transfers = patches?.map(({ image }) => image.data.buffer) ?? [];
    for (const edge of edges) transfers.push(edge.buffer);
    self.postMessage({ id, progress, patches, edges }, transfers);
  } catch {
    self.postMessage({ id, failed: true });
  }
};
