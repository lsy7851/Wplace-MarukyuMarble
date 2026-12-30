// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadSource } from '../aliased.mjs';
import { installCanvas, pixels } from '../archive/canvas.mjs';
import { fixture, scenarios, sliceRegion } from '../archive/fixtures.mjs';
import { exportLibrary, generate, library, loadFormat, prepare } from '../archive/runtime.mjs';
import { drawTemplatePixels } from '../../src/workers/templatePixels.js';

const api = await loadFormat();
const { sampleTemplate, INDEXED_TILE, densePixels, readChunk } = await loadSource(`
  export { readChunk } from '@/composables/rendering/templateSource.js';
  export { sampleTemplate } from '@/composables/rendering/usePixelProgress.js';
  export { INDEXED_TILE, densePixels } from '@/utils/indexedTile.js';
`);
installCanvas();

const scenario = (name) => scenarios.find((row) => row.name === name);
const create = (name) => generate(api, prepare(api, scenario(name)));
const first = (file) => Object.values(file.templates)[0];
const unpack = (file) => api.decodeArchive(JSON.parse(JSON.stringify(file)));

function palette(image) {
  const result = {};
  for (let i = 0; i < image.data.length; i += 4) {
    if (image.data[i + 3] < 64) continue;
    const color = image.data.subarray(i, i + 3).join(',');
    result[color] = (result[color] ?? 0) + 1;
  }
  return result;
}

test('native v2 preserves four adjoining tiles, flags, colors and clipped area without saving a preview', async () => {
  const input = await create('corners');
  const [template] = input.templates;
  const area = { x: 22, y: 76, width: 60, height: 43 };
  template.workArea = await api.measureArea(template, area, (key) =>
    input.db.loadTile(template.id, key)
  );
  template.enabled = false;
  template.disabledColors.add('255,255,255');
  template.enhancedColors.add('0,0,0');
  const file = await exportLibrary(api, input);
  assert.equal(file.whoami, 'MarukyuMarble');
  assert.equal(file.formatVersion, 2);
  assert.ok(!Object.hasOwn(file, 'schemaVersion'));
  const record = first(file);
  assert.ok(!Object.hasOwn(record, 'thumbnail'));
  assert.equal(Object.keys(record.tiles).length, 4);
  assert.ok(Object.values(record.tiles).every((value) => value.startsWith('i8:')));
  const expected = fixture(scenario('corners'));
  assert.deepEqual(template.workArea.colorPalette, palette(sliceRegion(expected, area)));
  record.thumbnail = 'untrusted preview';
  record.workArea.colorPalette = { fake: 99 };
  record.validPixelCount = record.pixelCount;
  const entries = await unpack(file);
  const [entry] = entries;
  assert.match(entry.template.thumbnail, /^data:image\/png;base64,/);
  for (const field of [
    'authorID',
    'displayName',
    'sortID',
    'enabled',
    'disabledColors',
    'enhancedColors',
    'coords',
    'workArea',
    'colorPalette',
    'imageWidth',
    'imageHeight',
    'pixelCount',
    'validPixelCount',
    'transparentPixelCount',
    'createdAt',
  ]) {
    assert.deepEqual(entry.template[field], template[field], field);
  }
  assert.deepEqual(entry.template.colorPalette, palette(expected));
  assert.deepEqual(first(await exportLibrary(api, library(entries))).tiles, record.tiles);

  for (const region of api.Template.regions(template.coords, expected.width, expected.height)) {
    const blob = entry.tiles.get(region.key);
    assert.equal(blob.type, INDEXED_TILE);
    const image = sliceRegion(expected, region);
    assert.deepEqual((await sampleTemplate({ blob })).data, image.data);
    const dots = new ImageData(image.width * 3, image.height * 3);
    drawTemplatePixels(image, dots, 3);
    assert.deepEqual((await sampleTemplate({ blob }, true)).data, dots.data);
    const { crop } = api.renderChunk(api.workAreaView(entry.template), region.key);
    const [x, y, width, height] = crop.map((n) => n * 3);
    const croppedBlob = await readChunk(
      input.db,
      { visible: false },
      { id: template.id, key: region.key, crop }
    );
    assert.equal(croppedBlob.type, INDEXED_TILE);
    const [cx, cy, cw, ch] = crop;
    assert.deepEqual(
      (await sampleTemplate({ blob: croppedBlob })).data,
      sliceRegion(image, { x: cx, y: cy, width: cw, height: ch }).data
    );
    const bitmap = await api.decodeChunk(blob, crop);
    assert.deepEqual(pixels(bitmap).data, sliceRegion(dots, { x, y, width, height }).data);
    bitmap.close();
  }
});

