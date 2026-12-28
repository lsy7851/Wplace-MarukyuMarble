// SPDX-License-Identifier: MPL-2.0

const MAX_ENTRIES = 128;
const BYTES_PER_CANVAS = 4 * 1024 * 1024;

// Only independent canvases need repeat observations. Drop departed tiles
// immediately and keep the admitted working set stable during large scans.
export function createSampleCache(maxCanvases) {
  const samples = new Map();
  let visible = new Set();
  let limit = 0;
  let bytes = 0;

  function remove(name) {
    const entry = samples.get(name);
    if (!entry) return;
    bytes -= entry.bytes;
    samples.delete(name);
  }

  function resize(names) {
    visible = new Set(names);
    limit = Math.min(visible.size, maxCanvases) * BYTES_PER_CANVAS;
    for (const [name, entry] of samples) {
      if (!visible.has(entry.tile)) remove(name);
    }
    while (bytes > limit) remove(samples.keys().next().value);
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
    if (samples.size >= MAX_ENTRIES || bytes + size > limit) return;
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
  }

  return { resize, get, put, canCache };
}
