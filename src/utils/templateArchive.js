/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * Original work Copyright (c) SwingTheVine
 * Derived from works by Hao-1337 and pixelkat5
 * Modified work Copyright (c) Seris0
 * Modified work Copyright (c) 2025 lsy7851 and Marukyu Marble Contributors
 */

import {
  decodeIndexed,
  densePixels,
  indexedHeader,
  indexedStats,
  indexTile,
  INDEXED_TILE,
} from '@/utils/indexedTile.js';
import { compactPng, pngCenters, readDots, toPng } from '@/utils/tilePng.js';
import { mergePalette } from '@/workers/templatePixels.js';
import { areaFields, normalizeRegions, validBox } from '@/utils/areaGeometry.js';
import { measureArea, validArea } from '@/utils/workArea.js';
import { Template } from '@/models/Template.js';
import { version } from '@@/package.json';

// Blue/Skirk already use schemaVersion (with several different values).
// Version the Marukyu envelope independently of that field and the build.
export const FORMAT_VERSION = 2;

export function archiveVersion(data) {
  if (!Object.hasOwn(data ?? {}, 'formatVersion')) return 1;
  if (data.formatVersion === 1 || data.formatVersion === FORMAT_VERSION) return data.formatVersion;
  throw new Error('Unsupported template file version. Update Marukyu Marble before importing.');
}

const size = Template.TILE_SIZE;
const step = Template.SHREAD_SIZE;

function parseCoords(value) {
  const parts = Array.isArray(value) ? value : String(value).split(',');
  if (parts.length !== 4 || parts.some((part) => !/^\d+$/.test(String(part).trim()))) {
    throw new Error('Invalid template coordinates');
  }
  const coords = parts.map(Number);
  if (!Template.validateCoordinates(...coords)) throw new Error('Coordinates outside the map');
  return coords;
}

function colors(values = []) {
  if (!Array.isArray(values)) throw new Error('Invalid color list');
  return values.map((value) => {
    const rgb = String(value).split(',').map(Number);
    if (
      rgb.length !== 3 ||
      rgb.some((channel) => !Number.isInteger(channel) || channel < 0 || channel > 255)
    ) {
      throw new Error('Invalid RGB color');
    }
    return rgb.join(',');
  });
}

const INDEXED_PREFIX = 'i8:';

function decodeBytes(base64) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(base64);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function pngHeader(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 24 || view.getUint32(0) !== 0x89504e47 || view.getUint32(12) !== 0x49484452)
    throw new Error('Expected a PNG tile');
  return { width: view.getUint32(16) / step, height: view.getUint32(20) / step };
}

function decodeTile(key, value, format) {
  const [tx, ty, px, py] = parseCoords(key);
  if (typeof value !== 'string') throw new Error('Expected a PNG tile');
  const indexed = value.startsWith(INDEXED_PREFIX);
  const base64 = indexed
    ? value.slice(INDEXED_PREFIX.length)
    : value.replace(/^data:image\/png;base64,/i, '');
  if (
    indexed &&
    (format !== FORMAT_VERSION || base64.length > 4 * Math.ceil((7 + 256 * 4 + size * size) / 3))
  )
    throw new Error('Invalid indexed template tile.');
  const bytes = decodeBytes(base64);
  const { width, height } = indexed ? indexedHeader(bytes) : pngHeader(bytes);
  if (
    ![width, height].every(Number.isInteger) ||
    width <= 0 ||
    height <= 0 ||
    width + px > size ||
    height + py > size
  ) {
    throw new Error('Invalid tile dimensions');
  }
  return {
    key: Template.getTileKey(tx, ty, px, py),
    x: tx * size + px,
    y: ty * size + py,
    width,
    height,
    blob: new Blob([bytes], { type: indexed ? INDEXED_TILE : 'image/png' }),
  };
}

// A sync copy and a local backup can legitimately use different encodings.
// Only compare logical pixels if no additional marks or guide cells are lost.
export async function comparablePixels(key, value) {
  const { blob } = decodeTile(key, value, FORMAT_VERSION);
  if (blob.type === INDEXED_TILE) return densePixels(await decodeIndexed(blob));
  const pixels = await readDots(blob);
  return pixels && indexTile(pixels) ? pixels : undefined;
}

// The outer bounds alone cannot detect a missing middle tile or a partial row.
// Use the same grid as image creation, including regions that are fully transparent.
function validateTiles(chunks, coords, width, height) {
  const byKey = new Map(chunks.map((tile) => [tile.key, tile]));
  if (byKey.size !== chunks.length) throw new Error('Duplicate image tiles');
  const tiles = new Map();
  for (const region of Template.regions(coords, width, height)) {
    const tile = byKey.get(region.key);
    if (!tile) throw new Error(`Missing image tile ${region.key}`);
    if (tile.width !== region.width || tile.height !== region.height) {
      throw new Error(`Incorrect image tile size at ${region.key}`);
    }
    tiles.set(region.key, tile.blob);
  }
  if (tiles.size !== byKey.size) throw new Error('Unexpected image tiles');
  return tiles;
}

