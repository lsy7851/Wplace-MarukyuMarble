// SPDX-License-Identifier: MPL-2.0

const MAX_ENTRIES = 128;
const BYTES_PER_CANVAS = 4 * 1024 * 1024;

// A sample can have several views of the same storage. Transfer each buffer
// just once, both on the way out of a worker and when forwarding it.
export function sampleBuffers(entries) {
  const buffers = new Set();
  for (const { sample } of entries.values()) {
    const { image, states, bands } = sample;
    for (const view of [image.data, image.indices, states, bands]) {
      if (view) buffers.add(view.buffer);
    }
  }
  return [...buffers];
}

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

  // Move a single idle coordinate, or drain the helper before it stops.
  // Plain RGBA can be an ImageData. Send its typed array explicitly so the
  // browser transfers its storage instead of serializing another image.
  function take(tile) {
    const moved = new Map();
    for (const [name, entry] of samples) {
      if (tile !== undefined && entry.tile !== tile) continue;
      remove(name);
      const { width, height, data, indices } = entry.sample.image;
      entry.sample.image = { width, height, data, indices };
      moved.set(name, entry);
    }
    return moved;
  }

  // Preserve the existing counters, grid, history and paint revision as
  // a unit. The viewport or our budget may have changed during the move.
  function adopt(moved) {
    for (const [name, entry] of moved) {
      if (!visible.has(entry.tile) || samples.has(name)) continue;
      if (samples.size >= entries || bytes + entry.bytes > limit) continue;
      samples.set(name, entry);
      bytes += entry.bytes;
    }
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

  return { resize, get, put, canCache, track, take, adopt };
}
