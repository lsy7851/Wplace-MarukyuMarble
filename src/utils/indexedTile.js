// SPDX-License-Identifier: MPL-2.0
import { indexColors } from '@/workers/templateDots.js';

// The same bytes are used in IndexedDB and in i8: archive entries.
// [version, flags, width (BE16), height (BE16), colors - 1], RGBA table, indices.
export const INDEXED_TILE = 'application/x-marukyu-indexed';
const HEADER = 7;
const RUNS = 1;
const DEFLATE = 2;
const invalid = () => new Error('Invalid indexed template tile.');

function checkSize(width, height) {
  if (![width, height].every((n) => Number.isInteger(n) && n > 0 && n <= 1000)) throw invalid();
}

// Keep guides, sub-threshold alpha and premultiplication-sensitive colors on
// the existing PNG path. Never quantize a photo to fit a 256-entry table.
function plainPalette(data) {
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (alpha === 0 && !(data[i] | data[i + 1] | data[i + 2])) continue;
    if (alpha !== 255 || (data[i] === 222 && data[i + 1] === 250 && data[i + 2] === 206))
      return false;
  }
  return true;
}

export function indexTile(image) {
  const tile = indexColors(image, 0);
  if (tile.indices && plainPalette(tile.data)) return tile;
}

// Each run is a palette index followed by length - 1 as unsigned LEB128.
// Abandon the pass early on dense/dithered art, where DEFLATE alone wins.
function runsFor(indices) {
  const runs = new Uint8Array(Math.floor(indices.length / 4));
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
    if (value >= colors) throw invalid();
    let length = 0,
      shift = 0,
      byte;
    do {
      if (i === runs.length || shift > 14) throw invalid();
      byte = runs[i++];
      length |= (byte & 127) << shift;
      shift += 7;
    } while (byte & 128);
    const next = end + length + 1;
    if (next > size) throw invalid();
    if (length < 6) {
      while (end < next) output[end++] = value;
    } else {
      output.fill(value, end, next);
      end = next;
    }
  }
  if (end !== size) throw invalid();
  return output;
}

export async function encodeIndexed({ width, height, data, indices }) {
  checkSize(width, height);
  const count = data.length / 4;
  if (!Number.isInteger(count) || count < 1 || count > 256 || indices.length !== width * height)
    throw invalid();
  // Small tiles can finish in a single synchronous pass. Starting a pair
  // of stream codecs costs more than copying a few hundred run bytes.
  const runs =
    indices.length >= 32768 || indices.length <= 1024 || count === 1 ? runsFor(indices) : undefined;
  let flags = runs ? RUNS : 0;
  let body = runs ?? indices;
  if (body.length >= 256 && typeof CompressionStream === 'function') {
    const codec = new CompressionStream('deflate');
    const [, compressed] = await Promise.all([
      writeBytes(codec, body),
      new Response(codec.readable).arrayBuffer(),
    ]);
    if (compressed.byteLength < body.length) {
      flags |= DEFLATE;
      body = compressed;
    }
  }
  const header = Uint8Array.of(1, flags, width >> 8, width, height >> 8, height, count - 1);
  return new Blob([header, data, body], { type: INDEXED_TILE });
}

// Validate dimensions before allocating a pixel buffer. Stop reading as soon
// as a stream exceeds one byte per declared cell, even for a compressed bomb.
export function indexedHeader(bytes, length = bytes.length) {
  if (bytes.length < HEADER || bytes[0] !== 1 || bytes[1] > (RUNS | DEFLATE)) throw invalid();
  const width = (bytes[2] << 8) | bytes[3];
  const height = (bytes[4] << 8) | bytes[5];
  checkSize(width, height);
  const colors = bytes[6] + 1;
  const start = HEADER + colors * 4;
  if (length <= start || length > start + width * height) throw invalid();
  return { width, height, colors, start, flags: bytes[1] };
}

// Feed typed arrays directly. Start the reader alongside the writer so
// backpressure cannot stall a full tile, and bound each inflate input.
async function writeBytes(codec, bytes, step = bytes.length) {
  const writer = codec.writable.getWriter();
  for (let i = 0; i < bytes.length; i += step) await writer.write(bytes.subarray(i, i + step));
  await writer.close();
}

async function inflate(bytes, limit) {
  const codec = new DecompressionStream('deflate');
  const [, result] = await Promise.all([
    writeBytes(codec, bytes, 64 * 1024),
    readBounded(codec.readable.getReader(), limit),
  ]);
  return result;
}

async function readBounded(reader, limit) {
  const output = new Uint8Array(limit);
  let end = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return output.subarray(0, end);
    if (end + value.length > limit) {
      await reader.cancel();
      throw invalid();
    }
    output.set(value, end);
    end += value.length;
  }
}

export async function decodeIndexed(source) {
  const bytes = source instanceof Blob ? new Uint8Array(await source.arrayBuffer()) : source;
  const { width, height, colors, start, flags } = indexedHeader(bytes);
  const data = new Uint8ClampedArray(bytes.subarray(HEADER, start));
  if (!plainPalette(data)) throw invalid();
  const size = width * height;
  let indices = bytes.subarray(start);
  if (flags & DEFLATE) {
    try {
      indices = await inflate(indices, size);
    } catch {
      throw invalid();
    }
  }
  if (flags & RUNS) indices = expandRuns(indices, size, colors);
  else {
    if (indices.length !== size) throw invalid();
    if (colors < 256) {
      for (let i = 0; i < size; i++) if (indices[i] >= colors) throw invalid();
    }
    // Palette and indices must have independent, tightly sized buffers for
    // transfer to a texture worker. Never detach the caller's archive bytes.
    if (!(flags & DEFLATE)) indices = new Uint8Array(indices);
  }
  return { width, height, data, indices };
}

// Counts and thumbnails never need the 3x surface. Area coordinates, if
// supplied, are already relative to this tile and clipped to its bounds.
export function indexedStats({ width, height, data, indices }, area) {
  const counts = new Uint32Array(data.length / 4);
  const left = area?.x ?? 0;
  const top = area?.y ?? 0;
  const w = area?.width ?? width;
  const h = area?.height ?? height;
  for (let y = top; y < top + h; y++) {
    const end = y * width + left + w;
    for (let i = end - w; i < end; i++) counts[indices[i]]++;
  }
  const colors = new Map();
  let transparentPixelCount = 0;
  for (let i = 0; i < counts.length; i++) {
    if (!counts[i]) continue;
    const offset = 4 * i;
    if (!data[offset + 3]) transparentPixelCount += counts[i];
    else {
      const key = (data[offset] << 16) | (data[offset + 1] << 8) | data[offset + 2];
      colors.set(key, (colors.get(key) ?? 0) + counts[i]);
    }
  }
  return {
    colors,
    transparentPixelCount,
    validPixelCount: w * h - transparentPixelCount,
    exact: true,
  };
}

export function densePixels({ width, height, data, indices }) {
  const result = new ImageData(width, height);
  const pixels = new Uint32Array(result.data.buffer);
  const palette = new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4);
  for (let i = 0; i < pixels.length; i++) pixels[i] = palette[indices[i]];
  return result;
}
