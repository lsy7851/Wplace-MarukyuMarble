// SPDX-License-Identifier: MPL-2.0
import { computed, shallowRef, watch } from 'vue';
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
  watch(dock, rect.update, { flush: 'sync' });
  useEventListener(dock, ['transitionend', 'animationend'], rect.update);

  const bounds = computed(() => {
    if (!dock.value || !rect.width.value || !rect.height.value) return null;
    const left = rect.left.value,
      right = rect.right.value,
      top = rect.top.value,
      bottom = rect.bottom.value;
    if (bottom <= 0 || top >= viewport.height.value || right <= 0 || left >= viewport.width.value)
      return null;
    return { left, right, top, bottom };
  });

  function spaceFor(left, width) {
    const height = viewport.height.value;
    const panel = bounds.value;
    if (!panel || left + width <= panel.left || left >= panel.right)
      return { top: 0, bottom: height };

    // The palette can be docked at either edge, with a gap to the viewport.
    return panel.top >= height - panel.bottom
      ? { top: 0, bottom: panel.top }
      : { top: panel.bottom, bottom: height };
  }

  return { dock, bounds, viewport, spaceFor };
});
