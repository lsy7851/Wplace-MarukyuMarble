// SPDX-License-Identifier: MPL-2.0

// Track the installed objects, not only their names. Another style or
// extension can reuse a layer ID after removing one of ours.
const installed = new WeakSet();

export function addOverlayLayer(map, layer, before) {
  map.addLayer(layer, before);
  const current = map.getLayer(layer.id);
  if (current) installed.add(current.implementation ?? current);
}

// A paint mode change can move the board above existing, still valid
// canvases. Keep their pixels and textures, and leave host controls on top.
export function alignOverlayLayers(map, layers, boardId) {
  // Custom WebGL layers are missing from the serialized style.
  const order = map.getLayersOrder?.() ?? layers.map(({ id }) => id);
  const board = order.indexOf(boardId);
  if (board < 0) return;
  const overlays = [];
  let before;
  for (const [i, id] of order.entries()) {
    const layer = id.startsWith('mm-template-') && map.getLayer(id);
    if (layer && installed.has(layer.implementation ?? layer)) overlays.push(id);
    else if (i > board) before ??= id;
  }
  if (map.moveLayer && overlays.some((id, i) => order[board + 1 + i] !== id)) {
    for (const id of overlays) map.moveLayer(id, before);
  }
  return before;
}
