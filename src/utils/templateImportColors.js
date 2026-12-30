// SPDX-License-Identifier: MPL-2.0
import { paintColors } from '@/utils/colorPalette.js';

// Compare perceived colors in OKLab. Convert the palette and the sRGB
// transfer curve once, then compare squared distances without a square root.
const linear = Float64Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

function oklab(rgb) {
  const r = linear[rgb >>> 16];
  const g = linear[(rgb >>> 8) & 255];
  const b = linear[rgb & 255];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    lightness: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

const palette = paintColors.map(({ rgb: [r, g, b] }) => {
  const rgb = (r << 16) | (g << 8) | b;
  return { rgb, ...oklab(rgb) };
});
const supported = new Set(palette.map(({ rgb }) => rgb));

function nearest(rgb) {
  const color = oklab(rgb);
  let best;
  let distance = Infinity;
  for (const candidate of palette) {
    const d =
      (color.lightness - candidate.lightness) ** 2 +
      (color.a - candidate.a) ** 2 +
      (color.b - candidate.b) ** 2;
    if (d < distance) {
      distance = d;
      best = candidate.rgb;
    }
  }
  return best;
}

// Match drawTemplatePixels. Transparent cells and Skirk's checkerboard
// guide are not paint targets, even if the guide is the only visible color.
function paintRGB(data, i) {
  if (data[i + 3] < 64) return -1;
  const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
  return rgb === 0xdeface ? -1 : rgb;
}

export function countImportColors(data) {
  let supportedPixels = 0;
  let unsupportedPixels = 0;
  let hasPartialAlpha = false;
  for (let i = 0; i < data.length; i += 4) {
    const rgb = paintRGB(data, i);
    if (rgb === -1) continue;
    if (supported.has(rgb)) supportedPixels++;
    else {
      unsupportedPixels++;
      if (data[i + 3] < 255) hasPartialAlpha = true;
    }
  }
  return { supportedPixels, unsupportedPixels, hasPartialAlpha };
}

// Only mutate the disposable thumbnail or tile buffer, never the source.
// Bound lookups for photographs with millions of distinct RGB values.
export function applyImportColors(data, mode = 'original') {
  if (mode === 'original') return;
  if (mode !== 'nearest' && mode !== 'transparent') throw new Error('Invalid color mode');
  const matches = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const rgb = paintRGB(data, i);
    if (rgb === -1 || supported.has(rgb)) continue;
    if (mode === 'transparent') {
      data.fill(0, i, i + 4);
      continue;
    }
    let replacement = matches.get(rgb);
    if (replacement === undefined) {
      replacement = nearest(rgb);
      if (matches.size === 4096) matches.clear();
      matches.set(rgb, replacement);
    }
    data[i] = replacement >>> 16;
    data[i + 1] = (replacement >>> 8) & 255;
    data[i + 2] = replacement & 255;
    // Avoid rounding a replacement off the palette via premultiplied alpha.
    data[i + 3] = 255;
  }
}
