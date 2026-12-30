// SPDX-License-Identifier: MPL-2.0
// Only the image I/O boundary is emulated. Production code handles all
// template data, compression, coordinate checks and palette calculations.
import { createCanvas, ImageData, loadImage } from '@napi-rs/canvas';

function canvas(width, height) {
  const element = createCanvas(width, height);
  element.convertToBlob = async () =>
    new Blob([await element.encode('png')], { type: 'image/png' });
  return element;
}

export function installCanvas() {
  globalThis.ImageData = ImageData;
  globalThis.OffscreenCanvas = canvas;
  globalThis.document = { createElement: () => canvas(1, 1) };
  globalThis.createImageBitmap = async (source, x, y, width, height) => {
    let image;
    if (source instanceof ImageData) {
      image = canvas(source.width, source.height);
      image.getContext('2d').putImageData(source, 0, 0);
    } else {
      image = await loadImage(Buffer.from(await source.arrayBuffer()));
    }
    if (width !== undefined) {
      const crop = canvas(width, height);
      crop.getContext('2d').drawImage(image, x, y, width, height, 0, 0, width, height);
      image = crop;
    }
    image.close = () => {};
    return image;
  };
  globalThis.FileReader = class {
    async readAsDataURL(blob) {
      const bytes = Buffer.from(await blob.arrayBuffer());
      this.result = `data:${blob.type};base64,${bytes.toString('base64')}`;
      this.onload();
    }
  };
}

export function pixels(bitmap) {
  const ctx = canvas(bitmap.width, bitmap.height).getContext('2d');
  ctx.drawImage(bitmap, 0, 0);
  return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
}
