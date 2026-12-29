// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTileRoutes } from '../../src/composables/rendering/tileRoutes.js';
import { CANVAS_TILE_LIMIT } from '../../src/utils/renderingOptions.js';

function fixture() {
  const refreshed = [];
  const discarded = [];
  const map = {
    refreshTiles(source, ids) {
      assert.equal(source, 'board');
      if (ids) assert.ok(ids.length && ids.every(({ z }) => z === 11));
      refreshed.push(ids?.map(({ x }) => x) ?? 'all');
    },
    isSourceLoaded: () => false,
  };
  const routes = createTileRoutes(map, (name) => discarded.push(name));
  const tiles = Array.from({ length: 34 }, (_, x) => ({ name: `${x},0`, x, y: 0 }));
  function update(visible, canvasTileLimit, templateRenderMode = 'auto') {
    return routes.update(visible, 'board', { canvasTileLimit, templateRenderMode });
  }
  return { routes, tiles, refreshed, discarded, update };
}

test('automatic rendering respects every limit and independent mode has no 20-tile cap', () => {
  const { tiles, update } = fixture();
  assert.deepEqual(update(tiles, 1, 'independent'), tiles);
  for (let limit = 20; limit >= 1; limit--) {
    assert.deepEqual(update(tiles, limit), tiles.slice(0, limit));
  }
  assert.deepEqual(update(tiles, 20, 'composite'), []);
});

test('panning across the default 12-tile boundary only refreshes the changing coordinate', () => {
  const { tiles, routes, update, refreshed, discarded } = fixture();
  const limit = CANVAS_TILE_LIMIT.default;
  assert.equal(limit, 12);
  const visible = tiles.slice(0, limit + 1).reverse();
  const overflow = visible[0];
  const leaving = visible.at(-1);
  const initial = visible.slice(1);
  const shifted = visible.slice(0, -1);
  assert.deepEqual(update(initial, limit), initial);
  assert.deepEqual(refreshed, []);
  // The newly visible tile comes first in sort order, ahead of every incumbent.
  assert.deepEqual(update(visible, limit), initial);
  assert.deepEqual(update(initial, limit), initial);
  assert.deepEqual(update(visible, limit), initial);
  assert.deepEqual(refreshed, [[overflow.x]]);
  // Its baked texture must be replaced before an independent layer is safe.
  assert.deepEqual(update(shifted, limit), shifted.slice(1));
  assert.ok(routes.loaded({ coord: { canonical: overflow } }));
  assert.deepEqual(update(shifted, limit), shifted);
  assert.deepEqual(update(visible, limit), shifted);
  assert.deepEqual(refreshed, [[overflow.x], [overflow.x], [leaving.x]]);
  assert.deepEqual(discarded, [overflow.name, overflow.name, leaving.name]);
});

test('new raw tiles take free slots before old composites without evicting incumbents', () => {
  const {
    tiles: [a, b, c, d],
    update,
    refreshed,
    discarded,
  } = fixture();
  assert.deepEqual(update([a, b, c], 2), [a, b]);
  assert.deepEqual(update([c, d, b], 2), [b, d]);
  assert.deepEqual(refreshed, [[c.x]]);
  assert.deepEqual(discarded, [c.name]);
});

test('a promotion that reverses during a request cannot attach over a composited tile', () => {
  const {
    tiles: [a, b],
    routes,
    update,
    refreshed,
  } = fixture();
  assert.deepEqual(update([a, b], 1), [a]);
  assert.deepEqual(update([a, b], 2), [a]);
  assert.ok(routes.isReplacing(b.name));
  assert.deepEqual(update([a, b], 1), [a]);
  assert.equal(routes.loaded({ coord: { canonical: b } }), false);
  assert.ok(routes.shouldComposite(b.name, b, 'auto'));
  assert.deepEqual(refreshed, [[b.x], [b.x], [b.x]]);
});

test('deleting a composited tile resets the board cache and redraws the others once', () => {
  const {
    tiles: [a, b, c],
    routes,
    update,
    refreshed,
  } = fixture();
  update([a, b, c], 1);
  const edited = [{ ...a }, { ...b }];
  routes.setIndex(new Map(edited.map((tile) => [tile.name, tile])));
  update(edited, 1);
  update(edited, 1);
  assert.deepEqual(refreshed, [[b.x, c.x], 'all']);
  assert.equal(routes.shouldComposite(c.name, undefined, 'auto'), false);
});
