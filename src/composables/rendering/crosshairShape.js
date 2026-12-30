// SPDX-License-Identifier: MPL-2.0

// Distances are measured from the center in 3× overlay pixels. All points
// are integral. Use octant symmetry for a closed ring without gaps at 45°.
export function shapeOffsets(shape, radius) {
  const out = [];
  function mirror(x, y) {
    out.push(x, y, -y, x, -x, -y, y, -x);
  }
  if (shape === 'circle') {
    if (radius === 1) mirror(1, 1);
    for (let x = 0; x * x * 2 <= radius * radius; x++) {
      const y = Math.round(Math.sqrt(radius * radius - x * x));
      mirror(x, y);
      if (x && x !== y) mirror(y, x);
    }
  } else {
    for (let i = 1; i <= radius; i++) mirror(i, shape === 'diagonal' ? i : 0);
  }
  return Int16Array.from(out);
}

// Non-axial markers can reach a diagonal board. Pack the part outside the
// chunk in four thin strips, then emit only occupied horizontal spans.
// Lower-priority ordinary arms must not erase the wrong-color exception.
export function shapedEdges(settings, width, height, coords, kind) {
  if (!settings.crosshairEnhancedSize) return;
  const radius = settings.crosshairRadius;
  const points = shapeOffsets(settings.crosshairShape, radius);
  const pad = Math.floor((radius + 1) / 3);
  const w = width * 3,
    h = height * 3;
  const strips = [
    { x: -radius, y: -radius, w: w + 2 * radius, h: radius },
    { x: -radius, y: h, w: w + 2 * radius, h: radius },
    { x: -radius, y: 0, w: radius, h },
    { x: w, y: 0, w: radius, h },
  ];
  for (let y = 0; y < height; y++) {
    const middle = y >= pad && y < height - pad;
    for (let x = 0; x < width; x++) {
      if (middle && x === pad && x < width - pad) x = width - pad;
      const type = kind(x, y);
      if (!type) continue;
      for (let i = 0; i < points.length; i += 2) {
        const px = x * 3 + 1 + points[i],
          py = y * 3 + 1 + points[i + 1];
        const strip =
          py < 0
            ? strips[0]
            : py >= h
              ? strips[1]
              : px < 0
                ? strips[2]
                : px >= w
                  ? strips[3]
                  : null;
        if (!strip) continue;
        strip.data ??= new Uint8Array(strip.w * strip.h);
        const at = (py - strip.y) * strip.w + px - strip.x;
        if (strip.data[at] < type) strip.data[at] = type;
      }
    }
  }
  const out = [];
  for (const strip of strips) {
    if (!strip.data) continue;
    for (let y = 0; y < strip.h; y++) {
      let x = 0;
      while (x < strip.w) {
        const start = x,
          type = strip.data[y * strip.w + x++];
        if (!type) continue;
        while (x < strip.w && strip.data[y * strip.w + x] === type) x++;
        const n = x - start;
        // Negative distances denote an already-rasterized run of fixed length.
        out.push(
          coords.pixelX * 3 + strip.x + start,
          coords.pixelY * 3 + strip.y + y,
          1,
          0,
          type === 1 ? -n : 0,
          type === 2 ? -n : 0
        );
      }
    }
  }
  if (out.length) return Int16Array.from(out);
}
