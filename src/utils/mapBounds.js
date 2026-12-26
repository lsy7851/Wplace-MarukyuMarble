// SPDX-License-Identifier: MPL-2.0

export function mapBounds(map) {
  try {
    const box = map?.getBounds?.();
    if (!box) return null;
    const west = box.getWest(),
      east = box.getEast(),
      south = box.getSouth(),
      north = box.getNorth();
    return [west, east, south, north].every(Number.isFinite)
      ? { west, east: east < west ? east + 360 : east, south, north }
      : null;
  } catch {
    return null;
  }
}

export function intersectsBounds(bounds, northWest, southEast) {
  if (northWest.lat < bounds.south || southEast.lat > bounds.north) return false;
  // MapLibre can report longitudes outside ±180 for wrapped copies of the world.
  const offset = 360 * Math.ceil((bounds.west - southEast.lng) / 360);
  return northWest.lng + offset <= bounds.east;
}
