// SPDX-License-Identifier: MPL-2.0
import { shapedEdges } from '@/composables/rendering/crosshairShape.js';
import { Template } from '@/models/Template.js';
import { CROSSHAIR_RADIUS } from '@/utils/renderingOptions.js';

const STEP = Template.SHREAD_SIZE;
const SIZE = Template.TILE_SIZE * STEP;
const MAX_CELLS = Math.floor((CROSSHAIR_RADIUS.max + 1) / STEP);

// Each row or column only needs the closest eligible center on either side.
// Store distances, not colors or rendered pixels. A shader style edit can
// then change the radius, opacity and paint rule without another worker job.
export function crosshairEdges(settings, chunk, image, board, step) {
  if (!settings?.crosshairEnhancedSize && !settings?.shader) return;
  const wrong = settings.enhanceWrongColors;
  if (!wrong && !(chunk.enhancedColors.length ?? chunk.enhancedColors.size)) return;
  const disabled = new Set(chunk.disabledColors);
  const enhanced = new Set(chunk.enhancedColors);
  const width = Math.floor(image.width / step);
  const height = Math.floor(image.height / step);
  const { pixelX, pixelY } = chunk.coords;
  const center = Math.floor(step / 2);
  const scale = board.width / Template.TILE_SIZE;
  const stride = board.stride ?? board.width;
  const offset = (board.offset ?? 0) + Math.floor(scale / 2) * (stride + 1);
  const colors = new Map();
  function kind(x, y) {
    const index = (y * step + center) * image.width + x * step + center;
    const i = (image.indices ? image.indices[index] : index) * 4;
    const p = image.data;
    if (p[i + 3] < 64) return 0;
    const rgb = (p[i] << 16) | (p[i + 1] << 8) | p[i + 2];
    if (rgb === 0xdeface) return 0;
    let mode = colors.get(rgb);
    if (mode === undefined) {
      const key = `${p[i]},${p[i + 1]},${p[i + 2]}`;
      mode = disabled.has(key) ? 0 : enhanced.has(key) ? 2 : 1;
      colors.set(rgb, mode);
    }
    if (!mode) return 0;
    const j = (offset + ((y + pixelY) * stride + x + pixelX) * scale) * 4;
    const b = board.data;
    if (b[j + 3] < 64) return mode === 2 ? 1 : 0;
    return wrong && (b[j] !== p[i] || b[j + 1] !== p[i + 1] || b[j + 2] !== p[i + 2]) ? 2 : 0;
  }
  if (settings.crosshairShape && settings.crosshairShape !== 'cross') {
    return shapedEdges(settings, width, height, chunk.coords, kind);
  }
  const out = [];
  function scan(vertical, sign) {
    const lines = vertical ? width : height;
    const length = vertical ? height : width;
    const edge = ((vertical ? pixelY : pixelX) + (sign > 0 ? length : 0)) * STEP;
    const first = sign > 0 ? edge : edge - 1;
    for (let line = 0; line < lines; line++) {
      let normal = 0,
        always = 0;
      for (let n = 0; n < Math.min(length, MAX_CELLS); n++) {
        const pos = sign > 0 ? length - 1 - n : n;
        const x = vertical ? line : pos;
        const y = vertical ? pos : line;
        const type = kind(x, y);
        const distance = 2 + n * STEP;
        if (type === 1 && !normal) {
          normal = distance;
          if (!wrong) break;
        } else if (type === 2) {
          always = distance;
          break; // A nearer wrong-color arm covers all more distant arms.
        }
      }
      if (!normal && !always) continue;
      const along = ((vertical ? pixelX : pixelY) + line) * STEP + 1;
      out.push(
        vertical ? along : first,
        vertical ? first : along,
        vertical ? 0 : sign,
        vertical ? sign : 0,
        normal,
        always
      );
    }
  }
  scan(false, -1);
  scan(false, 1);
  scan(true, -1);
  scan(true, 1);
  if (out.length) return Int16Array.from(out);
}

// A segment starts just outside the source chunk. Split once at a map tile
// seam. The radius can never span a second full board. Only longitude wraps.
export function splitCrosshairs(tileX, tileY, edges, radius) {
  const tiles = new Map();
  if (!radius) return tiles;
  for (const edge of edges) {
    for (let i = 0; i < edge.length; i += 6) {
      let x = edge[i],
        y = edge[i + 1];
      const dx = edge[i + 2],
        dy = edge[i + 3];
      const reach = (distance) =>
        distance < 0 ? -distance : distance ? Math.max(0, radius - distance + 1) : 0;
      let always = reach(edge[i + 5]);
      let length = Math.max(reach(edge[i + 4]), always);
      while (length > 0) {
        const ox = Math.floor(x / SIZE),
          oy = Math.floor(y / SIZE);
        const u = x - ox * SIZE,
          v = y - oy * SIZE;
        const left = dx ? (dx < 0 ? u + 1 : SIZE - u) : dy < 0 ? v + 1 : SIZE - v;
        const count = Math.min(length, left);
        const tx = (tileX + ox + 2048) % 2048,
          ty = tileY + oy;
        if (ty < 0 || ty >= 2048) break;
        const name = `${tx},${ty}`;
        if (!tiles.has(name)) tiles.set(name, []);
        tiles.get(name).push({ x: u, y: v, dx, dy, count, always: Math.min(count, always) });
        x += count * dx;
        y += count * dy;
        length -= count;
        always = Math.max(0, always - count);
      }
    }
  }
  return tiles;
}

// Construct non-overlapping quads. Rendering a translucent line twice where
// two centers reach the same pixel would change its apparent opacity.
export function crosshairRuns(lines, overArt, board, dots = []) {
  const occupied = new Map();
  const output = [];
  const scale = (board?.width ?? Template.TILE_SIZE) / Template.TILE_SIZE;
  function visible(x, y, ignorePaint) {
    if (!ignorePaint) {
      if (!board) return false;
      const index = Math.floor((y * scale) / STEP) * board.width + Math.floor((x * scale) / STEP);
      if (board.data[index * 4 + 3] >= 64) return false;
    }
    if (x % STEP === 1 && y % STEP === 1) {
      for (const dot of dots) {
        const px = Math.floor(x / STEP) - dot.x;
        const py = Math.floor(y / STEP) - dot.y;
        if (px < 0 || py < 0 || px >= dot.width || py >= dot.height) continue;
        if (dot.data[(py * dot.width + px) * 4 + 3]) return false;
      }
    }
    let row = occupied.get(y);
    if (!row) occupied.set(y, (row = new Uint32Array(Math.ceil(SIZE / 32))));
    const bit = 1 << (x & 31);
    if (row[x >>> 5] & bit) return false;
    row[x >>> 5] |= bit;
    return true;
  }
  for (const { x, y, dx, dy, count, always } of lines) {
    let start = 0;
    for (let i = 0; i <= count; i++) {
      if (i < count && visible(x + i * dx, y + i * dy, overArt || i < always)) continue;
      if (i > start) {
        const left = x + dx * (dx < 0 ? i - 1 : start);
        const top = y + dy * (dy < 0 ? i - 1 : start);
        output.push(left, top, dx ? i - start : 1, dy ? i - start : 1);
      }
      start = i + 1;
    }
  }
  return Uint16Array.from(output);
}
