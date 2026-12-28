// SPDX-License-Identifier: MPL-2.0

const MAX_ENTRIES = 128;
const BYTES_PER_CANVAS = 4 * 1024 * 1024;

// Both workers draw from one viewport allowance. Divide bytes by tile count
// and entry slots by chunk count so many tiny templates still fit together.
export function sampleBudget(tiles, peers, maxCanvases) {
  const total = tiles.length + peers.length;
  const chunks = (list) => list.reduce((n, tile) => n + tile.chunks.length, 0);
  const own = chunks(tiles);
  const bytes = BYTES_PER_CANVAS * Math.min(total, maxCanvases);
  return {
    bytes: total ? Math.floor((bytes * tiles.length) / total) : 0,
    entries: own ? Math.floor((MAX_ENTRIES * own) / (own + chunks(peers))) : 0,
  };
}

// Only independent canvases need repeat observations. Drop departed tiles
// immediately and keep the admitted working set stable during large scans.
export function createSampleCache(maxCanvases) {
  const samples = new Map();
  let visible = new Set();
  let limit = 0,
    entries = MAX_ENTRIES;
  let bytes = 0;

  function remove(name) {
    const entry = samples.get(name);
    if (!entry) return;
    bytes -= entry.bytes;
    samples.delete(name);
  }

  function resize(names, budget) {
    visible = new Set(names);
    limit = Math.min(
      Math.min(visible.size, maxCanvases) * BYTES_PER_CANVAS,
      budget?.bytes ?? Infinity
    );
    entries = Math.min(MAX_ENTRIES, budget?.entries ?? MAX_ENTRIES);
    for (const [name, entry] of samples) {
      if (!visible.has(entry.tile)) remove(name);
    }
    while (bytes > limit || samples.size > entries) remove(samples.keys().next().value);
  }

  function get(name) {
    const entry = samples.get(name);
    if (!entry) return;
    samples.delete(name);
    samples.set(name, entry);
    return entry.sample;
  }

  function canCache(coords) {
    return visible.has(`${coords.tileX},${coords.tileY}`);
  }

  function put(name, coords, sample) {
    const tile = `${coords.tileX},${coords.tileY}`;
    // The viewport may have changed while the PNG was decoding.
    if (!visible.has(tile)) return;
    remove(name);
    const { data, indices, width, height } = sample.image;
    let size = data.byteLength + (indices?.byteLength ?? 0);
    if (samples.size >= entries || bytes + size > limit) return;
    // Optional change history competes for the same budget. If it does not
    // fit we can still reuse the sample to restore the complete overlay.
    const history = Math.ceil((width * height) / 4);
    const counters = sample.counterBytes;
    if (counters && bytes + size + history + counters <= limit) {
      sample.bands = new Uint16Array(counters / 2);
      size += counters;
    }
    if ((sample.trackChanges || sample.bands) && bytes + size + history <= limit) {
      sample.states = new Uint8Array(history);
      size += history;
    }
    samples.set(name, { tile, sample, bytes: size });
    bytes += size;
    return true;
  }

  return { resize, get, put, canCache };
}
