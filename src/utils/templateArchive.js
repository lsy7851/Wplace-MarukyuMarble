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

import { validArea } from '@/utils/workArea.js';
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

function areaFields({ x, y, width, height, enabled }) {
  return { x, y, width, height, enabled };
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

function decodeTile(key, value) {
  const [tx, ty, px, py] = parseCoords(key);
  const base64 = value.replace(/^data:image\/png;base64,/i, '');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  // Read the PNG dimensions before decoding. Each chunk must fit its map tile.
  const view = new DataView(bytes.buffer);
  if (bytes.length < 24 || view.getUint32(0) !== 0x89504e47 || view.getUint32(12) !== 0x49484452) {
    throw new Error('Expected a PNG tile');
  }
  const width = view.getUint32(16) / step;
  const height = view.getUint32(20) / step;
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
    blob: new Blob([bytes], { type: 'image/png' }),
  };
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

// Scan only the center of each 3×3 dot. Rebuild previews from decoded pixels
// instead of displaying a URL supplied by an imported file.
async function scanTile(tile, palette, preview, scale, left, top, area) {
  const { width, height } = tile;
  const bitmap = await createImageBitmap(tile.blob);
  try {
    if (bitmap.width !== width * step || bitmap.height !== height * step)
      throw new Error('Invalid PNG size');
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const dense = ctx.createImageData(width, height);
    let count = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = ((y * step + 1) * bitmap.width + x * step + 1) * 4;
        if (pixels[i + 3] < 64) continue;
        const key = `${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`;
        if (key === '222,250,206') continue;
        palette[key] = (palette[key] || 0) + 1;
        if (area) {
          const px = tile.x - left + x;
          const py = tile.y - top + y;
          if (
            px >= area.x &&
            py >= area.y &&
            px < area.x + area.width &&
            py < area.y + area.height
          ) {
            area.colorPalette[key] = (area.colorPalette[key] ?? 0) + 1;
          }
        }
        count++;
        const j = (y * width + x) * 4;
        for (let c = 0; c < 4; c++) dense.data[j + c] = pixels[i + c];
      }
    }
    ctx.putImageData(dense, 0, 0);
    preview.drawImage(
      canvas,
      0,
      0,
      width,
      height,
      (tile.x - left) * scale,
      (tile.y - top) * scale,
      width * scale,
      height * scale
    );
    return count;
  } finally {
    bitmap.close();
  }
}

async function decodeTemplate(key, record, format) {
  const [order, authorID = '!'] = key.trim().split(/\s+/);
  const sortID = Number(order);
  const displayName = String(record.name || record.displayName || 'Template ' + order);
  const chunks = Object.entries(record.tiles || {}).map(([key, value]) => decodeTile(key, value));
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
    workArea = { ...areaFields(record.workArea), colorPalette: {} };
  }
  const thumbnail = document.createElement('canvas');
  const scale = Math.min(1, 128 / Math.max(imageWidth, imageHeight));
  thumbnail.width = Math.max(1, Math.round(imageWidth * scale));
  thumbnail.height = Math.max(1, Math.round(imageHeight * scale));
  const preview = thumbnail.getContext('2d');
  preview.imageSmoothingEnabled = false;
  const colorPalette = {};
  let painted = 0;
  for (const tile of chunks)
    painted += await scanTile(tile, colorPalette, preview, scale, left, top, workArea);
  if (workArea && !Object.keys(workArea.colorPalette).length) {
    throw new Error('This area contains no paintable pixels.');
  }
  const validPixelCount =
    Number.isSafeInteger(record.validPixelCount) &&
    record.validPixelCount >= painted &&
    record.validPixelCount <= pixelCount
      ? record.validPixelCount
      : painted;
  const template = new Template({
    id: crypto.randomUUID(),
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
    thumbnail: thumbnail.toDataURL('image/png'),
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
  for (const [key, record] of Object.entries(data.templates)) {
    try {
      entries.push(await decodeTemplate(key, record, format));
    } catch (error) {
      throw new Error(`Template "${record?.name || key}" could not be read. ${error.message}`);
    }
  }
  if (!entries.length) throw new Error('This file contains no templates');
  return entries;
}

function encodeTile(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function encodeArchive(templates, db) {
  const now = new Date().toISOString();
  const archive = {
    whoami: 'BlueMarble',
    scriptVersion: version,
    schemaVersion: '1.0.0',
    formatVersion: FORMAT_VERSION,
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
      tiles[Template.getTileKey(...parseCoords(key))] = await encodeTile(blob);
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
      thumbnail: t.thumbnail,
      pixelCount: t.pixelCount,
      validPixelCount: t.validPixelCount,
      transparentPixelCount: t.transparentPixelCount,
      enabled: t.enabled,
      disabledColors: [...t.disabledColors],
      enhancedColors: [...t.enhancedColors],
      ...(t.workArea && { workArea: areaFields(t.workArea) }),
      tiles,
    };
  }
  return archive;
}
