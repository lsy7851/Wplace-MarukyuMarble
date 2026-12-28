// SPDX-License-Identifier: MPL-2.0

// One band contains at most 32,000 board cells. Its three counts and two
// first-error positions (one-based, relative to the band) fit in Uint16.
const ROWS = 32;
const FIELDS = 5;
const KINDS = ['missing', 'painted', 'wrong'];

export function bandBytes(image) {
  return Math.ceil(image.height / ROWS) * (image.data.length / 4) * FIELDS * 2;
}

// The two-bit comparison already classified the whole board. Recount only
// bands that changed or must supply neighboring arms for a canvas repair.
export function countBands(sample, regions, coords, stats, options) {
  const { image, states, bands } = sample;
  const { width, height, indices, data } = image;
  const stride = (data.length / 4) * FIELDS;
  const keys = [];
  for (let i = 0; i < data.length; i += 4) {
    const key = `${data[i]},${data[i + 1]},${data[i + 2]}`;
    keys.push(data[i + 3] < 64 || key === '222,250,206' ? null : key);
  }
  for (let start = 0, base = 0; start < height; start += ROWS, base += stride) {
    const end = Math.min(height, start + ROWS);
    let dirty = regions.some((r) => r.y < end && r.y + r.height > start);
    if (!dirty && options.rows) {
      for (let y = start; y < end && !dirty; y++) dirty = !!options.rows[y];
    }
    if (!dirty) continue;
    bands.fill(0, base, base + stride);
    for (let y = start; y < end; y++) {
      const { errorMap, enhancement } = options.rows?.[y] ?? options;
      for (let x = 0, p = y * width; x < width; x++, p++) {
        const index = indices[p];
        const key = keys[index];
        if (!key) continue;
        const state = (states[p >> 2] >> ((p & 3) * 2)) & 3;
        const at = base + index * FIELDS;
        bands[at + state]++;
        if (state !== 1) {
          const first = at + (state === 0 ? 3 : 4);
          if (!bands[first]) bands[first] = p - start * width + 1;
        }
        if (errorMap && !options.disabled.has(key)) {
          errorMap.mark(coords.pixelX + x, coords.pixelY + y, KINDS[state]);
        }
        enhancement?.mark(x, y, key, KINDS[state]);
      }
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
    for (let start = 0, at = index * FIELDS; start < height; start += ROWS, at += stride) {
      const missing = bands[at],
        painted = bands[at + 1],
        wrong = bands[at + 2];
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
}
