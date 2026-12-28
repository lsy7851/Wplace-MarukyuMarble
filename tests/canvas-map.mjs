// SPDX-License-Identifier: MPL-2.0
// Evaluate in the fixture page. The real MapLibre/WebGL check is in maplibre.mjs.
export function installCanvasMap() {
  const events = new EventTarget();
  const sources = { 'pixel-art-layer': { type: 'raster', minzoom: 11, tileSize: 550 } };
  const layers = [
    { id: 'pixel-art-layer', source: 'pixel-art-layer', type: 'raster' },
    { id: 'pixel-hover', type: 'raster' },
  ];
  window.mmmap = {
    refreshes: [],
    refreshTargets: [],
    west: -0.01,
    east: 0.01,
    zoom: 14,
    on: (name, handler) => events.addEventListener(name, handler),
    off: (name, handler) => events.removeEventListener(name, handler),
    fire: (name) => events.dispatchEvent(new Event(name)),
    getStyle: () => ({ layers, sources }),
    getSource: (id) => sources[id],
    getLayer: (id) => layers.find((layer) => layer.id === id),
    getZoom() {
      return this.zoom;
    },
    getBounds() {
      return {
        getWest: () => this.west,
        getEast: () => this.east,
        getNorth: () => 0.01,
        getSouth: () => -0.01,
      };
    },
    refreshTiles(id, tiles) {
      this.refreshes.push(id);
      this.refreshTargets.push(tiles ?? null);
    },
    addSource(id, source) {
      if (sources[id]) throw new Error('Duplicate source');
      sources[id] = source;
      this.fire('styledata');
    },
    addLayer(layer, before) {
      if (!sources[layer.source] || this.getLayer(layer.id)) throw new Error('Invalid layer');
      layers.splice(
        layers.findIndex((item) => item.id === before),
        0,
        layer
      );
      this.fire('styledata');
    },
    removeLayer(id) {
      layers.splice(
        layers.findIndex((item) => item.id === id),
        1
      );
      this.fire('styledata');
    },
    removeSource(id) {
      if (layers.some((layer) => layer.source === id)) throw new Error('Source in use');
      delete sources[id];
      this.fire('styledata');
    },
    canvases() {
      return Object.values(sources).filter((source) => source.type === 'canvas');
    },
  };
  window.postMessage({ source: 'marukyu-marble-main', type: 'MAP_READY' }, '*');
}

export async function applyRendering(page, mode, limit) {
  await page.locator('#bm-button-settings-direct').click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByLabel('Template Rendering').selectOption(mode);
  if (limit !== undefined) await dialog.getByLabel('Independent tile limit').fill(String(limit));
  await dialog.getByText('Apply Settings').click();
  await dialog.waitFor({ state: 'hidden' });
}
