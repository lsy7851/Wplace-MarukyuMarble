// SPDX-License-Identifier: MPL-2.0
export async function trackTemplateDecodes(page) {
  const active = await Promise.all(
    page.workers().map(async (worker) => ({
      worker,
      name: await worker.evaluate(() => self.name).catch(() => null),
    }))
  );
  const worker = active.find((entry) => entry.name === 'marukyu-progress')?.worker;
  if (!worker) throw Error('No progress worker is running.');
  await worker.evaluate(() => {
    const decode = self.createImageBitmap.bind(self);
    self.widths = [];
    // Indexed templates bypass createImageBitmap. Trace their logical width
    // independently, so a missed cache hit is visible with either encoding.
    const bytes = Blob.prototype.arrayBuffer;
    self.indexedWidths = [];
    Blob.prototype.arrayBuffer = async function () {
      const buffer = await bytes.call(this);
      if (this.type === 'application/x-marukyu-indexed')
        self.indexedWidths.push(new DataView(buffer).getUint16(2));
      return buffer;
    };
    self.createImageBitmap = async (...args) => {
      const image = await decode(...args);
      self.widths.push(image.width);
      return image;
    };
  });
  return worker;
}
