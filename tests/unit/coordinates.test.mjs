// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWplaceUrl,
  isValidTileCoord,
  latLngToTile,
  parseMapPosition,
  parseWplaceUrl,
  tileToLatLng,
} from '../../src/utils/coordinates.js';
import { intersectsBounds, mapBounds } from '../../src/utils/mapBounds.js';

test('favorite links reject unrelated domains, partial numbers and out-of-range zoom', () => {
  for (const url of [
    'https://wplace.live.example.org/?lat=1&lng=2',
    'https://wplace.live/?lat=&lng=2',
    'https://wplace.live/?lat=5oops&lng=1',
    'https://wplace.live/?lat=91&lng=1',
    'https://wplace.live/?lat=0&lng=0&zoom=nope',
    'https://wplace.live/?lat=0&lng=0&zoom=23',
    'https://wplace.live/?lat=0&lng=0&zoom=-3',
  ])
    assert.equal(parseWplaceUrl(url), null, url);
  assert.deepEqual(parseWplaceUrl(buildWplaceUrl(0, 0, 17.375)), { lat: 0, lng: 0, zoom: 17.375 });
  assert.deepEqual(parseWplaceUrl('https://app.wplace.lol/?lat=0&lng=0'), { lat: 0, lng: 0 });
});

test('manual coordinates accept zeroes and boundaries but no empty or malformed fields', () => {
  for (const fields of [
    ['', '2', '1'],
    ['-90.01', '0', '1'],
    ['0', '180.1', '1'],
    ['0', '0', '-3'],
    ['5oops', '0', '1'],
    ['0', '0', '22.5'],
  ])
    assert.equal(parseMapPosition(...fields), null);
  for (const [lat, lng, zoom] of [
    [-90, -180, -2],
    [90, 180, 22],
    [-30.125, 180, 0],
  ]) {
    assert.deepEqual(parseMapPosition(lat, lng, zoom), { lat, lng, zoom });
  }
});

test('tile and pixel boundaries round-trip through map coordinates', () => {
  for (const point of [
    [0, 0, 0, 0],
    [1024, 1024, 0, 0],
    [1023, 1023, 999, 999],
    [2047, 2047, 999, 999],
  ]) {
    assert.ok(isValidTileCoord(...point));
    const { lat, lng } = tileToLatLng(...point);
    const { tileX, tileY, pixelX, pixelY } = latLngToTile(lat, lng);
    // Rounding a tiny negative Mercator offset at the north edge produces -0.
    assert.ok([tileX, tileY, pixelX, pixelY].every((value, i) => value === point[i]));
  }
  for (const point of [
    [2048, 0, 0, 0],
    [0, -1, 0, 0],
    [0, 0, 1000, 0],
    [0, 0, 0, 0.5],
  ]) {
    assert.ok(!isValidTileCoord(...point));
  }
});

test('wrapped viewports include both sides of the date line and reject distant tiles', () => {
  const box = mapBounds({
    getBounds: () => ({
      getWest: () => 175,
      getEast: () => -175,
      getNorth: () => 5,
      getSouth: () => -5,
    }),
  });
  assert.deepEqual(box, { west: 175, east: 185, north: 5, south: -5 });
  const visible = (lng, lat) => intersectsBounds(box, { lng, lat }, { lng: lng + 1, lat: lat - 1 });
  assert.ok(visible(179, 0) && visible(-179, 0) && visible(541, 0));
  assert.ok(!visible(0, 0) && !visible(179, 10));
  assert.equal(mapBounds(null), null);
  assert.equal(
    mapBounds({
      getBounds() {
        throw new Error('Not ready');
      },
    }),
    null
  );
});