test('PNG compatibility export reconstructs every dot, drops only the area and opens as unversioned v1', async () => {
  const input = await create('corners');
  input.templates[0].workArea = { x: 25, y: 75, width: 50, height: 50, enabled: false };
  const file = await exportLibrary(api, input, { legacy: true });
  assert.equal(file.whoami, 'BlueMarble');
  assert.equal(file.schemaVersion, '1.0.0');
  assert.ok(!Object.hasOwn(file, 'formatVersion'));
  const record = first(file);
  assert.ok(!Object.hasOwn(record, 'workArea'));
  assert.match(record.thumbnail, /^data:image\/png;base64,/);
  const imported = await unpack(file);
  const [entry] = imported;
  for (const [key, blob] of entry.tiles) {
    assert.equal(blob.type, 'image/png');
    const original = input.entries[0].tiles.get(key);
    assert.deepEqual(
      pixels(await api.decodeChunk(blob)).data,
      (await sampleTemplate({ blob: original }, true)).data
    );
  }
  const preserved = await exportLibrary(api, library(imported), { legacy: true });
  assert.deepEqual(first(preserved).tiles, record.tiles);
  const packed = await exportLibrary(api, library(imported));
  assert.ok(JSON.stringify(packed).length < JSON.stringify(file).length);
  assert.ok(Object.values(first(packed).tiles).some((value) => value.startsWith('i8:')));
  assert.deepEqual(
    (await unpack(packed))[0].template.colorPalette,
    input.templates[0].colorPalette
  );
  assert.deepEqual(
    first(await exportLibrary(api, library(imported), { legacy: true })).tiles,
    record.tiles
  );
});

test('legacy Blue, Skirk and early v2 PNG files, including data URLs, remain readable', async () => {
  const input = await create('icon');
  const file = await exportLibrary(api, input, { legacy: true });
  const record = first(file);
  const [key] = Object.keys(record.tiles);
  record.tiles[key] = 'data:image/png;base64,' + record.tiles[key];
  record.workArea = { x: 10, y: 10, width: 10, height: 10, enabled: true };
  for (const [whoami, formatVersion] of [
    ['Blue Marble', undefined],
    ['SkirkMarble', 1],
    [undefined, undefined],
    ['BlueMarble', 2],
    ['MarukyuMarble', 2],
  ]) {
    const [entry] = await unpack({ ...file, whoami, formatVersion, schemaVersion: '0.99' });
    assert.equal(entry.template.workArea?.width, formatVersion === 2 ? 10 : undefined);
    assert.deepEqual(entry.template.colorPalette, input.templates[0].colorPalette);
  }
});

test('guide, alpha and >256 color tiles retain their actual PNG bytes, even in mixed archives', async () => {
  const input = await create('icon');
  for (const name of ['guides', '530-colors']) {
    const extra = await create(name);
    extra.templates[0].id = name;
    input.entries.push(...extra.entries);
  }
  const combined = library(input.entries);
  const file = await exportLibrary(api, combined);
  const entries = await unpack(file);
  assert.equal(entries.length, 3);
  assert.equal(entries[0].tiles.values().next().value.type, INDEXED_TILE);
  for (const i of [1, 2]) {
    const blob = entries[i].tiles.values().next().value;
    assert.equal(blob.type, 'image/png');
    const before = combined.entries[i].tiles.values().next().value;
    assert.deepEqual(await blob.arrayBuffer(), await before.arrayBuffer());
    assert.equal(entries[i].template.validPixelCount, combined.templates[i].validPixelCount);
  }
});

