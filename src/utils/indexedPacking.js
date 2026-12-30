// SPDX-License-Identifier: MPL-2.0
// Reversible transforms on palette indices. The envelope and optional
// DEFLATE layer are handled separately in indexedTile.js.
const RUNS = 1;
const COPIES = 4;
const EDGES = 8;
export const invalidIndexedTile = () => new Error('Invalid indexed template tile.');

export function checkPacking(mode, colors) {
  if (![0, RUNS, COPIES, EDGES].includes(mode)) throw invalidIndexedTile();
  if ((mode === COPIES || mode === EDGES) && colors > 128) throw invalidIndexedTile();
}

// Each run is a palette index followed by length - 1 as unsigned LEB128.
// Abandon the pass early on dense/dithered art, where DEFLATE alone wins.
function runsFor(indices, budget) {
  const runs = new Uint8Array(Math.min(Math.floor(indices.length / 4), budget));
  let end = 0;
  for (let i = 0; i < indices.length; ) {
    if (end + 4 > runs.length) return;
    const start = i;
    const value = indices[i++];
    while (i < indices.length && indices[i] === value) i++;
    runs[end++] = value;
    let length = i - start - 1;
    while (length >= 128) {
      runs[end++] = 128 | (length & 127);
      length >>>= 7;
    }
    runs[end++] = length;
  }
  return runs.subarray(0, end);
}

function expandRuns(runs, size, colors) {
  const output = new Uint8Array(size);
  let end = 0;
  for (let i = 0; i < runs.length; ) {
    const value = runs[i++];
    if (value >= colors) throw invalidIndexedTile();
    let length = 0,
      shift = 0,
      byte;
    do {
      if (i === runs.length || shift > 14) throw invalidIndexedTile();
      byte = runs[i++];
      length |= (byte & 127) << shift;
      shift += 7;
    } while (byte & 128);
    const next = end + length + 1;
    if (next > size) throw invalidIndexedTile();
    if (length < 6) {
      while (end < next) output[end++] = value;
    } else {
      output.fill(value, end, next);
      end = next;
    }
  }
  if (end !== size) throw invalidIndexedTile();
  return output;
}

// Each literal is still an entire 8-bit palette index. Use the remaining
// codes only for palettes with <=128 entries. Copy lengths 2..33 from
// left, above-right, above-left, or 2..(161-colors) from the row above.
// Distances refer to the linear index stream and may overlap or wrap rows.
function copiesFor(indices, width, colors) {
  const distances = [1, width - 1, width + 1, width];
  const packet = new Uint8Array(Math.floor(indices.length / 4));
  let end = 0;
  for (let i = 0; i < indices.length; ) {
    if (end >= packet.length) return;
    let length = 1;
    let code = indices[i];
    for (let j = 3; j >= 0; j--) {
      const distance = distances[j];
      if (!distance || i < distance || indices[i] !== indices[i - distance]) continue;
      const limit = Math.min(indices.length - i, j === 3 ? 161 - colors : 33);
      if (limit <= length) break;
      let n = 1;
      while (n < limit && indices[i + n] === indices[i + n - distance]) n++;
      if (n > length) {
        length = n;
        code = colors + j * 32 + n - 2;
      }
    }
    packet[end++] = code;
    i += length;
  }
  return packet.subarray(0, end);
}

function expandCopies(bytes, width, height, colors) {
  const distances = [1, width - 1, width + 1, width];
  const indices = new Uint8Array(width * height);
  let end = 0;
  for (let i = 0; i < bytes.length; i++) {
    const code = bytes[i] - colors;
    if (code < 0) {
      if (end >= indices.length) throw invalidIndexedTile();
      indices[end++] = bytes[i];
      continue;
    }
    const group = Math.min(3, code >>> 5);
    const distance = distances[group];
    const next = end + code - group * 32 + 2;
    if (!distance || end < distance || next > indices.length) throw invalidIndexedTile();
    while (end < next) {
      indices[end] = indices[end - distance];
      end++;
    }
  }
  if (end !== indices.length) throw invalidIndexedTile();
  return indices;
}

