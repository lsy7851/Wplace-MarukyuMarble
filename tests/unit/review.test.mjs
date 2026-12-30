// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSource } from '../aliased.mjs';
import { installCanvas } from '../archive/canvas.mjs';
const {
  targetGrid,
  keys,
  WRONG,
  MISSING,
  CONFLICT,
  findGroups,
  groupDetail,
  pixelAt,
  createReviewSession,
  encodeIndexed,
  WORLD,
  countPixels,
} = await loadSource(`
    export * from '@/workers/reviewPixels.js';
    export * from '@/workers/reviewGroups.js';
    export * from '@/workers/reviewSession.js';
    export * from '@/utils/indexedTile.js';
    export * from '@/utils/templateProgress.js';
  `);
installCanvas();
const part = (id, indices, x = 0, y = 0) => ({
  id,
  indices: new Uint8Array(indices),
  data: new Uint8ClampedArray([
    0,
    0,
    0,
    0,
    ...keys.slice(1, 4).flatMap((k) => [...k.split(',').map(Number), 255]),
    222,
    250,
    206,
    255,
  ]),
  x,
  y,
  width: indices.length,
  height: 1,
});
test('a shared target counts once, guide and transparency are skipped and priority only locks its own cells', () => {
  assert.equal(keys.length, 64);
  const a = part('a', [1, 1, 2, 0, 4]),
    b = part('b', [1, 2, 1, 1, 1]),
    c = part('c', [1, 3, 1, 3, 0]);
  for (const priority of [null, 'a']) {
    const t = targetGrid([c, a, b], priority);
    for (const p of t.order) t.place(p, p);
    const { stats, conflicts, deductions, grid } = t.finish(
      0,
      0,
      { width: 5, data: new Uint8Array(20) },
      true
    );
    assert.equal(stats.required, priority ? 4 : 2);
    assert.equal(conflicts, priority ? 1 : 3);
    assert.deepEqual(
      [...grid.flags],
      priority ? [129, 129, 130, CONFLICT, 129] : [129, CONFLICT, CONFLICT, CONFLICT, 129]
    );
    const colorPalette = { [keys[1]]: 8, [keys[2]]: 2, [keys[3]]: 2 };
    const counts = countPixels([{ colorPalette }], [stats], false, deductions);
    assert.equal(
      Object.values(counts).reduce((n, c) => n + c.totalRequired, 0),
      stats.required
    );
  }
});
const grid = (x, y, width, values) => ({
  x,
  y,
  width,
  height: values.length / width,
  flags: Uint8Array.from(values),
});
test('same target joins at four seams, corrections split/rejoin and holes stay empty', () => {
  const v = WRONG | 1;
  const g = new Map([
    ['0,0', grid(998, 998, 2, [v, v, v, 1])],
    ['1,0', grid(1000, 998, 1, [v, v])],
    ['0,1', grid(998, 1000, 2, [v, v])],
    ['1,1', grid(1000, 1000, 1, [v])],
  ]);
  const all = findGroups(g);
  assert.equal(all.total, 8);
  assert.equal(all.groups, 1);
  const group = groupDetail(g, all.rows[0]);
  assert.equal(group.width, 3);
  assert.equal(group.height, 3);
  const positions = new Set(Array.from({ length: 8 }, (_, i) => pixelAt(group, i).join(',')));
  assert.equal(positions.size, 8);
  assert.ok(!positions.has('999,999'));
  assert.deepEqual(pixelAt(group, -1), pixelAt(group, 7));
  g.get('1,0').flags[1] = 1;
  g.get('0,0').flags[2] = 1;
  assert.equal(findGroups(g).groups, 2);
  g.get('1,0').flags[1] = v;
  assert.equal(findGroups(g).groups, 1);
  assert.equal(groupDetail(g, { x: 999, y: 999, color: 1 }), null);
});
test('diagonal mode, different targets, missing, hidden, world wrap and bounded cursors', () => {
  const g = new Map([
    ['0,0', grid(0, 0, 3, [65, 0, 66, 0, 65, 129])],
    ['2047,0', grid(WORLD - 1, 0, 1, [65])],
  ]);
  assert.equal(findGroups(g).groups, 3);
  assert.equal(findGroups(g, { diagonal: true }).groups, 2);
  assert.equal(findGroups(g, { kind: 'missing' }).total, 1);
  assert.equal(findGroups(g, { color: 2 }).total, 1);
  assert.equal(findGroups(g, { hidden: [1] }).skipped, 3);
  const detail = groupDetail(g, findGroups(g).rows[0]);
  assert.equal(detail.width, 2);
  const many = new Map([
    [
      '0,0',
      grid(
        2,
        5,
        500,
        Array.from({ length: 500 }, (_, i) => 65 + (i % 2))
      ),
    ],
  ]);
  let rows = [],
    more = true;
  while (more) {
    const page = findGroups(many, { after: rows.at(-1), sort: 'nearest', center: [245, 3] });
    assert.ok(page.rows.length <= 80);
    rows.push(...page.rows);
    more = page.more;
  }
  assert.equal(rows.length, 500);
  assert.equal(new Set(rows.map((row) => row.x)).size, 500);
});
test('random components agree with an independent cell walk on both sides of tile seams', () => {
  let seed = 84;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24;
  for (let round = 0; round < 60; round++) {
    const diagonal = !!(round % 2);
    const data = Array.from({ length: 144 }, () => [65, 66, 65, 0, 129, 1, 192][rand() % 7]);
    const g = new Map();
    for (let y = 0; y < 2; y++)
      for (let x = 0; x < 2; x++) {
        const subset = Array.from(
          { length: 36 },
          (_, i) => data[(y * 6 + Math.floor(i / 6)) * 12 + x * 6 + (i % 6)]
        );
        g.set(x + ',' + y, grid(994 + x * 6, 994 + y * 6, 6, subset));
      }
    const ref = [];
    for (let i = 0; i < data.length; i++) {
      const v = data[i];
      if (v !== 65 && v !== 66) continue;
      const collect = [i];
      data[i] = 0;
      for (const j of collect) {
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const k = j + dx + dy * 12;
            if ((!diagonal && dx * dy) || (j % 12) + dx < 0 || (j % 12) + dx >= 12 || data[k] !== v)
              continue;
            data[k] = 0;
            collect.push(k);
          }
      }
      ref.push(collect.length);
    }
    assert.deepEqual(
      findGroups(g, { diagonal }).rows.map((r) => r.count),
      ref.sort((a, b) => b - a)
    );
  }
});
test('saved comparisons use only matching observed targets and distinguish losses from gains', async () => {
  const run = createReviewSession();
  const p = part('a', [1, 1, 1, 2]);
  p.blob = await encodeIndexed({ ...p, data: p.data.slice(0, 16) });
  const board = async (a) => {
    const c = new OffscreenCanvas(1000, 1000);
    const ctx = c.getContext('2d');
    for (const [i, k] of a.entries())
      if (k) {
        ctx.fillStyle = 'rgb(' + keys[k] + ')';
        ctx.fillRect(i, 0, 1, 1);
      }
    await run({
      type: 'measure',
      name: '7,7',
      parts: [p],
      blob: await c.convertToBlob(),
      review: true,
    });
  };
  await board([1, 1, 3, 1]);
  const entries = await run({ type: 'capture' });
  await run({ type: 'baseline', entries });
  await board([2, 0, 1, 1]);
  const results = await run({ type: 'list', options: { kind: 'regressed' } });
  assert.deepEqual(results.comparison, { comparable: 4, changed: 3, lost: 2, gained: 1 });
  assert.equal(results.rows[0].count, 2);
  assert.equal((await run({ type: 'inspect', x: 7001, y: 7000 })).kind, 'missing');
  await run({ type: 'drop', name: '7,7' });
  assert.equal((await run({ type: 'list', options: {} })).comparison.comparable, 0);
});

test('both kinds stay separate and the central target of a ring never lands inside its hole', () => {
  const g = new Map([['0,0', grid(3, 7, 3, [65, 65, 65, 65, 129, 65, 65, 65, 65])]]);
  const options = { kind: 'both' };
  const { rows, total } = findGroups(g, options);
  assert.equal(total, 9);
  assert.deepEqual(
    rows.map((r) => r.kind),
    ['wrong', 'missing']
  );
  assert.notDeepEqual(groupDetail(g, rows[0], options).point, [4, 8]);
  assert.deepEqual(groupDetail(g, rows[1], options).point, [4, 8]);
});
