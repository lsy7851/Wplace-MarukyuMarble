// SPDX-License-Identifier: MPL-2.0

// Pack whole template bounds into one readback. Each chunk keeps its own
// coordinate transform. Touching edges are safe, overlapping layers need
// the ordered compositor and its shared error map.
export function packRegions(chunks, samples, size) {
  const boxes = [];
  const ids = new Set();
  let area = 0,
    widest = 0;
  for (const chunk of chunks) {
    const image = samples.get(chunk)?.sample?.image;
    if (!image || ids.has(chunk.id)) return;
    ids.add(chunk.id);
    const { pixelX: x, pixelY: y } = chunk.coords;
    const { width, height } = image;
    if (x < 0 || y < 0 || x + width > size || y + height > size) return;
    if (
      boxes.some(
        (b) => x < b.x + b.width && x + width > b.x && y < b.y + b.height && y + height > b.y
      )
    )
      return;
    boxes.push({ chunk, x, y, width, height });
    area += width * height;
    widest = Math.max(widest, width);
  }
  if (!area || area >= size * size) return;
  boxes.sort((a, b) => b.height - a.height || b.width - a.width);

  function arrange(limit) {
    let left = 0,
      top = 0,
      row = 0,
      width = 0;
    for (const b of boxes) {
      if (left + b.width > limit) {
        left = 0;
        top += row;
        row = 0;
      }
      b.left = left;
      b.top = top;
      left += b.width;
      width = Math.max(width, left);
      row = Math.max(row, b.height);
    }
    return { width, height: top + row, boxes };
  }

  // Compare a square, a wider shelf and a full-width strip. Never read
  // more pixels than an ordinary board, including the packing gaps.
  const square = Math.max(widest, Math.ceil(Math.sqrt(area)));
  let best = size * size,
    limit;
  for (const candidate of [square, Math.min(size, Math.ceil(1.4 * square)), size]) {
    const { width, height } = arrange(candidate);
    if (width * height < best && height <= size) {
      best = width * height;
      limit = candidate;
    }
  }
  if (limit) return arrange(limit);
}

// Logical dimensions stay at site resolution for clipping and 3x effects.
// The backing pixels live at offset + y * stride + x in the packed image.
export function readRegions(bitmap, layout, size) {
  const { width, height, boxes } = layout;
  const canvas = new OffscreenCanvas(width, height);
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    for (const b of boxes) {
      ctx.drawImage(bitmap, b.x, b.y, b.width, b.height, b.left, b.top, b.width, b.height);
    }
    const { data } = ctx.getImageData(0, 0, width, height);
    return new Map(
      boxes.map(({ chunk, x, y, left, top }) => [
        chunk,
        { width: size, height: size, data, stride: width, offset: (top - y) * width + left - x },
      ])
    );
  } finally {
    canvas.width = 0;
  }
}
