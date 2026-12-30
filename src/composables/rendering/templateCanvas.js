// SPDX-License-Identifier: MPL-2.0

import { displayStyle } from '@/composables/rendering/displayDots.js';
import { attachCanvas, detachCanvas } from '@/composables/rendering/canvasSource.js';
import { alignOverlayLayers } from '@/composables/rendering/overlayOrder.js';
import { decodeChunk, renderChunk } from '@/utils/workArea.js';
import { Template } from '@/models/Template.js';
import { tileToLatLng } from '@/utils/coordinates.js';
import { intersectsBounds, mapBounds } from '@/utils/mapBounds.js';
import { paintPatches } from '@/composables/rendering/overlayPatches.js';
import { filteredChunk } from '@/composables/rendering/templateFilter.js';
import { readChunk, releaseChunks } from '@/composables/rendering/templateSource.js';
import { isBoardSource } from '@/utils/boardTiles.js';

export const MAX_DECODES = 2;
const PREFIX = 'mm-template-';

export function tileEffects(tile, settings) {
  if (
    settings.errorMapEnabled ||
    settings.enhanceWrongColors ||
    tile.chunks.some((chunk) => chunk.enhancedColors.length)
  )
    return settings;
}

// Index only keys. This also works for older records without image dimensions.
export async function indexTemplateTiles(db, templates, settings, zoom = Infinity) {
  const keys = await Promise.all(templates.map(({ id }) => db.getTemplateTileKeys(id)));
  const tiles = new Map();
  templates.forEach(({ id, disabledColors, enhancedColors }, i) => {
    // Copy Vue collections once. A board job must use a single settings revision.
    const filters = { disabledColors: [...disabledColors], enhancedColors: [...enhancedColors] };
    const display = displayStyle(templates[i].options, zoom);
    if (display) filters.display = display;
    for (const key of keys[i]) {
      const part = renderChunk(templates[i], key);
      if (!part) continue;
      const { coords } = part;
      const { tileX: x, tileY: y } = coords;
      const name = `${x},${y}`;
      if (!tiles.has(name)) {
        const nw = tileToLatLng(x, y, 0, 0);
        const se = tileToLatLng(x + 1, y + 1, 0, 0);
        tiles.set(name, { name, x, y, nw, se, chunks: [] });
      }
      // Preserve the library's paint order, including overlapping templates.
      const tile = tiles.get(name);
      tile.chunks.push({ id, ...part, ...filters });
    }
  });
  for (const tile of tiles.values()) tile.effects = tileEffects(tile, settings);
  return tiles;
}

export function pixelLayer(map) {
  const style = map.getStyle();
  const layers = style?.layers ?? [];
  const index = layers.findIndex(
    (layer) => layer.type === 'raster' && layer.id === 'pixel-art-layer'
  );
  if (index === -1) return null;
  const layer = layers[index];
  const source = style.sources?.[layer.source];
  if (!isBoardSource(layer.source, source)) return null;
  // Raster tiles use rounded source zoom and may have a non-standard tile size.
  const minZoom = (source.minzoom ?? 0) - 0.5 + Math.log2((source.tileSize ?? 512) / 512);
  return {
    source: layer.source,
    before: alignOverlayLayers(map, layers, layer.id),
    hidden: layer.layout?.visibility === 'none' || layer.paint?.['raster-opacity'] === 0,
    minZoom: Math.max(minZoom, layer.minzoom ?? 0),
    maxZoom: layer.maxzoom ?? Infinity,
  };
}

export function visibleTiles(map, layer, tiles) {
  const zoom = map.getZoom();
  if (layer.hidden || zoom < layer.minZoom || zoom >= layer.maxZoom) return [];
  const bounds = mapBounds(map);
  if (!bounds) return null;
  const visible = [];
  for (const tile of tiles.values()) {
    if (!intersectsBounds(bounds, tile.nw, tile.se)) continue;
    visible.push(tile);
  }
  return visible;
}

