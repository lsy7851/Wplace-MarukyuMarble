// SPDX-License-Identifier: MPL-2.0

// One band contains at most 32,000 board cells. Its three counts and two
// first-error positions (one-based, relative to the band) fit in Uint16.
const ROWS = 32;
const FIELDS = 5;
const KINDS = ['missing', 'painted', 'wrong'];

// Small disjoint chunks can share a tile without sharing history. Align
// their cells to the board grid and clip the first and last ones to the art.
export function subtileGrid(image, coords) {
  const left = coords.pixelX % ROWS;
  const top = coords.pixelY % ROWS;
  const columns = Math.ceil((left + image.width) / ROWS);
  const count = columns * Math.ceil((top + image.height) / ROWS);
  return { left, top, columns, count };
}

export function subtileAt({ grid, image }, index) {
  const left = (index % grid.columns) * ROWS - grid.left;
  const top = Math.floor(index / grid.columns) * ROWS - grid.top;
  const x = Math.max(0, left);
  const y = Math.max(0, top);
  return {
    x,
    y,
    index,
    width: Math.min(image.width, left + ROWS) - x,
    height: Math.min(image.height, top + ROWS) - y,
  };
}

export function bandBytes(image, grid) {
  return (grid?.count ?? Math.ceil(image.height / ROWS)) * (image.data.length / 4) * FIELDS * 2;
}

// Counts and painting share the same palette, alpha rules and two-bit state.
// When repainting neighboring crosshair arms, leave their counters untouched.
export function visitRegion(sample, keys, region, coords, options, base) {
  const { image, states, bands } = sample;
  const { width, indices } = image;
  const { x: left, y: start } = region;
  if (base !== undefined) bands.fill(0, base, base + keys.length * FIELDS);
  for (let y = start; y < start + region.height; y++) {
    const painter = options?.rows?.[y] ?? options;
    for (let x = left, p = y * width + left; x < left + region.width; x++, p++) {
      const index = indices[p];
      const key = keys[index];
      if (!key) continue;
      const state = (states[p >> 2] >> ((p & 3) * 2)) & 3;
      if (base !== undefined) {
        const at = base + index * FIELDS;
        bands[at + state]++;
        if (state !== 1) {
          const first = at + (state === 0 ? 3 : 4);
          if (!bands[first]) bands[first] = p - start * width + 1;
        }
      }
      if (painter?.errorMap && !options.disabled.has(key)) {
        painter.errorMap.mark(coords.pixelX + x, coords.pixelY + y, KINDS[state]);
      }
      painter?.enhancement?.mark(x, y, key, KINDS[state]);
    }
  }
}

// The two-bit comparison already classified the whole board. Recount only
// dirty subtiles, or full-width bands on the single-template path.
export function countBands(sample, regions, coords, stats, options) {
  const { image, bands, grid } = sample;
  const { width, height, data } = image;
  const stride = (data.length / 4) * FIELDS;
  const keys = [];
  for (let i = 0; i < data.length; i += 4) {
    const key = `${data[i]},${data[i + 1]},${data[i + 2]}`;
    keys.push(data[i + 3] < 64 || key === '222,250,206' ? null : key);
  }
  if (grid) {
    for (const region of regions) {
      visitRegion(sample, keys, region, coords, undefined, region.index * stride);
    }
  } else {
    for (let start = 0, base = 0; start < height; start += ROWS, base += stride) {
      const end = Math.min(height, start + ROWS);
      let dirty = regions.some((r) => r.y < end && r.y + r.height > start);
      if (!dirty && options.rows) {
        for (let y = start; y < end && !dirty; y++) dirty = !!options.rows[y];
      }
      if (dirty)
        visitRegion(
          sample,
          keys,
          { x: 0, y: start, width, height: end - start },
          coords,
          options,
          base
        );
    }
  }

  // Multiple RGBA entries can refer to one RGB statistic. Merge in board
  // order, including when an edit removes the previous first destination.
  function earliest(current, pos, start) {
    if (!pos) return current;
    const x = coords.pixelX + ((pos - 1) % width);
    const y = coords.pixelY + start + Math.floor((pos - 1) / width);
    if (current && (current[1] < y || (current[1] === y && current[0] <= x))) return current;
    return [x, y];
  }
  for (const [index, key] of keys.entries()) {
    if (!key) continue;
    const color = (stats.colorBreakdown[key] ??= {
      required: 0,
      painted: 0,
      wrong: 0,
      missing: 0,
      firstWrongPixel: null,
      firstMissingPixel: null,
    });
    for (let block = 0, at = index * FIELDS; at < bands.length; block++, at += stride) {
      const missing = bands[at],
        painted = bands[at + 1],
        wrong = bands[at + 2];
      if (!missing && !painted && !wrong) continue;
      const start = grid
        ? Math.max(0, Math.floor(block / grid.columns) * ROWS - grid.top)
        : block * ROWS;
      color.missing += missing;
      color.painted += painted;
      color.wrong += wrong;
      color.required += missing + painted + wrong;
      color.firstMissingPixel = earliest(color.firstMissingPixel, bands[at + 3], start);
      color.firstWrongPixel = earliest(color.firstWrongPixel, bands[at + 4], start);
      stats.missing += missing;
      stats.painted += painted;
      stats.wrong += wrong;
      stats.required += missing + painted + wrong;
    }
  }
  return keys;
}
