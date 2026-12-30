// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSource } from '../aliased.mjs';
const {
  screenPlan,
  usableSpace,
  paintingFrame,
  capacity,
  paintZoom,
  cameraForBlock,
  screenTargets,
  practice,
  checkStroke,
  cellSizes,
  fitsScreen,
  targetBounds,
} = await loadSource(
  "export * from '@/utils/paintingBlocks.js';export * from '@/workers/reviewGroups.js'"
);
const view = { left: 0, top: 0, right: 1000, bottom: 900 };
test('use one continuous visible rectangle, adjust for its centre and leave 1 cell on each edge', () => {
  const space = usableSpace(view, [
    { left: 0, top: 0, right: 400, bottom: 900 },
    { left: 0, top: 600, right: 1000, bottom: 900 },
  ]);
  assert.deepEqual(space, { left: 400, top: 0, right: 1000, bottom: 600, width: 600, height: 600 });
  const frame = paintingFrame(space, 24, 1200, 900);
  assert.deepEqual(capacity(frame, 24), { cols: 23, rows: 23 });
  assert.throws(() => capacity({ width: 20, height: 300 }, 24));
  assert.equal(usableSpace(view, [view]), null);
  assert.ok(Math.abs(paintZoom(24) - 16.55) < 0.01);
  const b = { left: 800, top: 600, width: 22, height: 22 };
  const { x, y } = cameraForBlock(b, view, frame, 24);
  assert.equal(Math.round((811 - x) * 24) + 500, 700);
  assert.equal(Math.round((611 - y) * 24) + 450, 300);
  assert.ok(
    fitsScreen(frame, [
      { x: 424, y: 24 },
      { x: 976, y: 576 },
    ])
  );
  assert.ok(!fitsScreen(frame, [{ x: 423, y: 24 }]));
});
test('40 px correction screens clear the right toolbar and Paint button without shrinking the cells', () => {
  // Screenshot in CSS pixels, excluding browser chrome and the side bar.
  const view = { left: 0, top: 0, right: 1384, bottom: 819 };
  const panel = { left: 80, top: 8, right: 408, bottom: 811 };
  const space = usableSpace(view, [panel]);
  const frame = paintingFrame(space, 40, 1384, 819);
  assert.deepEqual(capacity(frame, 40), { cols: 21, rows: 17 });
  assert.ok(!fitsScreen(frame, [{ x: 1336, y: 49 }]));
  assert.ok(!fitsScreen(frame, [{ x: 700, y: 769.5 }]));
  const block = { left: 1024000, top: 1024000, width: 21, height: 17 };
  const camera = cameraForBlock(block, view, frame, 40);
  const scale = (512 * 2 ** camera.zoom) / 2048000;
  assert.ok(Math.abs(scale - 40) < 1e-8);
  const left = 692 + (block.left - camera.x) * scale;
  const top = 409.5 + (block.top - camera.y) * scale;
  const right = left + block.width * scale,
    bottom = top + block.height * scale;
  assert.ok(left >= panel.right + 40 && top >= 40);
  assert.ok(right <= 1321 - 12 && bottom <= 751 - 12);
  assert.ok(
    fitsScreen(frame, [
      { x: left, y: top },
      { x: right, y: bottom },
    ])
  );
});
test('edge clearance is independent of zoom and does not stack on top of a panel or raised palette', () => {
  for (const cell of cellSizes) {
    const mobile = { left: 0, top: 0, right: 320, bottom: 568 };
    const portrait = paintingFrame(usableSpace(mobile, []), cell, 320, 568);
    const { cols, rows } = capacity(portrait, cell);
    assert.ok(cols >= 1 && rows === cols);
    assert.equal(portrait.left, 80);
    assert.equal(portrait.right, 240);
    assert.equal(portrait.bottom, 488);
    const panels = [
      { left: 660, top: 0, right: 1000, bottom: 900 },
      { left: 0, top: 0, right: 1000, bottom: 200 },
    ];
    const frame = paintingFrame(usableSpace(view, panels), cell, 1000, 900);
    assert.equal(frame.right, 660 - cell);
    assert.equal(frame.top, 200 + cell);
    assert.equal(frame.left, 80);
    assert.equal(frame.bottom, 820);
  }
});

