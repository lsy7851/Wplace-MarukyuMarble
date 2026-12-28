// SPDX-License-Identifier: MPL-2.0

// Wplace's 2048 × 2048 board uses canonical z11 coordinates even when overzoomed.
const BOARD_ZOOM = 11;

// Keep incumbents first, then prefer boards that can take an overlay without
// a network request. Only promote a baked tile if there are still free slots.
function chooseCanvases(visible, previous, composite, settings) {
  const { templateRenderMode, canvasTileLimit } = settings;
  if (templateRenderMode === 'composite') return [];
  if (templateRenderMode === 'independent' || visible.length <= canvasTileLimit) return visible;
  const keep = [];
  const fresh = [];
  const promote = [];
  for (const tile of visible) {
    if (previous.has(tile.name)) keep.push(tile);
    else if (composite.has(tile.name)) promote.push(tile);
    else fresh.push(tile);
  }
  return keep.concat(fresh, promote).slice(0, canvasTileLimit);
}

export function createTileRoutes(map, discard) {
  let selected = new Set();
  // MapLibre can reuse a composited texture after a pan without making a request.
  // Keep its assignment until we explicitly restore the original board.
  const composite = new Map();
  const replacing = new Set();
  let reloadSource = false;

  function clear() {
    selected.clear();
    composite.clear();
    replacing.clear();
    reloadSource = false;
  }

  function setIndex(index) {
    // A deleted or hidden template can still be baked into MapLibre's
    // offscreen cache. A source reload also covers any visible edits.
    for (const name of composite.keys()) {
      if (index.has(name)) continue;
      composite.delete(name);
      reloadSource = true;
    }
  }

  function markComposite(tile) {
    // New object identity means the filters or the template chunks changed.
    if (composite.get(tile.name) === tile) return false;
    discard(tile.name);
    composite.set(tile.name, tile);
    replacing.delete(tile.name);
    return true;
  }

  function shouldComposite(name, tile, mode) {
    // A request can also belong to a tile just outside the current bounds.
    if (mode === 'composite') {
      if (tile) markComposite(tile);
      return true;
    }
    if (mode === 'independent') {
      if (composite.delete(name)) discard(name);
      return false;
    }
    return composite.has(name);
  }

  function update(visible, source, settings) {
    const canvases = chooseCanvases(visible, selected, composite, settings);
    selected = new Set(canvases.map((tile) => tile.name));
    const changed = [];
    for (const tile of visible) {
      const { name, x, y } = tile;
      if (selected.has(name)) {
        if (!composite.delete(name)) continue;
        discard(name);
        if (typeof map.isSourceLoaded === 'function') replacing.add(name);
      } else if (!markComposite(tile)) continue;
      changed.push({ x, y, z: BOARD_ZOOM });
    }
    if (reloadSource) {
      reloadSource = false;
      map.refreshTiles(source);
    } else if (changed.length) map.refreshTiles(source, changed);
    if (!replacing.size) return canvases;
    // Expired raster textures remain visible while the raw PNG is in flight.
    // Only the tiles being restored must wait before attaching a canvas.
    if (map.isSourceLoaded(source)) replacing.clear();
    return canvases.filter(({ name }) => !replacing.has(name));
  }

  function loaded(event) {
    if (!replacing.size) return false;
    const coord = event.coord?.canonical;
    if (coord) return replacing.delete(`${coord.x},${coord.y}`);
    return true;
  }

  return {
    update,
    clear,
    loaded,
    hasComposite: () => reloadSource || composite.size > 0 || replacing.size > 0,
    shouldComposite,
    setIndex,
    isReplacing: (name) => replacing.has(name),
  };
}
