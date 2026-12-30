// SPDX-License-Identifier: MPL-2.0

export const CANVAS_TILE_LIMIT = { min: 1, max: 20, default: 12 };
// The overlay has three samples per board pixel. 96 reaches 32 cells.
export const CROSSHAIR_SHAPES = ['cross', 'diagonal', 'circle'];
export const CROSSHAIR_RADIUS = { min: 12, max: 96, default: 16 };
export const TEMPLATE_RENDER_MODES = ['auto', 'independent', 'composite'];
export const TEMPLATE_RENDERERS = ['canvas', 'webgl'];

export function isCanvasTileLimit(value) {
  return (
    Number.isInteger(value) && value >= CANVAS_TILE_LIMIT.min && value <= CANVAS_TILE_LIMIT.max
  );
}
