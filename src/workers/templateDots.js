// SPDX-License-Identifier: MPL-2.0

// A normal tile contains exactly one possible RGBA dot per 3×3 cell.
// Archives and #deface checkerboards may also have pixels between dots.
// Prove that a round trip is lossless before discarding any subpixels.
export function compactDots(image) {
  if (image.width % 3 || image.height % 3) return;
  const source = new Uint32Array(
    image.data.buffer,
    image.data.byteOffset,
    image.width * image.height
  );
  const width = image.width;
  const dots = new ImageData(width / 3, image.height / 3);
  const pixels = new Uint32Array(dots.data.buffer);
  let index = 0;
  for (let y = 0; y < image.height; y += 3) {
    const row = y * width;
    for (let i = row; i < row + width; i += 3) {
      const middle = i + width;
      const bottom = middle + width;
      if (
        source[i] |
        source[i + 1] |
        source[i + 2] |
        source[middle] |
        source[middle + 2] |
        source[bottom] |
        source[bottom + 1] |
        source[bottom + 2]
      )
        return;
      pixels[index++] = source[middle + 1];
    }
  }
  return dots;
}

// Only this disposable image can be painted on and transferred. The
// original sample must stay in the worker for the next observation.
export function expandDots(dots, { x = 0, y = 0, width, height } = dots) {
  const image = new ImageData(width * 3, height * 3);
  const source = new Uint32Array(dots.data.buffer);
  const pixels = new Uint32Array(image.data.buffer);
  for (let line = 0; line < height; line++) {
    const row = (line * 3 + 1) * image.width;
    let index = (y + line) * dots.width + x;
    for (let i = row + 1; i < row + image.width; i += 3) {
      pixels[i] = source[index++];
    }
  }
  return image;
}

// Two bits per site pixel distinguish empty, matching and other paint.
// Include transparent template cells: a nearby crosshair can extend into
// them only when the board there is empty. Never retain the board itself.
export function changedDots(sample, server, coords, radius, previous, id) {
  const { image, states } = sample;
  const { width, height, data } = image;
  const compare = previous !== undefined && previous === sample.revision;
  let left = width,
    top = height,
    right = -1,
    bottom = -1;
  let index = 0;
  for (let y = 0; y < height; y++) {
    let j = ((coords.pixelY + y) * server.width + coords.pixelX) * 4;
    for (let x = 0; x < width; x++, index++, j += 4) {
      const i = index * 4;
      const state =
        server.data[j + 3] < 64
          ? 0
          : server.data[j] === data[i] &&
              server.data[j + 1] === data[i + 1] &&
              server.data[j + 2] === data[i + 2]
            ? 1
            : 2;
      const shift = (index & 3) * 2;
      const pos = index >> 2;
      const diff = ((states[pos] >> shift) & 3) ^ state;
      if (!diff) continue;
      states[pos] ^= diff << shift;
      if (!compare) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  sample.revision = id;
  // A dropped reply or a recreated canvas cannot serve as a patch base.
  if (!compare) return { x: 0, y: 0, width, height };
  if (right < 0) return null;
  const pad = Math.floor((radius + 1) / 3);
  const x = Math.max(0, left - pad);
  const y = Math.max(0, top - pad);
  return {
    x,
    y,
    width: Math.min(width, right + 1 + pad) - x,
    height: Math.min(height, bottom + 1 + pad) - y,
  };
}
