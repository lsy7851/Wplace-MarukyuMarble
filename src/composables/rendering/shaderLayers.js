// SPDX-License-Identifier: MPL-2.0

import TextureWorker from '@/workers/templateTexture.js?worker&inline';
import { packTexture } from '@/workers/textureCache.js';
import { readChunk, releaseChunks } from '@/composables/rendering/templateSource.js';
import {
  createCanvasLayers,
  MAX_DECODES,
  tileEffects,
} from '@/composables/rendering/templateCanvas.js';
import { applyMask, createProgram } from '@/composables/rendering/shaderProgram.js';
import { addOverlayLayer } from '@/composables/rendering/overlayOrder.js';

const ID = 'mm-template-dots';
const DECODE_TIMEOUT = 10000;

// An arm in a lower layer can show through a translucent dot in another.
// A merged center alone cannot describe that order. Preserve those stacks,
// non-center import pixels and unsupported map contexts with canvas layers.
function canMerge(tile) {
  // The point shader represents a single centre per cell. Preserve arbitrary
  // stencils and per-layer blending on only the tiles that need them.
  if (tile.chunks.some((c) => c.display)) return false;
  return (
    tile.chunks.length === 1 ||
    (!tile.effects?.enhanceWrongColors && !tile.chunks.some((c) => c.enhancedColors.length))
  );
}

