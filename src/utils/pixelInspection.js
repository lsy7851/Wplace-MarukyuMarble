// SPDX-License-Identifier: MPL-2.0
import { keys, boardName, CONFLICT } from '@/workers/reviewPixels.js';
import { isValidTileCoord, tileToLatLng } from '@/utils/coordinates.js';
import { areaMask, clipFor } from '@/utils/areaGeometry.js';
import { intersectingRegions } from '@/utils/templateImage.js';
import { decodeIndexed, INDEXED_TILE } from '@/utils/indexedTile.js';

const rgb = (data, i = 0) => data[i] + ',' + data[i + 1] + ',' + data[i + 2];
const palette = new Map(keys.slice(1).map((k, i) => [k, i + 1]));

// Sample the original centre dot, not the displayed error map, marker shape
// or blended screen colour. Only one template tile is needed for each hit.
async function targetAt(view, db, x, y) {
  const source = view.original ?? view;
  const [tx, ty, px, py] = source.coords;
  const dx = x - tx * 1000 - px,
    dy = y - ty * 1000 - py;
  if (dx < 0 || dy < 0 || dx >= source.imageWidth || dy >= source.imageHeight) return;
  if (view.original) {
    const area = source.workArea;
    if (dx < area.x || dy < area.y || dx >= area.x + area.width || dy >= area.y + area.height)
      return;
    const clip = clipFor(area, dx, dy, 1, 1);
    if (clip === null || (clip && !areaMask(clip, 1, 1)[0])) return;
  }
  const [region] = intersectingRegions(source, { x: dx, y: dy, width: 1, height: 1 });
  if (!region) return;
  const blob = await db.loadTile(source.id, region.key);
  if (!blob) throw new Error('A template tile is missing. Reload the page and try again.');
  const u = dx - region.x,
    v = dy - region.y;
  let data;
  if (blob.type === INDEXED_TILE) {
    const indexed = await decodeIndexed(blob);
    if (indexed.width !== region.width || indexed.height !== region.height)
      throw new Error('Invalid template tile size.');
    const offset = indexed.indices[v * indexed.width + u] * 4;
    data = indexed.data.subarray(offset, offset + 4);
  } else {
    const dot = await createImageBitmap(blob, u * 3 + 1, v * 3 + 1, 1, 1);
    try {
      const ctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
      ctx.drawImage(dot, 0, 0);
      data = ctx.getImageData(0, 0, 1, 1).data;
    } finally {
      dot.close();
    }
  }
  if (data[3] >= 64 && rgb(data) !== '222,250,206') return rgb(data);
}

export async function pickTemplateColor(views, db, { x, y }) {
  // renderTemplates places a chosen reference last, above other layers.
  for (let i = views.length - 1; i >= 0; i--) {
    const view = views[i];
    if (view.options?.opacity === 0) continue;
    const key = await targetAt(view, db, x, y);
    if (key && !view.disabledColors?.has(key)) return key;
  }
}

export async function probePixel(views, db, feed, [tx, ty, px, py]) {
  const x = tx * 1000 + px,
    y = ty * 1000 + py,
    record = feed.get(boardName(x, y));
  const targets = [];
  for (const view of views) {
    const key = await targetAt(view, db, x, y);
    if (key) targets.push({ id: view.id, name: view.displayName, key });
  }
  if (!record) return { targets };
  const bitmap = await createImageBitmap(record.blob);
  try {
    const context = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    context.imageSmoothingEnabled = false;
    context.drawImage(
      bitmap,
      Math.floor(((px + 0.5) * bitmap.width) / 1000),
      Math.floor(((py + 0.5) * bitmap.height) / 1000),
      1,
      1,
      0,
      0,
      1,
      1
    );
    const { data } = context.getImageData(0, 0, 1, 1);
    return { targets, actual: data[3] < 64 ? '' : rgb(data), observedAt: record.at };
  } finally {
    bitmap.close();
  }
}