test('native exports preserve noncentral imported PNG marks even when all centers are ordinary colors', async () => {
  const input = await create('corners');
  const source = await exportLibrary(api, input, { legacy: true });
  const record = first(source);
  const key = Object.keys(record.tiles)[0];
  const image = await createImageBitmap(new Blob([Buffer.from(record.tiles[key], 'base64')]));
  const canvas = new OffscreenCanvas(image.width, image.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  ctx.fillStyle = 'red';
  ctx.fillRect(0, 0, 1, 1);
  record.tiles[key] = canvas.toDataURL('image/png').split(',')[1];
  assert.ok(record.tiles[key].length > 700);
  const file = await exportLibrary(api, library(await unpack(source)));
  assert.equal(first(file).tiles[key], record.tiles[key]);
  const [{ tiles }] = await unpack(file);
  assert.deepEqual(
    [...pixels(await api.decodeChunk(tiles.get(key))).data.slice(0, 4)],
    [255, 0, 0, 255]
  );
});

test('bad versions, damaged packets, missing cells and impossible dimensions reject the complete import', async () => {
  const file = await exportLibrary(api, await create('corners'));
  for (const formatVersion of [undefined, 1, 3, null, '2']) {
    await assert.rejects(
      unpack({ ...file, formatVersion }),
      /Invalid indexed|Unsupported template file version/
    );
  }
  const record = first(file);
  const key = Object.keys(record.tiles)[0];
  const bytes = Buffer.from(record.tiles[key].slice(3), 'base64');
  for (const value of [
    null,
    'i8:',
    'i8:!!',
    'i8:' + 'A'.repeat(1_334_709),
    'i8:' + bytes.subarray(0, -3).toString('base64'),
    'i8:' + bytes.fill(255, 2, 4).toString('base64'),
  ]) {
    record.tiles[key] = value;
    await assert.rejects(unpack(file), /could not be read/);
  }
  delete record.tiles[key];
  await assert.rejects(unpack(file), /Missing image tile/);
});

test('the image upload path, WebGL texture worker and indexed crop use identical colors', async () => {
  const input = fixture(scenario('icon'));
  const canvas = new OffscreenCanvas(input.width, input.height);
  canvas.getContext('2d').putImageData(new ImageData(input.data, input.width, input.height), 0, 0);
  const result = await api
    .useImageProcessing()
    .createTemplateTiles(await canvas.convertToBlob(), [3, 4, 0, 0]);
  assert.equal(result.optimizedTiles, true);
  assert.deepEqual(result.colorPalette, palette(input));
  const blob = result.tiles.values().next().value;
  assert.equal(blob.type, INDEXED_TILE);
  let reply;
  globalThis.self = {
    postMessage: (message, transfer) => {
      reply = structuredClone(message, { transfer });
    },
  };
  try {
    await loadSource("import '@/workers/templateTexture.js';");
    const chunk = { coords: { pixelX: 0, pixelY: 0 }, blob, disabledColors: [] };
    await self.onmessage({ data: [chunk] });
    assert.deepEqual(densePixels(reply).data, input.data);
    const hidden = Object.keys(result.colorPalette)[0];
    await self.onmessage({ data: [{ ...chunk, disabledColors: [hidden] }] });
    assert.ok(reply.original);
    assert.deepEqual(densePixels({ ...reply, data: reply.original }).data, input.data);
    const combined = densePixels(reply).data;
    assert.notDeepEqual(combined, input.data);
  } finally {
    delete globalThis.self;
  }
});

test('a 2×2 grid renders a seamless nearest-neighbor preview from indexed or PNG tiles', async () => {
  const scenario = { name: 'grid', width: 301, height: 221, pattern: 'noise', origin: [931, 929] };
  const input = await generate(api, prepare(api, scenario));
  const original = fixture(scenario);
  for (const legacy of [false, true]) {
    const [{ template }] = await unpack(await exportLibrary(api, input, { legacy }));
    assert.deepEqual(template.colorPalette, palette(original));
    const encoded = Buffer.from(template.thumbnail.split(',')[1], 'base64');
    const preview = pixels(await createImageBitmap(new Blob([encoded])));
    const { width, height } = preview;
    assert.deepEqual([width, height], [128, 94]);
    const expected = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const u = Math.floor(((x + 0.5) * original.width) / width);
        const v = Math.floor(((y + 0.5) * original.height) / height);
        const start = (v * original.width + u) * 4;
        expected.set(original.data.subarray(start, start + 4), (y * width + x) * 4);
      }
    }
    assert.deepEqual(preview.data, expected);
  }
});

test('mixed indexed and guide PNG tiles count only paintable centers across the boundary', async () => {
  const image = fixture({ width: 4, height: 2, pattern: 'noise' });
  image.data.set([222, 250, 206, 255], 0);
  const coords = [2, 3, 998, 0];
  const source = await generate(api, [
    {
      metadata: {
        id: 'mixed',
        coords,
        sortID: 0,
        imageHeight: 2,
        imageWidth: 4,
        displayName: 'mixed',
        pixelCount: 8,
        workArea: { x: 1, y: 0, width: 2, height: 2, enabled: true },
      },
      regions: [...api.Template.regions(coords, 4, 2)].map((part) => ({
        key: part.key,
        image: sliceRegion(image, part),
      })),
    },
  ]);
  const [entry] = await unpack(await exportLibrary(api, source));
  assert.deepEqual(
    [...entry.tiles.values()].map((b) => b.type),
    ['image/png', INDEXED_TILE]
  );
  assert.equal(entry.template.validPixelCount, source.templates[0].validPixelCount);
  assert.deepEqual(entry.template.colorPalette, source.templates[0].colorPalette);
  const { workArea } = entry.template;
  assert.deepEqual(workArea.colorPalette, palette(sliceRegion(image, workArea)));
  assert.deepEqual(
    await api.measureArea(entry.template, workArea, (key) => entry.tiles.get(key)),
    workArea
  );
});

test('typical art uses materially fewer bytes than full 3× PNGs without a timing assertion', async () => {
  const input = await generate(
    api,
    prepare(api, { name: 'poster', width: 400, height: 400, pattern: 'art' })
  );
  const file = await exportLibrary(api, input);
  const traditional = await exportLibrary(api, input, { legacy: true });
  const png = library(await unpack(traditional));
  assert.ok(input.bytes < png.bytes * 0.65);
  assert.ok(JSON.stringify(file).length < JSON.stringify(traditional).length * 0.65);
  const [restored] = await unpack(file);
  assert.deepEqual(restored.template.colorPalette, png.templates[0].colorPalette);
});