test('the active cell survives opening, expanding, raising and closing the paint palette', () => {
  const view = { left: 0, top: 0, right: 1384, bottom: 819 };
  const panel = { left: 80, top: 10, right: 408, bottom: 603 };
  const group = {
    left: 50,
    top: 50,
    width: 21,
    height: 68,
    runs: Array.from({ length: 68 }, (_, i) => [50, 50 + i, 21]).flat(),
  };
  const anchor = [60, 75];
  for (const [top, bottom, rows, pages, index] of [
    [0, 0, 17, 4, 1],
    [681, 801, 14, 5, 1],
    [647, 801, 13, 6, 2],
    [0, 154, 13, 6, 2],
    [0, 0, 17, 4, 1],
  ]) {
    const palette = bottom ? { top, bottom, left: 12, right: 1372 } : null;
    const frame = paintingFrame(usableSpace(view, [panel, palette]), 40, 1384, 819, palette);
    const cap = capacity(frame, 40);
    assert.deepEqual(cap, { cols: 21, rows });
    const plan = screenPlan(group, cap, anchor);
    assert.equal(plan.count, pages);
    assert.equal(plan.index, index);
    const area = plan.at(plan.index);
    assert.ok(area.top <= anchor[1] && area.top + area.height > anchor[1]);
    if (top) assert.ok(frame.bottom <= top - 56);
    else if (bottom) assert.ok(frame.top >= bottom + 56);
  }
});

test('a resized screen keeps the same cell on reversed rows, through gaps and across the world seam', () => {
  const left = 2047996;
  const group = { left, top: 0, width: 12, height: 8, runs: [left, 0, 1, left, 4, 12] };
  const cap = { cols: 4, rows: 4 };
  assert.equal(screenPlan(group, cap, [4, 5]).index, 1);
  assert.equal(screenPlan(group, cap, [0, 5]).index, 2);
  assert.equal(screenPlan(group, cap, [left, 5]).index, 3);
});

test('128 by 80 occupies 6 by 4 evenly split screens in alternating rows', () => {
  const group = {
    left: 200,
    top: 30,
    width: 128,
    height: 80,
    runs: Array.from({ length: 80 }, (_, i) => [200, 30 + i, 128]).flat(),
  };
  const { count, at } = screenPlan(group, { cols: 23, rows: 23 });
  assert.equal(count, 24);
  assert.equal(at(5).left, at(6).left);
  assert.equal(at(11).left, at(12).left);
  assert.deepEqual(at(-1), at(23));
  const cells = new Set();
  for (let i = 0; i < count; i++) {
    const { left, top, width, height } = at(i);
    assert.equal(height, 20);
    assert.ok(width === 21 || width === 22);
    for (let x = left; x < left + width; x++)
      for (let y = top; y < top + height; y++) cells.add(x + ',' + y);
  }
  assert.equal(cells.size, 128 * 80);
});
test('skip empty screens, include nearby disconnected matching cells across seams and never bridge a hole', () => {
  const group = { left: 998, top: 0, width: 102, height: 1, runs: [998, 0, 1, 1099, 0, 1] };
  const plan = screenPlan(group, { cols: 8, rows: 8 });
  assert.equal(plan.count, 2);
  const grids = new Map([
    ['0,0', { x: 998, y: 0, width: 2, height: 1, flags: [65, 1] }],
    ['1,0', { x: 1000, y: 0, width: 4, height: 1, flags: [65, 65, 129, 66] }],
  ]);
  const screen = screenTargets(grids, plan.at(0), 'wrong', 1);
  assert.deepEqual([...screen.runs], [998, 0, 1, 1000, 0, 2]);
  assert.equal(screen.count, 3);
  assert.equal(screenTargets(grids, plan.at(1), 'wrong', 1), null);
});
test('practice requires a safe start, complete stroke in either direction and a safe release at every size', () => {
  for (const n of cellSizes)
    for (const step of practice) {
      const [x, y, u, v] = step;
      const a = [(x + 0.5) * n, (y + 0.5) * n],
        b = [(u + 0.5) * n, (v + 0.5) * n];
      assert.equal(checkStroke(step, [a, b], n), true);
      assert.equal(checkStroke(step, [[x * n + 1, a[1]], b], n), false);
      assert.equal(checkStroke(step, [a, [-1, 0], b], n), false);
      assert.equal(checkStroke(step, [a, [b[0], (v + 1) * n - 1]], n), false);
      if (x !== u || y !== v) assert.equal(checkStroke(step, [b, a], n), false);
    }
});

test('unused margins on the screen plan do not force a new flight', () => {
  const plan = { left: -9, top: -10, width: 24, height: 22, runs: Int32Array.of(2, 3, 5, 0, 6, 2) };
  assert.deepEqual(targetBounds(plan), { left: 0, top: 3, width: 7, height: 4 });
  assert.equal(targetBounds(view), view);
});