// Only the thumbnail and palette see these sampled pixels. Leave every
// original PNG byte in storage, including noncentral and guide cells.
function pngStats({ width, height, data }, area) {
  const colors = new Map();
  const left = area?.x ?? 0;
  const top = area?.y ?? 0;
  const right = left + (area?.width ?? width);
  const bottom = top + (area?.height ?? height);
  let validPixelCount = 0;
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const i = (y * width + x) * 4;
      const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      if (data[i + 3] < 64 || rgb === 0xdeface) continue;
      colors.set(rgb, (colors.get(rgb) ?? 0) + 1);
      validPixelCount++;
    }
  }
  return { validPixelCount, colors };
}

// Sample at most 128² pixel centers in global image coordinates so a tile
// boundary never leaves a seam. Indexed tiles need no full-size RGBA copy.
function previewBuilder(width, height) {
  const scale = Math.min(1, 128 / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const image = new ImageData(w, h);
  const pixels = new Uint32Array(image.data.buffer);
  const columns = Array.from({ length: w }, (_, i) => Math.floor(((i + 0.5) * width) / w));
  const rows = Array.from({ length: h }, (_, i) => Math.floor(((i + 0.5) * height) / h));

  function draw(tile, dx, dy) {
    const { data, indices } = tile;
    const source = new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4);
    for (let y = 0; y < h; y++) {
      const py = rows[y] - dy;
      if (py < 0 || py >= tile.height) continue;
      for (let x = 0; x < w; x++) {
        const px = columns[x] - dx;
        if (px < 0 || px >= tile.width) continue;
        const cell = py * tile.width + px;
        const index = indices ? indices[cell] : cell;
        const i = index * 4;
        if (data[i + 3] < 64 || (data[i] === 222 && data[i + 1] === 250 && data[i + 2] === 206))
          continue;
        pixels[y * w + x] = source[index];
      }
    }
  }

  function url() {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').putImageData(image, 0, 0);
    return canvas.toDataURL('image/png');
  }

  return { draw, url };
}

async function scanTile(tile, palette, preview, left, top, area) {
  const { blob, width, height } = tile;
  const indexed = blob.type === INDEXED_TILE;
  const image = indexed ? await decodeIndexed(blob) : await pngCenters(blob, width, height);
  const count = indexed ? indexedStats : pngStats;
  const dx = tile.x - left;
  const dy = tile.y - top;
  const stats = count(image);
  mergePalette(palette, stats.colors);
  if (area) {
    const x = Math.max(0, area.x - dx);
    const y = Math.max(0, area.y - dy);
    const w = Math.min(width, area.x + area.width - dx) - x;
    const h = Math.min(height, area.y + area.height - dy) - y;
    if (w > 0 && h > 0) {
      mergePalette(area.colorPalette, count(image, { x, y, width: w, height: h }).colors);
    }
  }
  preview.draw(image, dx, dy);
  return stats.validPixelCount;
}

async function decodeTemplate(key, record, format, optimizedTiles) {
  const [order, authorID = '!'] = key.trim().split(/\s+/);
  const sortID = Number(order);
  const displayName = String(record.name || record.displayName || 'Template ' + order);
  const chunks = Object.entries(record.tiles || {}).map(([key, value]) =>
    decodeTile(key, value, format)
  );
  if (!chunks.length) throw new Error('No image tiles');
  const left = Math.min(...chunks.map((tile) => tile.x));
  const top = Math.min(...chunks.map((tile) => tile.y));
  const coords =
    record.coords == null
      ? [Math.floor(left / size), Math.floor(top / size), left % size, top % size]
      : parseCoords(record.coords);
  if (coords[0] * size + coords[2] !== left || coords[1] * size + coords[3] !== top) {
    throw new Error('The image tiles do not start at the template coordinates');
  }
  const imageWidth = Math.max(...chunks.map((tile) => tile.x + tile.width)) - left;
  const imageHeight = Math.max(...chunks.map((tile) => tile.y + tile.height)) - top;
  if (
    (record.imageWidth && record.imageWidth !== imageWidth) ||
    (record.imageHeight && record.imageHeight !== imageHeight)
  ) {
    throw new Error('Image tiles do not match the template dimensions');
  }
  // Skirk exports the total area even when it omits the width and height.
  const pixelCount = imageWidth * imageHeight;
  if (
    record.pixelCount > 0 &&
    Number.isSafeInteger(record.pixelCount) &&
    record.pixelCount !== pixelCount
  ) {
    throw new Error('Image tiles do not match the template pixel count');
  }
  const tiles = validateTiles(chunks, coords, imageWidth, imageHeight);
  let workArea = null;
  if (format >= 2 && record.workArea != null) {
    if (
      !validArea({ imageWidth, imageHeight }, record.workArea) ||
      typeof record.workArea.enabled !== 'boolean'
    )
      throw new Error('Invalid template work area.');
    if (record.workArea.regions !== undefined) {
      const template = { coords, imageWidth, imageHeight };
      const geometry = normalizeRegions(template, record.workArea.regions);
      if (!validBox(geometry, record.workArea)) throw new Error('Invalid template work area.');
      workArea = await measureArea(template, geometry, (key) => tiles.get(key));
      workArea.enabled = record.workArea.enabled;
    } else workArea = { ...areaFields(record.workArea), colorPalette: {} };
  }
  const preview = previewBuilder(imageWidth, imageHeight);
  const colorPalette = {};
  let painted = 0;
  for (const tile of chunks)
    painted += await scanTile(
      tile,
      colorPalette,
      preview,
      left,
      top,
      workArea?.regions ? null : workArea
    );
  if (workArea && !Object.keys(workArea.colorPalette).length) {
    throw new Error('This area contains no paintable pixels.');
  }
  const validPixelCount =
    chunks.some(({ blob }) => blob.type !== INDEXED_TILE) &&
    Number.isSafeInteger(record.validPixelCount) &&
    record.validPixelCount >= painted &&
    record.validPixelCount <= pixelCount
      ? record.validPixelCount
      : painted;
  const template = new Template({
    id: crypto.randomUUID(),
    optimizedTiles,
    options: format >= 2 ? record.options : undefined,
    sortID,
    authorID,
    displayName,
    coords,
    imageWidth,
    imageHeight,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : undefined,
    enabled: record.enabled !== false,
    disabledColors: colors(record.disabledColors),
    enhancedColors: colors(record.enhancedColors),
    colorPalette,
    workArea,
    pixelCount,
    validPixelCount,
    transparentPixelCount: Math.max(0, pixelCount - validPixelCount),
    thumbnail: preview.url(),
  });
  return { template, tiles };
}

