// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { loadSource } from '../aliased.mjs';
import { installCanvas, pixels } from '../archive/canvas.mjs';
const {
  safePath,
  readBundle,
  writeBundle,
  collectFiles,
  omitPreviews,
  embeddedHint,
  annotatePng,
  nameHint,
  locatedName,
  templatePng,
  Template,
  encodeTemplateTile,
  moveEntry,
} = await loadSource(`
  export * from '@/utils/imageBundle.js';
  export * from '@/utils/sharePng.js';
  export {Template} from '@/models/Template.js';
  export {encodeTemplateTile} from '@/workers/encodeTemplateTile.js';
  export {moveEntry} from '@/utils/templatePlacement.js';
 `);
installCanvas();
const coords = [12, 13, 998, 999];
const make = async () => new OffscreenCanvas(4, 2).convertToBlob();
test('PNG contains independent optional location metadata and a Blue Marble filename hint', async () => {
  const raw = await make();
  assert.equal(await embeddedHint(raw), undefined);
  for (const name of ['새, 이름', 'Sample']) {
    const blob = annotatePng(raw, name, coords);
    assert.deepEqual(await embeddedHint(blob), { coords, name });
    assert.deepEqual(nameHint(locatedName(name, coords)), { coords, name });
    assert.deepEqual(
      pixels(await createImageBitmap(raw)).data,
      pixels(await createImageBitmap(blob)).data
    );
  }
  assert.equal(nameHint('2048-0-0-0_name.png'), undefined);
});
test('one-pixel area exclusions do not leak across four source tiles, with the selected corner becoming the PNG origin', async () => {
  const source = new Template({
    id: 'abc',
    displayName: 'A',
    imageWidth: 4,
    imageHeight: 2,
    coords,
    workArea: {
      x: 1,
      y: 0,
      width: 3,
      height: 2,
      enabled: false,
      regions: [
        { x: 1, y: 0, width: 3, height: 2, selected: true },
        { x: 2, y: 1, width: 1, height: 1, selected: true, exclude: true },
      ],
    },
  });
  const tiles = new Map();
  for (const r of Template.regions(coords, 4, 2)) {
    const image = new ImageData(r.width, r.height);
    for (let i = 0; i < r.width; i++) image.data.set([10 + r.x + i, 15 + r.y, 0, 255], 4 * i);
    tiles.set(r.key, (await encodeTemplateTile({ image, step: 3 })).blob);
  }
  const db = { loadTile: (id, k) => tiles.get(k) };
  const blob = await templatePng(source, db, true);
  assert.deepEqual((await embeddedHint(blob)).coords, [12, 13, 999, 999]);
  const image = pixels(await createImageBitmap(blob));
  assert.equal(image.width, 3);
  assert.equal(image.height, 2);
  assert.deepEqual([...image.data.slice(16, 20)], [0, 0, 0, 0]);
  assert.deepEqual([...image.data.slice(20, 24)], [13, 16, 0, 255]);
  assert.equal(await embeddedHint(await templatePng(source, db, false, false)), undefined);
});
test('ZIP folders and duplicate names round trip; malformed lengths, path traversal and corrupt data fail closed', async () => {
  const png = await make();
  const row = { path: '도안/1.png', load: () => png };
  const zip = await writeBundle([row, row]);
  const entries = await collectFiles([new File([zip], 'art.zip')]);
  assert.deepEqual(
    entries.map((e) => e.path),
    ['도안/1.png', '도안/1 (2).png']
  );
  assert.deepEqual(await (await entries[0].load()).arrayBuffer(), await png.arrayBuffer());
  const bytes = new Uint8Array(await zip.arrayBuffer());
  bytes[50] ^= 1;
  const corrupt = await readBundle(new Blob([bytes]));
  await assert.rejects(corrupt[0].load, /ZIP/);
  await assert.rejects(readBundle(zip.slice(0, -1)), /ZIP/);
  for (const path of ['../1.png', 'a/../b.png', '/etc/name.png', 'x\\b.png', 'x:y.png', 'a//1.png'])
    assert.throws(() => safePath(path));
  assert.equal(
    omitPreviews([{ path: 'a/z.png' }, { path: 'a/z.wplace' }, { path: 'b/z.png' }]).length,
    2
  );
});
test('deflated ZIP members are read with an enforced expansion bound', async () => {
  const input = Buffer.from('this is an inflated member'.repeat(20));
  const packed = deflateRawSync(input);
  const archive = Buffer.from(
    await (await writeBundle([{ path: 'a.png', load: () => new Blob([input]) }])).arrayBuffer()
  );
  const local = archive.subarray(0, 35),
    central = archive.subarray(35 + input.length);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(packed.length, 18);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(packed.length, 20);
  central.writeUInt32LE(local.length + packed.length, central.length - 6);
  const [entry] = await readBundle(new Blob([local, packed, central]));
  assert.deepEqual(Buffer.from(await (await entry.load()).arrayBuffer()), input);
  central.writeUInt32LE(5, 24);
  const [invalid] = await readBundle(new Blob([local, packed, central]));
  await assert.rejects(invalid.load, /ZIP/);
});
test('an unplaced image only becomes active on explicit placement and has no fictitious undo destination', async () => {
  const template = new Template({
    id: 'hold',
    imageWidth: 2,
    imageHeight: 1,
    coords: [0, 0, 0, 0],
    enabled: true,
    options: { unplaced: true, folder: 'Art' },
  });
  assert.equal(template.enabled, false);
  const { blob } = await encodeTemplateTile({ image: new ImageData(2, 1), step: 3 });
  const moved = await moveEntry(template, coords, () => blob);
  assert.equal(moved.template.enabled, true);
  assert.equal(moved.template.previousCoords, null);
  assert.deepEqual(moved.template.options, { folder: 'Art' });
});