export function createShaderLayers(map, db, onFailure, replay, cacheEnabled) {
  const canvases = createCanvasLayers(map, db, onFailure, replay);
  if (!map.triggerRepaint || !map.getCanvas || typeof Worker !== 'function') return canvases;

  const entries = new Map();
  const incompatible = new WeakSet();
  const pending = new Map();
  let visible = [],
    before,
    program;
  let disabled = false;
  const layer = {
    id: ID,
    type: 'custom',
    renderingMode: '2d',
    // A custom layer is omitted from the serialized style. Return just the
    // ready coordinates for inspection, never the mutable texture data.
    tileNames: () => [...entries.values()].filter((e) => e.art).map((e) => e.tile.name),
    onRemove() {
      program?.dispose();
      program = undefined;
    },
    render(gl, options) {
      if (disabled || gl.isContextLost()) return;
      try {
        const matrix = options?.defaultProjectionData?.mainMatrix;
        if (!matrix || !gl.texStorage2D) throw new Error('WebGL 2 projection unavailable');
        program ??= createProgram(gl);
        program.draw(map, matrix, entries.values());
      } catch (error) {
        // Never change map layers during a MapLibre draw pass.
        queueMicrotask(() => fallback(error));
      }
    },
  };

  function owned() {
    const installed = map.getLayer(ID);
    return installed === layer || installed?.implementation === layer;
  }

  function fallback(error) {
    if (disabled || !entries.size) return;
    disabled = true;
    console.warn('[Marukyu Marble] Using canvas overlays', error);
    try {
      update(visible, before);
    } catch (failure) {
      onFailure(failure);
    }
  }

  function paint(tile, patches, id) {
    const entry = entries.get(tile.name);
    if (!entry) return canvases.paint(tile, patches, id);
    if (entry.tile !== tile) return;
    if (!entry.art) {
      entry.waiting = { patches, id };
      return;
    }
    try {
      applyMask(entry, patches);
      tile.paintedId = id;
      if (patches.length) map.triggerRepaint();
    } catch (error) {
      fallback(error);
    }
  }

  function release(entry) {
    entries.delete(entry.tile.name);
    entry.finishSample?.();
    entry.tile.progressSample = undefined;
    releaseChunks(entry.tile);
    program?.release(entry);
    entry.tile.visible = false;
    entry.tile.effects = entry.original;
    entry.tile.paintedId = undefined;
  }

  function stop() {
    for (const [entry, worker] of pending) {
      worker?.terminate();
      clearTimeout(entry.timer);
    }
    pending.clear();
  }

  // Match the independent canvas decode limit. Reuse each worker within
  // the batch and release its 3x scratch buffers when the queue drains.
  function pump(idle) {
    if (!disabled) {
      for (const entry of entries.values()) {
        if (pending.size === MAX_DECODES) break;
        if (entry.art || pending.has(entry)) continue;
        pending.set(entry, idle);
        decode(entry, idle);
        idle = undefined;
      }
    }
    idle?.terminate();
  }

  async function decode(entry, worker) {
    const current = () => pending.has(entry);
    const { tile } = entry;
    entry.timer = setTimeout(() => fallback(new Error('Template decode timeout')), DECODE_TIMEOUT);
    try {
      const single = tile.chunks.length === 1 && tile.chunks[0];
      const cached =
        single && !single.crop && cacheEnabled() && db.loadTexture(single.id, single.key);
      const chunks = await Promise.all(
        tile.chunks.map(async (chunk) => ({
          blob: await readChunk(db, tile, chunk),
          coords: chunk.coords,
          disabledColors: chunk.disabledColors,
        }))
      );
      if (cached && chunks[0].blob) chunks[0].texture = await cached;
      if (!current()) return;
      worker ??= new TextureWorker({ name: 'marukyu-textures' });
      pending.set(entry, worker);
      worker.onmessageerror = worker.onerror = (e) => {
        e.preventDefault?.();
        if (current()) fallback(new Error('Texture worker unavailable'));
      };
      worker.onmessage = ({ data }) => {
        if (!current()) return;
        clearTimeout(entry.timer);
        worker.onmessage = worker.onmessageerror = worker.onerror = null;
        pending.delete(entry);
        try {
          if (entries.get(tile.name) === entry) {
            if (!data) {
              incompatible.add(tile);
              update(visible, before);
            } else {
              if (single && !single.crop && !data.cached && cacheEnabled()) {
                void db.storeTexture(single.id, single.key, packTexture(data));
              }
              if (entry.finishSample) {
                const { width, height, indices, original } = data;
                // Display filters must never erase colors from progress.
                entry.finishSample(
                  indices && { width, height, indices, data: original ?? data.data }
                );
                delete data.original;
                entry.finishSample = undefined;
              }
              entry.art = data;
              if (entry.waiting) {
                paint(tile, entry.waiting.patches, entry.waiting.id);
                entry.waiting = undefined;
              }
              map.triggerRepaint();
            }
          }
          pump(worker);
        } catch (error) {
          worker.terminate();
          fallback(error);
        }
      };
      worker.postMessage(chunks);
    } catch (error) {
      if (current()) fallback(error);
    }
  }

  function update(tiles, beforeId) {
    visible = tiles;
    before = beforeId;
    const supported =
      tiles.length > 0 &&
      !disabled &&
      (map.getProjection?.()?.type ?? 'mercator') === 'mercator' &&
      !map.getTerrain?.();
    const gpu = new Set(tiles.filter((t) => supported && canMerge(t) && !incompatible.has(t)));
    let removed = false;
    for (const entry of entries.values()) {
      if (gpu.has(entry.tile)) continue;
      release(entry);
      removed = true;
    }
    canvases.update(
      tiles.filter((t) => !gpu.has(t)),
      before
    );
    if (!gpu.size) {
      stop();
      // Map.remove emits its last event after dropping the style.
      if (map.getStyle() && owned()) map.removeLayer(ID);
      return;
    }
    for (const tile of gpu) {
      if (entries.has(tile.name)) continue;
      const entry = { tile, original: tile.effects, dirty: [] };
      entries.set(tile.name, entry);
      if (tile.chunks.length === 1) {
        tile.progressSample = new Promise((resolve) => {
          entry.finishSample = resolve;
        });
      }
      if (tile.effects) tile.effects = { ...tile.effects, shader: true };
      tile.visible = true;
      replay(tile);
    }
    if (!owned()) {
      try {
        if (map.getLayer(ID)) throw new Error('Custom layer ID in use');
        addOverlayLayer(map, layer, before);
        if (!owned()) throw new Error('Map rejected the template layer');
      } catch (error) {
        fallback(error);
        return;
      }
    }
    if (removed) map.triggerRepaint();
    pump();
  }

  function freeze() {
    canvases.freeze();
    stop();
    visible = visible.filter((t) => {
      const entry = entries.get(t.name);
      if (!entry || entry.art) return true;
      release(entry);
      return false;
    });
  }

  function refreshEffects(tiles, settings, change) {
    if (!entries.size) return canvases.refreshEffects(tiles, settings, change);
    if (entries.size !== visible.length || pending.size) return false;
    for (const tile of tiles.values()) {
      const entry = entries.get(tile.name);
      const next = tileEffects(tile, settings);
      if (!entry) {
        tile.effects = next;
        continue;
      }
      entry.original = next;
      const style = tile.effects;
      const reshape =
        style &&
        (style.crosshairShape !== settings.crosshairShape ||
          (settings.crosshairShape !== 'cross' &&
            (style.crosshairRadius !== settings.crosshairRadius ||
              style.crosshairEnhancedSize !== settings.crosshairEnhancedSize)));
      if (change === 'crosshair' && !reshape) {
        // Only geometry baked into non-axial edge strips needs a new job.
        if (tile.effects) Object.assign(tile.effects, settings);
        continue;
      }
      tile.effects = next && { ...next, shader: true };
      tile.paintedId = undefined;
      entry.mask = undefined;
      entry.dirty.length = 0;
      if (next) replay(tile);
    }
    map.triggerRepaint();
    return true;
  }

  return {
    update,
    paint,
    freeze,
    refreshEffects,
    clear: () => update([]),
    restore() {
      // WebGL resources from a lost context are invalid, including programs.
      program = undefined;
      if (entries.size) map.triggerRepaint();
    },
  };
}
