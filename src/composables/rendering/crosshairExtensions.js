// SPDX-License-Identifier: MPL-2.0

import { crosshairRuns, splitCrosshairs } from '@/composables/rendering/crosshairEdges.js';
import { createCrosshairLayer } from '@/composables/rendering/crosshairLayer.js';
import { sampleBoard, sampleTemplate } from '@/composables/rendering/usePixelProgress.js';
import { readChunk } from '@/composables/rendering/templateSource.js';
import { tileToLatLng } from '@/utils/coordinates.js';
import { mapBounds, intersectsBounds } from '@/utils/mapBounds.js';

// Geometry is a display-only product of actual observations. Neither empty
// neighbors nor virtual dots enter the tile index, cache or progress counts.
export function createCrosshairExtensions(db, settings, boards, paused) {
  const sources = new Map();
  const targets = new Map();
  let map, layer, anchor, index, pending, running;
  let entries = [];
  let radius = 0;
  let previousShape;

  function setEdges(coords, edges) {
    const name = coords.join(',');
    sources.delete(name);
    if (edges?.length) {
      const [x, y] = coords;
      sources.set(name, { x, y, edges, parts: splitCrosshairs(x, y, edges, radius) });
    }
    // Match the bounded board history when panning through a large library.
    if (sources.size > 64) {
      for (const key of sources.keys()) {
        if (!index?.get(key)?.visible && !boards.getBlob(key)) sources.delete(key);
        if (sources.size <= 64) break;
      }
    }
    if (layer && (edges?.length || targets.size)) schedule();
  }

  function attach(host) {
    if (!host?.triggerRepaint || !host.getCanvas || !host.getCenter) return;
    map = host;
    layer = createCrosshairLayer(map);
  }

  function clear() {
    cancelAnimationFrame(pending);
    pending = undefined;
    sources.clear();
    targets.clear();
    entries = [];
    layer?.clear();
  }

  function disconnect() {
    clear();
    layer = map = anchor = index = undefined;
  }

  function update(tiles, pixelLayer) {
    if (previousShape && previousShape !== settings.crosshairShape) clear();
    previousShape = settings.crosshairShape;
    index = tiles;
    anchor = pixelLayer;
    if (layer && (sources.size || targets.size)) schedule();
  }

  function schedule() {
    if (pending || !layer || paused.value) return;
    pending = requestAnimationFrame(() => {
      pending = undefined;
      sync();
    });
  }

  function partsForCurrentRadius() {
    const next = settings.crosshairEnhancedSize ? settings.crosshairRadius : 0;
    if (radius === next) return;
    radius = next;
    for (const source of sources.values()) {
      source.parts = splitCrosshairs(source.x, source.y, source.edges, radius);
    }
  }

  function display() {
    const next = [...targets.values()].filter((e) => e.runs?.length);
    if (next.length !== entries.length || next.some((entry, i) => entry !== entries[i]))
      entries = next;
    layer.update(entries, settings.crosshairColor, anchor?.before);
  }

  function sync() {
    if (paused.value) return;
    partsForCurrentRadius();
    const bounds = mapBounds(map);
    const zoom = map.getZoom();
    const groups = new Map();
    if (
      radius &&
      bounds &&
      anchor &&
      !anchor.hidden &&
      zoom >= anchor.minZoom &&
      zoom < anchor.maxZoom
    ) {
      for (const source of sources.values()) {
        for (const [name, part] of source.parts) {
          if (!groups.has(name)) groups.set(name, []);
          groups.get(name).push(part);
        }
      }
    }
    const keep = new Set();
    for (const [name, parts] of groups) {
      const [x, y] = name.split(',').map(Number);
      if (!intersectsBounds(bounds, tileToLatLng(x, y, 0, 0), tileToLatLng(x + 1, y + 1, 0, 0)))
        continue;
      keep.add(name);
      const board = boards.getBlob(name);
      const tile = index?.get(name);
      const overArt = settings.crosshairOverArt;
      const previous = targets.get(name);
      if (
        previous &&
        previous.board === board &&
        previous.tile === tile &&
        previous.overArt === overArt &&
        previous.parts.length === parts.length &&
        parts.every((part, i) => part === previous.parts[i])
      )
        continue;
      targets.set(name, { name, x, y, parts, board, tile, overArt });
    }
    for (const name of targets.keys()) if (!keep.has(name)) targets.delete(name);
    display();
    void pump();
  }

  // Decode at most one extra board at a time and only if paint can mask a
  // continuation. Do not retain the decoded board or target template pixels.
  async function pump() {
    if (running) return;
    running = true;
    try {
      for (const entry of targets.values()) {
        if (paused.value) break;
        if (entry.runs) continue;
        const { name, parts, board, tile, overArt } = entry;
        const current = () => targets.get(name) === entry && !paused.value;
        try {
          const lines = parts.flat();
          const needsBoard = !overArt && lines.some((l) => l.count > l.always);
          const pixels = needsBoard && board ? await sampleBoard(board) : undefined;
          if (!current()) continue;
          const dots = [];
          // A line from a single chunk starts strictly outside that image.
          const selfOnly = parts.length === 1 && sources.get(name)?.parts.get(name) === parts[0];
          if (tile && (!selfOnly || tile.chunks.length > 1)) {
            for (const chunk of tile.chunks) {
              const blob = await readChunk(db, tile, chunk);
              if (!current()) break;
              if (!blob) continue;
              const { width, height, data } = await sampleTemplate({ blob });
              dots.push({ x: chunk.coords.pixelX, y: chunk.coords.pixelY, width, height, data });
            }
          }
          if (current()) entry.runs = crosshairRuns(lines, overArt, pixels, dots);
        } catch {
          // A stale or malformed neighbor must never interfere with its board.
          entry.runs = new Uint16Array();
        }
        if (current()) display();
      }
    } finally {
      running = false;
    }
  }

  // Hosts without a MapLibre custom-layer API can still composite all known
  // continuations directly into a requested board, underneath its own dots.
  function inline(coords, edges = []) {
    if ((layer && anchor) || !settings.crosshairEnhancedSize) return [];
    partsForCurrentRadius();
    const name = coords.join(',');
    const lines = splitCrosshairs(...coords, edges, radius).get(name) ?? [];
    for (const [from, source] of sources) {
      if (from !== name && source.parts.has(name)) lines.push(...source.parts.get(name));
    }
    return lines;
  }

  return {
    attach,
    clear,
    update,
    disconnect,
    setEdges,
    inline,
    needsInline: () => !(layer && anchor) && settings.crosshairEnhancedSize,
    restore: () => layer?.reset(),
    observed(name) {
      if (targets.has(name)) schedule();
    },
  };
}
