/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * Original work Copyright (c) SwingTheVine
 * Derived from works by Hao-1337 and pixelkat5
 * Modified work Copyright (c) Seris0
 * Modified work Copyright (c) 2025 lsy7851 and Marukyu Marble Contributors
 */

import { t } from '@/i18n/index.js';
import { computed, reactive, onScopeDispose } from 'vue';

function emptyCharge() {
  return {
    current: 0,
    max: 1,
    currentCharges: 0,
    remainingMs: 0,
    canPaint: false,
    measuredAt: null,
  };
}

export function useChargeTimer() {
  const chargeData = reactive(emptyCharge());
  let timer;

  const isFullyCharged = computed(
    () => chargeData.measuredAt !== null && chargeData.currentCharges >= chargeData.max
  );

  const timeToFullChargeFormatted = computed(() => {
    if (chargeData.measuredAt === null) return null;
    if (isFullyCharged.value) return 'FULL';

    // A positive fraction of a second is still a wait, including the last tick.
    const remaining = Math.ceil(chargeData.remainingMs / 1000);
    const hours = Math.floor(remaining / 3600);
    const minutes = Math.floor((remaining % 3600) / 60);
    const seconds = remaining % 60;
    if (hours) return t('{hours}h {minutes}m {seconds}s', { hours, minutes, seconds });
    return minutes
      ? t('{minutes}m {seconds}s', { minutes, seconds })
      : t('{seconds}s', { seconds });
  });

  function stopTimer() {
    clearTimeout(timer);
  }

  function resetChargeData() {
    stopTimer();
    Object.assign(chargeData, emptyCharge());
  }

  function setChargeData(data) {
    resetChargeData();
    const current = data.charges;
    const max = data.maxCharges ?? 1;
    if (!Number.isFinite(current) || current < 0 || !Number.isFinite(max) || max <= 0) return;
    const cooldown =
      Number.isFinite(data.cooldownMs) && data.cooldownMs > 0 ? data.cooldownMs : 30000;
    const measuredAt = data.measuredAt ?? Date.now();
    const duration = Math.round(Math.max(0, max - current) * cooldown);
    Object.assign(chargeData, { current, max, measuredAt });

    function tick() {
      const elapsed = Math.max(0, Date.now() - measuredAt);
      const remaining = Math.max(0, duration - elapsed);
      chargeData.remainingMs = remaining;
      chargeData.currentCharges = remaining ? Math.min(max, current + elapsed / cooldown) : max;
      chargeData.canPaint = data.canPaint ?? chargeData.currentCharges >= 1;
      if (remaining) timer = setTimeout(tick, Math.min(1000, remaining));
    }

    tick();
  }

  onScopeDispose(stopTimer);
  return {
    chargeData,
    isFullyCharged,
    timeToFullChargeFormatted,
    setChargeData,
    resetChargeData,
    stopTimer,
  };
}
