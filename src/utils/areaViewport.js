// SPDX-License-Identifier: MPL-2.0
import { WORLD } from '@/workers/reviewPixels.js';

export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export function fitBox({ imageWidth, imageHeight }, cx, cy, width, height) {
  width = clamp(Math.round(width), 1, imageWidth);
  height = clamp(Math.round(height), 1, imageHeight);
  return {
    x: clamp(Math.round(cx - width / 2), 0, imageWidth - width),
    y: clamp(Math.round(cy - height / 2), 0, imageHeight - height),
    width,
    height,
  };
}

// Project the unobstructed part of the *map*, never the editor's preview.
// Half-open bounds select the same pixel centres as the polygon tool.
export function areaFromMap(template, { map, space, view }) {
  if (template.options?.unplaced) throw new Error('Place this template on the map first.');
  if (!map?.unproject) throw new Error('The map is not ready yet.');
  if (map.getPitch?.() || map.getBearing?.()) {
    throw new Error('Level and straighten the map before using screen guidance.');
  }
  function position(x, y) {
    const { lng, lat } = map.unproject([x - view.left, y - view.top]);
    return [
      ((lng + 180) * WORLD) / 360,
      ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * WORLD) / 2,
    ];
  }
  const [tx, ty, px, py] = template.coords;
  const ox = tx * 1000 + px,
    oy = ty * 1000 + py;
  const [left, top] = position(space.left, space.top);
  let [right, bottom] = position(space.right, space.bottom);
  if (![left, top, right, bottom].every(Number.isFinite))
    throw new Error('The map is not ready yet.');
  if (right < left) right += WORLD;
  // MapLibre can display a repeated copy of the same world across ±180°.
  const shift = WORLD * Math.round(((left + right - template.imageWidth) / 2 - ox) / WORLD);
  const edge = (n, size) => clamp(Math.ceil(n - 0.5 - 1e-7), 0, size);
  const x = edge(left - ox - shift, template.imageWidth);
  const y = edge(top - oy, template.imageHeight);
  const width = edge(right - ox - shift, template.imageWidth) - x;
  const height = edge(bottom - oy, template.imageHeight) - y;
  if (!width || !height) throw new Error('Move the template into the visible part of the map.');
  return { x, y, width, height };
}

// Change the framing without moving the real map. Preserve the centre
// and constrain both axes together before rounding to cell boundaries.
export function frameBox(template, rect, ratio, zoom = 1, step = false) {
  // Use the longer axis so a very narrow frame still responds to the next
  // zoom. A button press should always move by at least one whole cell.
  const base = ratio > 1 && zoom !== 1 ? rect.width : rect.height * ratio;
  const delta = step && zoom !== 1 ? Math.min(1, ratio) : 0;
  const scaled =
    zoom < 1 ? Math.max(base + delta, base / zoom) : Math.min(base - delta, base / zoom);
  const width = Math.min(
    template.imageWidth,
    template.imageHeight * ratio,
    Math.max(1, ratio, scaled)
  );
  return fitBox(template, rect.x + rect.width / 2, rect.y + rect.height / 2, width, width / ratio);
}

export function moveBox(template, rect, dx, dy) {
  const x = clamp(rect.x + Math.round(dx), 0, template.imageWidth - rect.width);
  const y = clamp(rect.y + Math.round(dy), 0, template.imageHeight - rect.height);
  return { ...rect, x, y };
}

export function resizeBox(template, rect, sides, dx, dy) {
  let { x, y, width, height } = rect;
  let right = x + width,
    bottom = y + height;
  if (sides.includes('w')) x = clamp(x + Math.round(dx), 0, right - 1);
  if (sides.includes('e')) right = clamp(right + Math.round(dx), x + 1, template.imageWidth);
  if (sides.includes('n')) y = clamp(y + Math.round(dy), 0, bottom - 1);
  if (sides.includes('s')) bottom = clamp(bottom + Math.round(dy), y + 1, template.imageHeight);
  return { x, y, width: right - x, height: bottom - y };
}

// Transform in CSS pixels. The canvas backing resolution is independent of
// both these coordinates and the scale of the map behind the dialog.
export function areaTransform(template, view, camera, frame) {
  const { width, height } = view;
  const { imageWidth: w, imageHeight: h } = template;
  const fit = Math.max(0.00001, Math.min((width - 24) / w, (height - 24) / h));
  if (frame) {
    const k = Math.min((width - 48) / frame.width, (height - 48) / frame.height);
    return {
      k,
      x: (width - frame.width * k) / 2 - frame.x * k,
      y: (height - frame.height * k) / 2 - frame.y * k,
    };
  }
  const k = Math.max(fit, Math.min(Math.max(fit, 64), camera.k || fit));
  const offset = (size, n, center) =>
    size / 2 -
    clamp(center, Math.min(n / 2, (size / 2 - 12) / k), Math.max(n / 2, n - (size / 2 - 12) / k)) *
      k;
  return { k, x: offset(width, w, camera.x), y: offset(height, h, camera.y), fit };
}

export function selectionCamera(view, box) {
  return {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
    k: Math.min((view.width - 56) / box.width, (view.height - 56) / box.height),
  };
}

export function zoomCamera(view, transform, factor, target, origin = target) {
  const k = clamp(transform.k * factor, transform.fit, Math.max(64, transform.fit));
  return {
    x: (origin.x - transform.x) / transform.k + (view.width / 2 - target.x) / k,
    y: (origin.y - transform.y) / transform.k + (view.height / 2 - target.y) / k,
    k,
  };
}

export function onScreen({ x, y, k }, rect) {
  return { x: x + k * rect.x, y: y + k * rect.y, width: k * rect.width, height: k * rect.height };
}

export function resizeHandles(box, touch) {
  const { x, y, width: w, height: h } = box;
  const points = [
    ['nw', x, y],
    ['ne', x + w, y],
    ['sw', x, y + h],
    ['se', x + w, y + h],
  ];
  const gap = touch ? 82 : 44;
  if (w >= gap) points.push(['n', x + w / 2, y], ['s', x + w / 2, y + h]);
  if (h >= gap) points.push(['w', x, y + h / 2], ['e', x + w, y + h / 2]);
  return points;
}

export function hitRect(box, p, touch, full) {
  let best = touch ? 22 : 10,
    side;
  for (const [key, x, y] of resizeHandles(box, touch)) {
    const distance = Math.hypot(x - p.x, y - p.y);
    if (distance < best) {
      side = key;
      best = distance;
    }
  }
  if (side) return side;
  const inside =
    p.x >= box.x && p.x < box.x + box.width && p.y >= box.y && p.y < box.y + box.height;
  return inside && !full ? 'move' : 'draw';
}