async function paintTile(db, entry, current) {
  const scale = Template.SHREAD_SIZE;
  for (const chunk of entry.tile.chunks) {
    const { coords, disabledColors } = chunk;
    const blob = await readChunk(db, entry.tile, chunk);
    if (!current()) return;
    if (!blob) throw new Error('Missing template chunk');
    const bitmap = await decodeChunk(blob);
    try {
      if (!current()) return;
      if (!entry.canvas) {
        entry.canvas = document.createElement('canvas');
        entry.canvas.width = entry.canvas.height = Template.TILE_SIZE * scale;
      }
      const ctx = entry.canvas.getContext('2d');
      ctx.drawImage(
        filteredChunk(bitmap, disabledColors, chunk.display),
        coords.pixelX * scale,
        coords.pixelY * scale
      );
    } finally {
      bitmap.close();
    }
  }
}

// Non-animated sources never upload on a timer. The worker supplies a new
// image only for tiles whose appearance depends on the underlying board.
export function createCanvasLayers(map, db, onFailure, replay) {
  const entries = new Map();
  let before;
  let pending = 0;

  function paint(tile, patches, id) {
    const entry = entries.get(tile.name);
    if (entry?.tile !== tile) return;
    if (!entry.ready) {
      entry.pending = { patches, id };
      return;
    }
    try {
      paintPatches(entry.canvas, patches);
      // Acknowledge only a frame that actually reached this canvas.
      tile.paintedId = id;
      if (!patches.length) return;
      // CanvasSource.pause uploads the changed texture once. The map keeps
      // its normal render loop and position while statistics are calculated.
      entry.source.play?.();
      entry.source.pause?.();
    } catch (error) {
      onFailure(error);
    }
  }

  function remove(entry) {
    entries.delete(entry.tile.name);
    releaseChunks(entry.tile);
    entry.tile.visible = false;
    entry.tile.paintedId = undefined;
    detachCanvas(map, entry);
  }

  function pump() {
    for (const entry of entries.values()) {
      if (pending >= MAX_DECODES) return;
      if (entry.started) continue;
      entry.started = true;
      pending++;
      const current = () => entries.get(entry.tile.name) === entry;
      paintTile(db, entry, current)
        .then(() => {
          if (!current()) return;
          if (entry.pending) {
            paintPatches(entry.canvas, entry.pending.patches);
            entry.tile.paintedId = entry.pending.id;
            entry.pending = undefined;
          }
          attachCanvas(map, entry, before);
          entry.ready = true;
        })
        .catch((error) => {
          if (current()) onFailure(error);
        })
        .finally(() => {
          pending--;
          pump();
        });
    }
  }

  function update(tiles, beforeId) {
    before = beforeId;
    const visible = new Set(tiles);
    for (const entry of entries.values()) {
      if (!visible.has(entry.tile)) remove(entry);
    }
    for (const tile of tiles) {
      const existing = entries.get(tile.name);
      if (!existing) {
        entries.set(tile.name, { tile, id: `${PREFIX}${tile.x}-${tile.y}` });
        tile.visible = true;
        replay(tile);
      } else if (existing.ready) {
        // A style replacement may have discarded the source, layer or both.
        attachCanvas(map, existing, before);
      }
    }
    pump();
  }

  function freeze() {
    for (const entry of entries.values()) {
      if (!entry.ready) remove(entry);
    }
  }

  function refreshEffects(tiles, settings, change) {
    // A plain canvas needs its original dots back after the last effect
    // disappears. Let the normal reload handle that case and pending decodes.
    for (const entry of entries.values()) {
      if (!entry.ready || (entry.tile.effects && !tileEffects(entry.tile, settings))) return false;
    }
    for (const tile of tiles.values()) {
      if (
        change === 'crosshair' &&
        !settings.enhanceWrongColors &&
        !tile.chunks.some((chunk) => chunk.enhancedColors.length)
      )
        continue;
      tile.effects = tileEffects(tile, settings);
      if (!tile.visible || !tile.effects) continue;
      tile.paintedId = undefined;
      replay(tile);
    }
    return true;
  }

  return { update, paint, freeze, refreshEffects, clear: () => update([]) };
}
