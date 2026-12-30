// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addOverlayLayer,
  alignOverlayLayers,
} from '../../src/composables/rendering/overlayOrder.js';

function mapWith(order) {
  const layers = new Map(order.map((id) => [id, { id }]));
  return {
    moves: [],
    getLayersOrder: () => order,
    getLayer: (id) => layers.get(id),
    addLayer(layer) {
      if (!layers.has(layer.id)) order.push(layer.id);
      layers.set(layer.id, layer.type === 'custom' ? { implementation: layer } : layer);
    },
    moveLayer(id, before) {
      this.moves.push(id);
      order.splice(order.indexOf(id), 1);
      order.splice(before ? order.indexOf(before) : order.length, 0, id);
    },
  };
}

test('mixed overlays stay together and below host indicators without moving a replacement layer', () => {
  const map = mapWith(['base', 'board', 'hover']);
  const raster = { id: 'mm-template-1-2', type: 'raster' };
  const shader = { id: 'mm-template-dots', type: 'custom' };
  const replaced = { id: 'mm-template-3-4', type: 'raster' };
  addOverlayLayer(map, raster);
  addOverlayLayer(map, shader);
  addOverlayLayer(map, replaced);
  map.addLayer({ ...replaced });
  const align = () => alignOverlayLayers(map, [], 'board');
  assert.equal(align(), 'hover');
  assert.deepEqual(map.getLayersOrder(), [
    'base',
    'board',
    raster.id,
    shader.id,
    'hover',
    replaced.id,
  ]);
  align();
  assert.deepEqual(map.moves, [raster.id, shader.id], 'no extra moves on the next style event');
});

test('a serialized raster-only style can end with the board and have no move API', () => {
  const map = mapWith([]);
  const overlay = { id: 'mm-template-1-2', type: 'raster' };
  addOverlayLayer(map, overlay);
  map.addLayer({ id: 'board' });
  const layers = map.getLayersOrder().map(map.getLayer);
  const { getLayer, moveLayer } = map;
  assert.equal(alignOverlayLayers({ getLayer }, layers, 'board'), undefined);
  assert.deepEqual(map.moves, []);
  alignOverlayLayers({ getLayer, moveLayer: moveLayer.bind(map) }, layers, 'board');
  assert.deepEqual(map.getLayersOrder(), ['board', overlay.id]);
});
