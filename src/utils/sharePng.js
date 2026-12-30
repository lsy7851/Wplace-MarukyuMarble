// SPDX-License-Identifier: MPL-2.0
import { Template } from '@/models/Template.js';
import { crc32, normalName } from '@/utils/imageBundle.js';
import { renderChunk, logicalPixels, workAreaView } from '@/utils/workArea.js';
import { densePixels } from '@/utils/indexedTile.js';
import { readChunk } from '@/composables/rendering/templateSource.js';

const signature = [137, 80, 78, 71, 13, 10, 26, 10];
const encoder = new TextEncoder();
function textChunk(kind, body) {
  const data = encoder.encode(kind + body);
  const chunk = new Uint8Array(data.length + 8);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length - 4);
  chunk.set(data, 4);
  view.setUint32(data.length + 4, crc32(data));
  return chunk;
}

export function locatedName(name, coords) {
  return coords.join('-') + '_' + normalName(name) + '.png';
}
export function nameHint(name) {
  const m = /^(\d{1,4})-(\d{1,4})-(\d{1,3})-(\d{1,3})_(.*)\.png$/i.exec(name);
  if (!m) return;
  const coords = m.slice(1, 5).map(Number);
  if (Template.validateCoordinates(...coords)) return { coords, name: m[5] };
}

export function annotatePng(png, name, coords) {
  if (!Template.validateCoordinates(...coords)) throw new Error('Invalid template coordinates');
  const chunks = [png.slice(0, -12)];
  if (/^[\x20-\x7e]{1,150}$/.test(name) && !name.includes(','))
    chunks.push(textChunk('tEXt', 'wplace\0' + [name, ...coords].join(',')));
  chunks.push(
    textChunk(
      'iTXt',
      'MarukyuMarble\0\0\0\0\0' + JSON.stringify({ name: name.slice(0, 300), coords })
    ),
    png.slice(-12)
  );
  return new Blob(chunks, { type: 'image/png' });
}

export async function embeddedHint(blob) {
  if (blob.size < 33 || blob.size > 128 * 1024 * 1024) return;
  const header = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  if (!signature.every((byte, i) => header[i] === byte)) return;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer),
    reader = new TextDecoder();
  let result;
  for (let pos = 8; pos + 12 <= bytes.length; ) {
    const size = view.getUint32(pos);
    if (size > bytes.length - pos - 12) return;
    const end = pos + 8 + size;
    if (
      size <= 4096 &&
      (bytes[pos + 5] === 69 || bytes[pos + 5] === 84) &&
      bytes[pos + 6] === 88 &&
      bytes[pos + 7] === 116
    ) {
      const tag = reader.decode(bytes.subarray(pos + 4, end));
      if (crc32(bytes.subarray(pos + 4, end)) === view.getUint32(end)) {
        if (tag.startsWith('iTXtMarukyuMarble\0\0\0\0\0')) {
          try {
            const record = JSON.parse(tag.slice(tag.indexOf('\0') + 5));
            if (
              typeof record.name === 'string' &&
              record.name.length <= 300 &&
              Array.isArray(record.coords) &&
              record.coords.length === 4 &&
              Template.validateCoordinates(...record.coords)
            )
              return record;
          } catch {
            /* Ignore invalid optional text, not image pixels. */
          }
        }
        if (tag.startsWith('tEXtwplace\0')) {
          const [name, ...fields] = tag.slice(11).split(',');
          if (
            fields.length === 4 &&
            fields.every((s) => /^\d{1,4}$/.test(s)) &&
            Template.validateCoordinates(...fields.map(Number))
          )
            result = { name, coords: fields.map(Number) };
        }
      }
    }
    pos = end + 4;
  }
  return result;
}

export function exportView(source, area) {
  return area && source.workArea
    ? workAreaView({ ...source, workArea: { ...source.workArea, enabled: true } })
    : source;
}

// Reconstruct the original logical image in a bounded, one-tile-at-a-time
// pass. Work-area exports retain holes and use the selected bounding origin.
export async function templatePng(template, db, area = false, located = true) {
  const view = exportView(template, area);
  const { imageWidth: w, imageHeight: h } = view;
  if (!w || !h || w * h > 16777216 || w > 16384 || h > 16384)
    throw new Error('Choose a smaller area or use a JSON backup.');
  const canvas = new OffscreenCanvas(w, h);
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Choose a smaller area or use a JSON backup.');
    const [tx, ty, px, py] = view.coords;
    for (const r of Template.regions(template.coords, template.imageWidth, template.imageHeight)) {
      const part = renderChunk(view, r.key);
      if (!part) continue;
      const blob = await readChunk(db, { visible: false }, { id: template.id, ...part });
      if (!blob) throw new Error('A template tile is missing. Reload the page and try again.');
      const image = await logicalPixels(
        blob,
        part.crop?.[2] ?? r.width,
        part.crop?.[3] ?? r.height
      );
      const { tileX, tileY, pixelX, pixelY } = part.coords;
      ctx.putImageData(
        image.indices ? densePixels(image) : image,
        (tileX - tx) * 1000 + pixelX - px,
        (tileY - ty) * 1000 + pixelY - py
      );
    }
    const png = await canvas.convertToBlob({ type: 'image/png' });
    return located ? annotatePng(png, template.displayName, view.coords) : png;
  } finally {
    canvas.width = 0;
  }
}
