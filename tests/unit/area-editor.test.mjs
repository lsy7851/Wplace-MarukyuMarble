// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSource } from '../aliased.mjs';
import { installCanvas } from '../archive/canvas.mjs';
installCanvas();
const {
  areaFromMap,
  areaTransform,
  frameBox,
  hitRect,
  moveBox,
  resizeBox,
  selectionCamera,
  zoomCamera,
  onScreen,
  stampAt,
  paintBlocks,
  blocksRegion,
  regionBlocks,
  normalizeRegions,
  clipFor,
  areaMask,
  measureArea,
  useAreaDraft,
  useAreaGestures,
  encodeIndexed,
  exportAreas,
  importAreas,
  encodeArchive,
  decodeArchive,
  Template,
  tileToLatLng,
  usableSpace,
  createAreaPreview,
  previewTiles,
} = await loadSource(`
  export * from '@/utils/areaViewport.js';
  export * from '@/utils/areaBlocks.js';
  export * from '@/utils/areaGeometry.js';
  export * from '@/utils/areaExchange.js';
  export * from '@/utils/workArea.js';
  export * from '@/utils/coordinates.js';
  export * from '@/utils/paintingBlocks.js';
  export * from '@/utils/indexedTile.js';
  export * from '@/utils/templateArchive.js';
  export * from '@/models/Template.js';
  export * from '@/composables/ui/useAreaDraft.js';
  export * from '@/composables/ui/useAreaGestures.js';
  export * from '@/composables/rendering/areaPreview.js';
`);

const template = { imageWidth: 128, imageHeight: 80, coords: [1023, 1023, 970, 960] };
const view = { left: 40, top: 20, right: 1000, bottom: 660 };
const space = usableSpace(view, [
  { left: 0, top: 0, right: 360, bottom: 800 },
  { top: 420, bottom: 660, left: 0, right: 1000 },
]);
const project = ([x, y]) => tileToLatLng(1023, 1023, 970 + (x - 320) / 10 + 54, 960 + y / 10 + 10);
const layout = () => ({ map: { unproject: project }, space, view });
const capture = { x: 54, y: 10, width: 64, height: 40 };
const full = { x: 0, y: 0, width: 128, height: 80 };

test('map selection respects canvas offset, occluding UI, partial pixels, world wrap and unplaced images', () => {
  assert.deepEqual(areaFromMap(template, layout()), capture);
  assert.deepEqual(areaFromMap({ ...template, imageWidth: 80, imageHeight: 20 }, layout()), {
    x: 54,
    y: 10,
    width: 26,
    height: 10,
  });
  const sample = layout();
  for (const name of ['getBearing', 'getPitch'])
    assert.throws(
      () => areaFromMap(template, { ...sample, map: { unproject: project, [name]: () => 1 } }),
      /straighten/
    );
  assert.throws(
    () => areaFromMap({ ...template, options: { unplaced: true } }, sample),
    /Place this/
  );
  assert.throws(() => areaFromMap({ ...template, coords: [0, 0, 0, 0] }, sample), /visible part/);
  sample.map.unproject = ([x, y]) =>
    tileToLatLng(0, 0, 2048000 - 20 + (x - 320) / 10, y / 10 + 0.51);
  assert.deepEqual(areaFromMap({ ...template, coords: [0, 0, 0, 0] }, sample), {
    x: 0,
    y: 1,
    width: 44,
    height: 40,
  });
  sample.map.unproject = ([x, y]) => tileToLatLng(0, 0, x === 320 ? 2047980 : 44, y / 10 + 0.5);
  assert.deepEqual(areaFromMap({ ...template, coords: [0, 0, 0, 0] }, sample), {
    x: 0,
    y: 0,
    width: 44,
    height: 40,
  });
  sample.map.unproject = () => ({ lat: NaN, lng: NaN });
  assert.throws(() => areaFromMap(template, sample), /not ready/);
});

