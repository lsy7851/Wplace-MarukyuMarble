// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSource } from '../aliased.mjs';
const {
  screenPlan,
  usableSpace,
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
  assert.deepEqual(capacity(space, 24), { cols: 23, rows: 23 });
  assert.throws(() => capacity({ width: 20, height: 300 }, 24));
  assert.equal(usableSpace(view, [view]), null);
  assert.ok(Math.abs(paintZoom(24) - 16.55) < 0.01);
  const b = { left: 800, top: 600, width: 22, height: 22 };
  const { x, y } = cameraForBlock(b, view, space, 24);
  assert.equal(Math.round((811 - x) * 24) + 500, 700);
  assert.equal(Math.round((611 - y) * 24) + 450, 300);
  assert.ok(
    fitsScreen(
      space,
      [
        { x: 424, y: 24 },
        { x: 976, y: 576 },
      ],
      24
    )
  );
  assert.ok(!fitsScreen(space, [{ x: 423, y: 24 }], 24));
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
