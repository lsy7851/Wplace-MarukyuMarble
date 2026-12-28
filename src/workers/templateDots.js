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
export function expandDots(dots) {
  const image = new ImageData(dots.width * 3, dots.height * 3);
  const source = new Uint32Array(dots.data.buffer);
  const pixels = new Uint32Array(image.data.buffer);
  let index = 0;
  for (let y = 1; y < image.height; y += 3) {
    const row = y * image.width;
    for (let i = row + 1; i < row + image.width; i += 3) {
      pixels[i] = source[index++];
    }
  }
  return image;
}