// For longer pieces of pixel art, an edge often shifts a few columns
// between rows. The three groups of 32 codes after the palette reference
// a same-color run on the preceding row, starting at column x, x+1 or x+2. Encode a
// signed correction (-16..15) to its exclusive right edge with ZigZag.
// Remaining codes extend the last color. No run crosses a row boundary.
function edgesFor(indices, width, colors) {
  const out = new Uint8Array(Math.floor(indices.length / 4));
  const ends = new Uint16Array(width);
  const repeat = colors + 96;
  let pos = 0;
  for (let row = 0; row < indices.length; row += width) {
    for (let x = 0; x < width; ) {
      if (pos === out.length) return;
      const start = x;
      const color = indices[row + x++];
      while (x < width && indices[row + x] === color) x++;
      let code = color;
      if (row) {
        for (let j = 0; j < 3 && start + j < width; j++) {
          const ref = start + j;
          if (indices[row - width + ref] !== color) continue;
          const diff = x - ends[ref];
          if (diff < -16 || diff > 15) continue;
          code = colors + 32 * j + ((diff << 1) ^ (diff >> 31));
          break;
        }
      }
      out[pos++] = code;
      if (code === color) {
        let left = x - start - 1;
        while (left > 0) {
          if (pos === out.length) return;
          const n = Math.min(256 - repeat, left);
          out[pos++] = repeat + n - 1;
          left -= n;
        }
      }
      // Only unvisited columns still need the preceding row's endpoints.
      for (let i = start; i < x; i++) ends[i] = x;
    }
  }
  return out.subarray(0, pos);
}

function expandEdges(bytes, width, height, colors) {
  const out = new Uint8Array(width * height);
  const ends = new Uint16Array(width);
  let pos = 0;
  for (let row = 0; row < out.length; row += width) {
    let x = 0;
    while (x < width) {
      if (pos === bytes.length) throw invalidIndexedTile();
      const code = bytes[pos++] - colors;
      let end, color;
      if (code < 0) {
        color = code + colors;
        end = x + 1;
        while (pos < bytes.length && bytes[pos] >= colors + 96)
          end += bytes[pos++] - (colors + 96) + 1;
      } else {
        const ref = x + (code >> 5);
        if (code >= 96 || !row || ref >= width) throw invalidIndexedTile();
        color = out[row - width + ref];
        end = ends[ref] + (((code >> 1) & 15) ^ -(code & 1));
      }
      if (end <= x || end > width || (x > 0 && out[row + x - 1] === color))
        throw invalidIndexedTile();
      while (x < end) {
        out[row + x] = color;
        ends[x++] = end;
      }
    }
  }
  if (pos !== bytes.length) throw invalidIndexedTile();
  return out;
}

// A small deterministic sample avoids an expensive copy search on noise
// and dithering. A poor prediction can only change the packet size.
function repeated(indices, width) {
  if (indices.length < 16) return false;
  const step = Math.max(1, Math.floor(indices.length / 256));
  let score = 0;
  for (let i = 1; i < indices.length; i += step) {
    const same = indices[i] === indices[i - 1] || (i >= width && indices[i] === indices[i - width]);
    score += same ? 1 : -1;
  }
  return score > 0;
}

export function packIndices(indices, width, count) {
  let mode = 0;
  let body = indices;
  if (repeated(indices, width)) {
    // A handful of runs covers solid backgrounds cheaply. Otherwise use
    // neighboring rows when the palette leaves enough unused literal codes.
    const runs = runsFor(indices, count <= 128 ? 128 : indices.length);
    if (runs) {
      mode = RUNS;
      body = runs;
    } else if (count <= 128) {
      // Direct copies favor small tiles. On larger sprites the repeated
      // edge corrections give DEFLATE a more compact stream to work on.
      const small = indices.length <= 16384;
      const packed = (small ? copiesFor : edgesFor)(indices, width, count);
      if (packed) {
        mode = small ? COPIES : EDGES;
        body = packed;
      }
    }
  }

  // Short copy sequences rarely benefit from starting another stream.
  return { mode, body, compress: body.length >= (mode === COPIES ? 512 : 256) };
}

export function unpackIndices(bytes, width, height, colors, mode) {
  if (mode === RUNS) return expandRuns(bytes, width * height, colors);
  if (mode === COPIES) return expandCopies(bytes, width, height, colors);
  if (mode === EDGES) return expandEdges(bytes, width, height, colors);
  if (bytes.length !== width * height) throw invalidIndexedTile();
  if (colors < 256) {
    for (let i = 0; i < bytes.length; i++) if (bytes[i] >= colors) throw invalidIndexedTile();
  }
  return bytes;
}