function draftDirection(corners, tx, ty) {
  if (!Array.isArray(corners) || corners.length !== 4) return;
  const expected = [
    [tx, ty],
    [tx + 1, ty],
    [tx + 1, ty + 1],
    [tx, ty + 1],
  ].map(([x, y]) => tileToLatLng(x, y, 0, 0));
  function matches(point, index) {
    return (
      Array.isArray(point) &&
      Math.abs(point[0] - expected[index].lng) < 1e-6 &&
      Math.abs(point[1] - expected[index].lat) < 1e-6
    );
  }
  if (corners.every((point, i) => matches(point, 3 - i))) return -1;
  if (corners.every((point, i) => matches(point, i))) return 1;
}

// Read only explicit MapLibre paint preview canvas layers on demand. No
// interception of drawing, submissions or service worker messages. An
// alpha-zero draft is indistinguishable from an empty cell and is skipped.
export function readDraft(map) {
  const style = map?.getStyle?.();
  const tiles = [];
  let skipped = 0;
  const seen = new Set();
  for (const layer of style?.layers ?? []) {
    const match = /^paint-preview-.*-(\d+),(\d+)$/.exec(layer.id);
    if (!match || layer.layout?.visibility === 'none' || seen.has(layer.source)) continue;
    seen.add(layer.source);
    const tx = Number(match[1]),
      ty = Number(match[2]);
    if (!isValidTileCoord(tx, ty, 0, 0) || tiles.length >= 16) {
      skipped++;
      continue;
    }
    try {
      const source = map.getSource(layer.source);
      const canvas = source?.getCanvas?.() ?? source?.canvas;
      const dir = draftDirection(
        source?.coordinates ?? style.sources?.[layer.source]?.coordinates,
        tx,
        ty
      );
      if (!dir || source?.type !== 'canvas' || canvas?.width !== 1000 || canvas.height !== 1000) {
        skipped++;
        continue;
      }
      const { data } = canvas.getContext('2d').getImageData(0, 0, 1000, 1000);
      const pixels = [];
      for (let i = 0; i < data.length; i += 4) {
        if (!data[i + 3]) continue;
        const color = palette.get(rgb(data, i));
        if (!color || data[i + 3] !== 255 || pixels.length >= 50000) {
          skipped++;
          continue;
        }
        const pos = i >> 2;
        const y = Math.floor(pos / 1000),
          x = pos % 1000;
        pixels.push((color << 20) | ((dir === 1 ? y : 999 - y) * 1000 + x));
      }
      tiles.push({ name: tx + ',' + ty, pixels: Uint32Array.from(pixels) });
    } catch {
      skipped++;
    }
  }
  return { tiles, skipped };
}

export function checkDraft(grids, tiles, known) {
  const report = {
    checked: 0,
    correct: 0,
    outside: 0,
    wrong: 0,
    conflict: 0,
    unknown: 0,
    examples: [],
  };
  for (const { name, pixels } of tiles) {
    const g = grids.get(name);
    const [tx, ty] = name.split(',').map(Number);
    for (const item of pixels) {
      const at = item & 0xfffff,
        color = item >>> 20;
      const px = at % 1000,
        py = Math.floor(at / 1000);
      const x = tx * 1000 + px,
        y = ty * 1000 + py;
      const flag =
        g && x >= g.x && x < g.x + g.width && y >= g.y && y < g.y + g.height
          ? g.flags[(y - g.y) * g.width + x - g.x]
          : 0;
      let problem;
      if ((!g && known.includes(name)) || flag === 255) problem = 'unknown';
      else if (!flag) problem = 'outside';
      else if (flag === CONFLICT) problem = 'conflict';
      else if (flag < 64) problem = 'correct';
      else if ((flag & 63) !== color) problem = 'wrong';
      if (problem) {
        report[problem]++;
        if (problem !== 'unknown' && report.examples.length < 5)
          report.examples.push({ problem, coords: [tx, ty, px, py] });
      }
      report.checked++;
    }
  }
  return report;
}
