// SPDX-License-Identifier: MPL-2.0
import { shallowRef } from 'vue';
import {
  createSharedComposable,
  useElementBounding,
  useEventListener,
  useWindowSize,
} from '@vueuse/core';

// Wplace owns the paint panel and may resize, replace or hide it while painting.
// Measure it once for all persistent panels, including the pinned color list.
export const usePaletteLayout = createSharedComposable(() => {
  const dock = shallowRef(null);
  const viewport = useWindowSize({ type: 'visual' });
  const rect = useElementBounding(dock, { windowScroll: false });
  useEventListener(dock, ['transitionend', 'animationend'], rect.update);

  function spaceFor(left, width) {
    const height = viewport.height.value;
    if (
      !dock.value ||
      !rect.width.value ||
      !rect.height.value ||
      left + width <= rect.left.value ||
      left >= rect.right.value ||
      rect.bottom.value <= 0 ||
      rect.top.value >= height
    )
      return { top: 0, bottom: height };

    // The palette can be docked at either edge, with a gap to the viewport.
    return rect.top.value >= height - rect.bottom.value
      ? { top: 0, bottom: rect.top.value }
      : { top: rect.bottom.value, bottom: height };
  }

  return { dock, viewport, spaceFor };
});