test('map frame, refinement, saved selections and undo retain exact local coordinates', () => {
  const draft = useAreaDraft(template, layout);
  assert.deepEqual(draft.forSave(), capture);
  assert.equal(draft.state.mode, 'map');
  draft.aspect(1);
  assert.deepEqual(draft.forSave(), { ...capture, x: 66, width: 40 });
  draft.aspect(1.5);
  assert.deepEqual(draft.forSave(), { ...capture, x: 56, width: 60 });
  draft.rewind();
  draft.select('rectangle');
  assert.deepEqual(draft.forSave(), { ...capture, x: 66, width: 40 });
  draft.rewind();
  assert.equal(draft.state.mode, 'map');
  draft.rewind(true);
  assert.equal(draft.state.mode, 'rectangle');
  const saved = { ...capture, x: 6, enabled: false };
  const reopened = useAreaDraft({ ...template, workArea: saved }, layout);
  assert.equal(reopened.state.mode, 'rectangle');
  assert.equal(reopened.row.x, 6);
  reopened.capture();
  assert.equal(reopened.row.x, 54);
  reopened.rewind();
  assert.equal(reopened.row.x, 6);
  assert.equal(saved.x, 6);
  assert.deepEqual(frameBox(template, capture, 1, 2), { x: 76, y: 20, width: 20, height: 20 });
  const pixel = { x: 50, y: 40, width: 1, height: 1 };
  assert.equal(frameBox(template, pixel, 1, 1 / 1.4, true).height, 2);
  const narrow = { ...pixel, width: 5 };
  const wide = frameBox(template, narrow, 5, 1 / 1.4, true);
  assert.equal(wide.width, 7);
  assert.equal(frameBox(template, wide, 5, 1 / 1.4, true).width, 10);
});

test('typed fields undo as one edit, clamped moves do not add history and hand-picked points survive the vertex limit', () => {
  const draft = useAreaDraft({ ...template, workArea: full }, layout);
  draft.shape(moveBox(template, full, 1, 1));
  assert.equal(draft.canUndo, false);
  draft.input('name', 'C');
  draft.input('name', 'Co');
  draft.input('name', 'Cove');
  draft.finishInput();
  draft.input('assignee', 'Blue');
  draft.finishInput();
  draft.rewind();
  assert.equal(draft.row.name, 'Cove');
  assert.equal(draft.row.assignee, '');
  draft.rewind();
  assert.deepEqual(draft.forSave(), full);
  draft.rewind(true);
  assert.equal(draft.row.name, 'Cove');
  draft.select('polygon');
  const points = Array.from({ length: 4096 }, (_, i) => [i % 128, Math.floor(i / 128)]);
  draft.change({ drawing: points });
  draft.append([9, 44], false);
  assert.match(draft.error, /Too many/);
  assert.deepEqual(draft.state.drawing, points);
});

test('camera keeps pointer anchor and independent resize handles never invert or escape the image', () => {
  const size = { width: 664, height: 424 };
  const fitted = areaTransform(template, size, { x: 64, y: 40 });
  assert.equal(fitted.k, 5);
  const pointer = { x: 480, y: 125 };
  const camera = zoomCamera(size, fitted, 2, pointer);
  const zoomed = areaTransform(template, size, camera);
  for (const k of ['x', 'y'])
    assert.equal((pointer[k] - fitted[k]) / fitted.k, (pointer[k] - zoomed[k]) / zoomed.k);
  for (const size of [
    { width: 286, height: 242 },
    { width: 784, height: 420 },
  ]) {
    const b = onScreen(areaTransform(template, size, selectionCamera(size, capture)), capture);
    assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= size.width && b.y + b.height <= size.height);
    assert.equal(hitRect(b, { x: b.x - 4, y: b.y }, true, false), 'nw');
    assert.equal(hitRect(b, { x: b.x + b.width / 2, y: b.y + b.height / 2 }, false, false), 'move');
  }
  assert.deepEqual(moveBox(template, capture, 300, -30), { ...capture, x: 64, y: 0 });
  assert.deepEqual(resizeBox(template, capture, 'nw', 200, -200), {
    x: 117,
    y: 0,
    width: 1,
    height: 50,
  });
  assert.deepEqual(resizeBox(template, capture, 'se', 200, -200), {
    ...capture,
    width: 74,
    height: 1,
  });
});

const tiny = { imageWidth: 23, imageHeight: 17, coords: [1023, 1023, 988, 989] };
function mask(template, rects) {
  const area = normalizeRegions(template, [blocksRegion(rects)]);
  const w = template.imageWidth,
    h = template.imageHeight;
  return areaMask(clipFor(area, 0, 0, w, h), w, h);
}
test('block strokes fill gaps, merge long runs and clip partial cells on both axes', () => {
  const first = { x: 1, y: 4 },
    last = { x: 22, y: 4 },
    size = { width: 8, height: 8 };
  const row = paintBlocks(tiny, [], size, last, first, false);
  assert.deepEqual(row, [{ x: 0, y: 0, width: 23, height: 8 }]);
  const col = paintBlocks(tiny, row, size, last, { x: 22, y: 16 }, false);
  assert.equal(
    mask(tiny, col).reduce((a, n) => a + n, 0),
    23 * 8 + 7 * 9
  );
  assert.deepEqual(stampAt(tiny, size, { x: 22, y: 16 }), { x: 16, y: 16, width: 7, height: 1 });
  assert.equal(stampAt(tiny, size, { x: 23, y: 16 }), undefined);
  assert.equal(stampAt(tiny, size, { x: 22, y: 17 }), undefined);
  assert.equal(stampAt(tiny, { width: 0, height: 8 }, { x: 0, y: 0 }), undefined);
  assert.equal(stampAt(tiny, size, { x: Number.NaN, y: 0 }), undefined);
  assert.deepEqual(paintBlocks(tiny, row, size, first, last, true), []);
  const diagonal = paintBlocks(tiny, [], size, { x: 0, y: 0 }, { x: 16, y: 16 }, false);
  assert.equal(
    mask(tiny, diagonal).reduce((a, n) => a + n, 0),
    64 + 64 + 7
  );
  const other = [...blocksRegion(diagonal).points];
  other[0] = [1, 2];
  assert.equal(regionBlocks({ x: 0, points: other }), null);
  assert.equal(
    regionBlocks({
      points: [
        [1, 2],
        [1, 5],
        [4, 1],
      ],
    }),
    null
  );
});

