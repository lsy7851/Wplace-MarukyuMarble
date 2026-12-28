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

  // Reserve all histories together after proving the chunks are disjoint.
  // An eviction during an asynchronous decode invalidates the entire plan.
  function track(plans) {
    const pending = [];
    let extra = 0;
    for (const { name, sample, counterBytes = 0 } of plans) {
      const entry = samples.get(name);
      if (!entry || entry.sample !== sample) return false;
      if (sample.states) continue;
      const { width, height } = sample.image;
      const history = Math.ceil((width * height) / 4);
      extra += history + counterBytes;
      if (bytes + extra > limit) return false;
      pending.push({ entry, history, counterBytes });
    }
    for (const { entry, history, counterBytes } of pending) {
      entry.sample.states = new Uint8Array(history);
      if (counterBytes) entry.sample.bands = new Uint16Array(counterBytes / 2);
      entry.bytes += history + counterBytes;
    }
    bytes += extra;
    return true;
  }

  function put(name, coords, sample) {
    const tile = `${coords.tileX},${coords.tileY}`;
    // The viewport may have changed while the PNG was decoding.
    if (!visible.has(tile)) return;
    remove(name);
    const { data, indices } = sample.image;
    const size = data.byteLength + (indices?.byteLength ?? 0);
    if (samples.size >= entries || bytes + size > limit) return;
    samples.set(name, { tile, sample, bytes: size });
    bytes += size;
    // A single template can still patch its dots without counters.
    const { counterBytes } = sample;
    if (counterBytes && track([{ name, sample, counterBytes }])) return true;
    if (sample.trackChanges) track([{ name, sample }]);
    return true;
  }

  return { resize, get, put, canCache, track };
}
