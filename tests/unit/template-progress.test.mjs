// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countPixels,
  summarizeProgress,
  libraryProgress,
} from '../../src/utils/templateProgress.js';

const small = { id: 'a', colorPalette: { black: 1, transparent: 5, '222,250,206': 1 } };
const large = { id: 'b', colorPalette: { black: { count: 9 }, white: 2 } };
const observed = (painted, wrong = 0, missing = 0) => ({ painted, wrong, missing });
const done = { colorBreakdown: { black: observed(1) } };
const partial = { colorBreakdown: { black: observed(1, 2, 3), white: observed(0, 1, 1) } };

test('work counts pixels across templates and distinguishes unseen pixels from known gaps', () => {
  const stats = countPixels([small, large], [done, partial], false);
  assert.deepEqual(summarizeProgress(stats, []), {
    totalRequired: 12,
    totalPainted: 2,
    totalObserved: 9,
    totalWrong: 3,
    foundMissing: 4,
    foundWrong: 3,
    excludedCount: 0,
    percentage: 16.67,
    remaining: 10,
  });
  const waiting = summarizeProgress(countPixels([small], [], false), []);
  assert.equal(waiting.totalObserved, 0);
  assert.equal(waiting.remaining, 1);
  assert.equal(waiting.foundMissing, 0);
});

test('exclusions affect the summary but leave observed locations and palette counts intact', () => {
  const stats = countPixels([small, large], [done, partial], true);
  const result = summarizeProgress(stats, ['white', 'unused']);
  assert.equal(result.excludedCount, 1);
  assert.equal(result.percentage, 40);
  assert.equal(result.totalObserved, 7);
  assert.equal(result.foundWrong, 3);
  assert.equal(result.foundMissing, 4);
  assert.equal(stats.white.needsCrosshair, 1);
  const excluded = summarizeProgress(stats, ['white', 'black']);
  assert.equal(excluded.totalRequired, 0);
  assert.equal(excluded.percentage, 0);
  assert.equal(excluded.excludedCount, 2);
});

test('a single missing pixel never rounds up to complete', () => {
  for (const [total, percent] of [
    [2552, 99.96],
    [1000000, 99.99],
  ]) {
    const template = { colorPalette: { black: total } };
    const stats = countPixels(
      [template],
      [{ colorBreakdown: { black: observed(total - 1) } }],
      false
    );
    assert.equal(summarizeProgress(stats, []).percentage, percent);
  }
});

test('the library splits shared tiles by template and ignores disabled layers', () => {
  const progress = new Map([
    [
      'tile',
      new Map([
        ['a', done],
        ['b', partial],
        ['off', done],
      ]),
    ],
  ]);
  const summaries = libraryProgress([small, large], progress, {
    includeWrongPixels: true,
    excludedColors: ['white'],
  });
  assert.equal(summaries.size, 2);
  assert.equal(summaries.get('a').percentage, 100);
  assert.equal(summaries.get('b').percentage, 33.33);
  assert.equal(summaries.get('b').remaining, 6);
});