test('mixed grid sizes, holes and disjoint parts match a dense independent mask through 250 edits', () => {
  let seed = 812;
  const random = (n) => (seed = (seed * 16807) % 2147483647) % n;
  const pixels = new Uint8Array(23 * 17);
  let parts = [];
  for (let i = 0; i < 250; i++) {
    const size = [
      { width: 4, height: 4 },
      { width: 8, height: 8 },
      { width: 7, height: 5 },
      { width: 1, height: 1 },
    ][random(4)];
    const p = { x: random(23), y: random(17) };
    const erase = random(5) < 2;
    parts = paintBlocks(tiny, parts, size, p, p, erase);
    const x0 = p.x - (p.x % size.width),
      y0 = p.y - (p.y % size.height);
    for (let y = y0; y < Math.min(17, y0 + size.height); y++)
      pixels.fill(erase ? 0 : 1, y * 23 + x0, y * 23 + Math.min(23, x0 + size.width));
    assert.deepEqual(regionBlocks(blocksRegion(parts)), parts);
    if (parts.length) assert.deepEqual(mask(tiny, parts), pixels);
    else assert.ok(!pixels.some(Boolean));
  }
});

test('one brush assignment crosses four tile seams, survives v2 and area-only exchange and subtracts last', async () => {
  const src = new Template({ ...tiny, displayName: 'Brush', id: 'a', pixelCount: 23 * 17 });
  const blobs = new Map();
  for (const r of Template.regions(src.coords, 23, 17)) {
    blobs.set(
      r.key,
      await encodeIndexed({
        width: r.width,
        height: r.height,
        indices: new Uint8Array(r.width * r.height),
        data: Uint8Array.of(0, 0, 0, 255),
      })
    );
  }
  assert.equal(blobs.size, 4);
  const load = (k) => blobs.get(k);
  const parts = paintBlocks(
    tiny,
    [{ x: 0, y: 0, width: 23, height: 17 }],
    { width: 8, height: 8 },
    { x: 9, y: 9 },
    { x: 9, y: 9 },
    true
  );
  const shape = { ...blocksRegion(parts), name: 'Tower', assignee: 'team' };
  const cut = {
    ...blocksRegion([
      { x: 1, y: 1, width: 3, height: 3 },
      { x: 17, y: 15, width: 2, height: 1 },
    ]),
    exclude: true,
  };
  const area = await measureArea(src, normalizeRegions(src, [cut, shape]), load);
  assert.deepEqual(area.colorPalette, { '0,0,0': 23 * 17 - 64 - 11 });
  const shared = await exportAreas(src, area.regions, load);
  assert.equal(shared.version, 1);
  const restored = await importAreas(src, JSON.parse(JSON.stringify(shared)), load);
  assert.deepEqual(restored, area.regions);
  assert.deepEqual(regionBlocks(restored[1]), parts);
  const archive = await encodeArchive([{ ...src, workArea: area }], {
    getTemplateTileKeys: () => [...blobs.keys()],
    loadTile: (_, k) => load(k),
  });
  const [copy] = await decodeArchive(archive);
  assert.deepEqual(copy.template.workArea, area);
});

