// SPDX-License-Identifier: MPL-2.0
import { addOverlayLayer } from '@/composables/rendering/overlayOrder.js';

// Canvas tiles and cropped marker continuations share source ownership.
// Never replace an unrelated layer, including one installed during a style change.
export function attachCanvas(map, entry, before) {
  const {
    id,
    canvas,
    tile: { nw, se },
  } = entry;
  const source = map.getSource(id);
  const layer = map.getLayer(id);
  if (layer && (!source || layer.source !== id)) {
    throw new Error('Template layer ID is already in use');
  }
  if (!source) {
    map.addSource(id, {
      type: 'canvas',
      canvas,
      animate: false,
      coordinates: [
        [nw.lng, nw.lat],
        [se.lng, nw.lat],
        [se.lng, se.lat],
        [nw.lng, se.lat],
      ],
    });
    entry.source = map.getSource(id);
    if (!entry.source) throw new Error('MapLibre rejected the template canvas');
  } else if (source !== entry.source && source.getCanvas?.() !== canvas) {
    throw new Error('Template source ID is already in use');
  }
  if (!layer) {
    addOverlayLayer(
      map,
      {
        id,
        type: 'raster',
        source: id,
        paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0 },
      },
      before
    );
    if (!map.getLayer(id)) throw new Error('MapLibre rejected the template layer');
  }
}

export function detachCanvas(map, entry) {
  if (!entry.canvas) return;
  try {
    const source = map.getSource(entry.id);
    if (source && (source === entry.source || source.getCanvas?.() === entry.canvas)) {
      if (map.getLayer(entry.id)?.source === entry.id) map.removeLayer(entry.id);
      map.removeSource(entry.id);
    }
  } catch {
    // The host may already have removed the entire style or map.
  } finally {
    entry.canvas.width = 0;
  }
}