export async function decodeArchive(data) {
  const format = archiveVersion(data);
  const name = data?.whoami?.replace(/\s/g, '');
  if (name && !['BlueMarble', 'SkirkMarble', 'MarukyuMarble'].includes(name)) {
    throw new Error('Unsupported template format');
  }
  if (!data?.templates || typeof data.templates !== 'object' || Array.isArray(data.templates)) {
    throw new Error('No template library in this file');
  }
  const entries = [];
  const optimized = name === 'MarukyuMarble' && format === FORMAT_VERSION;
  for (const [key, record] of Object.entries(data.templates)) {
    try {
      entries.push(await decodeTemplate(key, record, format, optimized));
    } catch (error) {
      throw new Error(`Template "${record?.name || key}" could not be read. ${error.message}`);
    }
  }
  if (!entries.length) throw new Error('This file contains no templates');
  return entries;
}

async function encodeTile(blob) {
  const prefix = blob.type === INDEXED_TILE ? INDEXED_PREFIX : '';
  if (Uint8Array.prototype.toBase64)
    return prefix + new Uint8Array(await blob.arrayBuffer()).toBase64();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(prefix + reader.result.split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function encodeArchive(templates, db, { legacy = false, preservePng = false } = {}) {
  const now = new Date().toISOString();
  const archive = {
    ...(legacy
      ? { whoami: 'BlueMarble', schemaVersion: '1.0.0' }
      : { whoami: 'MarukyuMarble', formatVersion: FORMAT_VERSION }),
    scriptVersion: version,
    createdAt: now,
    lastModified: now,
    templateCount: templates.length,
    totalPixels: templates.reduce((sum, template) => sum + template.pixelCount, 0),
    templates: {},
  };
  for (const t of templates) {
    const tiles = {};
    const keys = await db.getTemplateTileKeys(t.id);
    if (!keys.length) throw new Error(`No local image tiles for "${t.displayName}"`);
    for (const key of keys) {
      const blob = await db.loadTile(t.id, key);
      if (!blob) throw new Error('A tile is missing. Reload the page and try again.');
      let output = blob;
      if (legacy) output = await toPng(blob);
      else if (!preservePng && !t.optimizedTiles && blob.type !== INDEXED_TILE)
        output = await compactPng(blob);
      tiles[Template.getTileKey(...parseCoords(key))] = await encodeTile(output);
    }
    const author = t.authorID || '!';
    let order = Number.isSafeInteger(t.sortID) ? t.sortID : 0;
    while (archive.templates[`${order} ${author}`]) {
      order = order === Number.MAX_SAFE_INTEGER ? 0 : order + 1;
    }
    archive.templates[`${order} ${author}`] = {
      name: t.displayName,
      coords: t.coords.join(', '),
      createdAt: t.createdAt,
      imageWidth: t.imageWidth,
      imageHeight: t.imageHeight,
      ...(legacy && { thumbnail: t.thumbnail }),
      pixelCount: t.pixelCount,
      validPixelCount: t.validPixelCount,
      transparentPixelCount: t.transparentPixelCount,
      enabled: t.enabled,
      disabledColors: [...t.disabledColors],
      enhancedColors: [...t.enhancedColors],
      ...(!legacy && t.options && { options: JSON.parse(JSON.stringify(t.options)) }),
      ...(!legacy && t.workArea && { workArea: areaFields(t.workArea) }),
      tiles,
    };
  }
  return archive;
}