test('draft cancellation, multiple regions, drawing and empty strokes are reversible without editing saved data', () => {
  const draft = useAreaDraft(template, () => {
    throw Error('no map');
  });
  assert.deepEqual(draft.forSave(), full);
  draft.select('blocks');
  assert.equal(draft.ready, false);
  const before = draft.state;
  draft.paint([capture]);
  draft.paint([full]);
  draft.commit(before);
  draft.rewind();
  assert.equal(draft.valid, false);
  draft.rewind(true);
  assert.equal(draft.blocks.length, 1);
  draft.replace({ name: 'X', assignee: 'Team' });
  draft.add();
  draft.select('polygon');
  draft.append([3, 1]);
  draft.append([10, 1]);
  draft.append([4, 8]);
  assert.equal(draft.ready, false);
  draft.closeShape();
  assert.equal(draft.ready, true);
  draft.focus(1);
  const saved = draft.forSave();
  assert.equal(saved.regions[0].selected, false);
  const copy = useAreaDraft({ ...template, workArea: saved }, layout);
  assert.equal(copy.state.mode, 'blocks');
  copy.remove();
  assert.equal(copy.state.mode, 'polygon');
  assert.equal(saved.regions.length, 2);
  copy.rewind();
  assert.equal(copy.row.assignee, 'Team');
  assert.throws(() => copy.paint(Array(683).fill(full)), /Too many/);
});

test('pinch, cancelled resize and interrupted block stroke do not leak single-pointer edits', () => {
  const draft = useAreaDraft({ ...template, workArea: capture }, layout);
  const view = { width: 664, height: 424 },
    camera = { x: 64, y: 40, k: 5 };
  const board = { view, camera, transform: areaTransform(template, view, camera), options: {} };
  const brush = { size: { width: 8, height: 8 } };
  const { handlers, busy } = useAreaGestures(template, draft, board, brush);
  function event(type, x, y, pointerId = 1) {
    handlers[type]({
      button: 0,
      type,
      pointerId,
      clientX: x,
      clientY: y,
      pointerType: 'touch',
      currentTarget: {
        focus() {},
        setPointerCapture() {},
        getBoundingClientRect() {
          return { left: 0, top: 0 };
        },
      },
    });
  }
  event('pointerdown', 282, 62);
  event('pointermove', 292, 72);
  assert.equal(draft.row.x, 56);
  event('pointercancel', 292, 72);
  assert.deepEqual(draft.forSave(), capture);
  event('pointerdown', 282, 62);
  event('pointermove', 292, 72);
  event('pointerdown', 392, 72, 2);
  event('pointermove', 492, 72, 2);
  event('pointerup', 492, 72, 2);
  event('pointermove', 310, 90);
  event('pointerup', 310, 90);
  assert.equal(board.camera.k, 10);
  assert.deepEqual(draft.forSave(), capture);
  assert.equal(busy.value, false);
  draft.select('blocks');
  const b = draft.forSave();
  event('pointerdown', 100, 100);
  event('pointermove', 300, 230);
  event('lostpointercapture', 300, 230);
  assert.deepEqual(draft.forSave(), b);
  event('pointerdown', 1, 1);
  event('pointerup', 1, 1);
  assert.deepEqual(draft.forSave(), b);
  event('pointerdown', 1, 1);
  event('pointermove', 400, 300);
  event('pointermove', 800, 300);
  event('pointerup', 1, 1);
  assert.deepEqual(draft.blocks, [capture, { x: 72, y: 56, width: 8, height: 8 }]);
  draft.rewind();
  assert.deepEqual(draft.forSave(), b);
});

test('preview reads just visible original tiles, drops stale work and bounds very large overviews', async () => {
  const t = { ...tiny, imageWidth: 11000, imageHeight: 12000 };
  assert.equal(previewTiles(t, { x: 0, y: 0, k: 0.01 }, { width: 700, height: 400 }), null);
  const small = { width: 40, height: 30 };
  assert.equal(previewTiles(tiny, { x: 0, y: 0, k: 10 }, small).length, 1);
  const requests = [];
  let release;
  const blocked = new Promise((r) => (release = r));
  const raw = {
    width: 11,
    height: 11,
    indices: new Uint8Array(121),
    data: Uint8Array.of(0, 0, 0, 255),
  };
  const blob = await encodeIndexed(raw);
  const calls = [];
  const reader = createAreaPreview(
    tiny,
    async (key) => {
      requests.push(key);
      if (requests.length === 1) await blocked;
      return blob;
    },
    () => calls.push(1)
  );
  const position = { x: -120, y: 0, k: 10 };
  reader.update({ x: 0, y: 0, k: 10 }, small);
  reader.update(position, small);
  assert.equal(requests.length, 1);
  release();
  await new Promise((r) => setImmediate(r));
  assert.equal(requests.length, 2);
  assert.equal(calls.length, 1);
  assert.equal(reader.update(position, small), '');
  const seen = [];
  reader.draw({ drawImage: (...args) => seen.push(args) }, position);
  assert.equal(seen.length, 1);
  const image = seen[0][0];
  let closed = false;
  image.close = () => {
    closed = true;
  };
  reader.dispose();
  assert.ok(closed);
  reader.update(position, small);
  assert.equal(requests.length, 2);
});
