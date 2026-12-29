// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { effectScope } from 'vue';
import { useChargeTimer } from '../../src/composables/ui/useChargeTimer.js';

function timer(t) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 10000 });
  const scope = effectScope();
  t.after(() => scope.stop());
  return scope.run(useChargeTimer);
}

test('fractional charges round up until the last partial second', (t) => {
  const { setChargeData, timeToFullChargeFormatted, chargeData } = timer(t);
  setChargeData({ charges: 1.75, maxCharges: 3, cooldownMs: 2000 });
  for (const [tick, time, count] of [
    [0, '3s', 1.75],
    [1000, '2s', 2.25],
    [1000, '1s', 2.75],
    [500, 'FULL', 3],
  ]) {
    t.mock.timers.tick(tick);
    assert.equal(timeToFullChargeFormatted.value, time);
    assert.equal(chargeData.currentCharges, count);
  }
});

test('refresh and logout cancel outdated charge timers', (t) => {
  const { setChargeData, resetChargeData, timeToFullChargeFormatted } = timer(t);
  setChargeData({ charges: 0, maxCharges: 121 });
  assert.equal(timeToFullChargeFormatted.value, '1h 0m 30s');
  setChargeData({ charges: 2, maxCharges: 2 });
  t.mock.timers.tick(1000);
  assert.equal(timeToFullChargeFormatted.value, 'FULL');
  setChargeData({ charges: 0, maxCharges: 3 });
  resetChargeData();
  t.mock.timers.tick(90000);
  assert.equal(timeToFullChargeFormatted.value, null);
});
