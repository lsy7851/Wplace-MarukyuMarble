// SPDX-License-Identifier: MPL-2.0

// One byte per board cell. The fragment shader expands these flags into
// subpixels. Keep the bit layout in sync with templateShader.js.
const TILE = 1000;
const MISSING = 1;
const WRONG = 2;
const CORRECT = 3;
const ENHANCED = 4;
const WRONG_ARM = 8;
const EMPTY = 16;
const BLOCKED = 32;

// An overlapping stack without crosshairs only needs the highest priority
// error at each coordinate. Its texture covers the entire board tile.
export function createShaderMask(settings, count, partial = false) {
  const shared = count > 1 && !partial ? new Uint8Array(TILE * TILE) : null;
  const patches = [];
  const errors = settings.errorMapEnabled;
  function patch(x, y, width, height, data) {
    patches.push({ x, y, image: { width, height, data } });
  }

  function prepare(chunk, image, server, regions) {
    if (regions?.length === 0) return;
    const { pixelX, pixelY } = chunk.coords;
    const disabled = new Set(chunk.disabledColors);
    const enhanced = new Set(chunk.enhancedColors);
    const arms = settings.enhanceWrongColors || enhanced.size;
    const rows = regions && new Array(image.height);
    let painter;
    for (const region of regions ?? [{ x: 0, y: 0, width: image.width, height: image.height }]) {
      const { x, y, width, height } = region;
      const data = shared ?? new Uint8Array(width * height);
      if (partial) patch(x + pixelX, y + pixelY, width, height, data);
      else if (!shared) patch(x, y, width, height, data);
      if (arms) {
        // A long arm can land on a transparent cell. Even a hidden source
        // dot blocks an arm at its center, just like the canvas compositor.
        const stride = server.stride ?? server.width;
        const offset = server.offset ?? 0;
        let i = 0;
        for (let dy = y; dy < y + height; dy++) {
          let dot = dy * image.width + x;
          let board = (offset + (dy + pixelY) * stride + x + pixelX) * 4 + 3;
          for (let dx = 0; dx < width; dx++, dot++, board += 4) {
            const a = image.data[(image.indices ? image.indices[dot] : dot) * 4 + 3];
            data[i++] = (server.data[board] < 64 ? EMPTY : 0) | (a ? BLOCKED : 0);
          }
        }
      }
      painter = {
        enhancement: {
          mark(px, py, key, kind) {
            if (px < x || px >= x + width || disabled.has(key)) return;
            const at = shared ? (py + pixelY) * TILE + px + pixelX : (py - y) * width + px - x;
            let mark = 0;
            if (kind === 'painted') {
              if (errors && settings.showCorrectPixels) mark = CORRECT;
            } else if (kind === 'wrong') {
              if (errors && settings.showWrongPixels) mark = WRONG;
              if (settings.enhanceWrongColors) mark |= WRONG_ARM;
            } else {
              if (errors && settings.showWrongPixels && settings.showUnpaintedAsWrong)
                mark = MISSING;
              if (enhanced.has(key)) mark |= ENHANCED;
            }
            if (shared) data[at] = Math.max(data[at], mark);
            else data[at] |= mark;
          },
        },
      };
      if (rows) rows.fill(painter, y, y + height);
    }
    return rows ? { rows } : painter;
  }

  return {
    prepare,
    finish() {
      if (shared) patch(0, 0, TILE, TILE, shared);
      return patches;
    },
  };
}
