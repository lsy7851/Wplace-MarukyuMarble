// SPDX-License-Identifier: MPL-2.0
import { computed, inject, ref } from 'vue';
import { createSharedComposable } from '@vueuse/core';
import { usePaletteLayout } from '@/composables/ui/usePaletteLayout.js';
import { cellSizes, paintingFrame, usableSpace } from '@/utils/paintingBlocks.js';
import { chromeStorageCompat } from '@/utils/storageCompat.js';

// A screen-sized brush and the correction guide should fit exactly the same
// number of cells, including the user's calibrated pointer/touch size.
const useCellSize = createSharedComposable(() => {
  const device = ref(matchMedia('(pointer: coarse)').matches ? 'touch' : 'pointer');
  const preferences = ref({ touch: 40, pointer: 24 });
  const cell = computed(() => preferences.value[device.value]);
  const key = 'mmPaintCellSizes';
  let changed = false;
  chromeStorageCompat.local
    .get(key)
    .then((data) => {
      if (!changed)
        for (const type of ['pointer', 'touch'])
          if (cellSizes.includes(data?.[key]?.[type])) preferences.value[type] = data[key][type];
    })
    .catch(() => {});
  async function save(type, size) {
    changed = true;
    device.value = type;
    preferences.value[type] = size;
    await chromeStorageCompat.local.set({ [key]: { ...preferences.value } });
  }
  return { cell, device, save };
});

export function usePaintingLayout() {
  const root = inject('overlayRoot');
  const { bounds: palette } = usePaletteLayout();
  const sizes = useCellSize();
  function layout() {
    const map = window.mmmap;
    if (!map?.getCanvas) throw new Error('The map is not ready yet.');
    const view = map.getCanvas().getBoundingClientRect();
    const panels = [
      ...root.querySelectorAll(
        '#bm-overlay,#bmcf-compact-list,#bm-top-progress-bar,[data-mm-palette]'
      ),
    ];
    const obstacles = panels
      .filter(
        (el) => el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden'
      )
      .map((el) => el.getBoundingClientRect());
    if (palette.value) obstacles.push(palette.value);
    const space = usableSpace(
      {
        left: Math.max(0, view.left),
        right: Math.min(innerWidth, view.right),
        top: Math.max(0, view.top),
        bottom: Math.min(innerHeight, view.bottom),
      },
      obstacles
    );
    if (!space) throw new Error('Make more room on the map or minimize the panel.');
    // Current view still captures the visible map. Only painting uses the inset.
    const frame = paintingFrame(space, sizes.cell.value, innerWidth, innerHeight, palette.value);
    return { view, space, frame, map };
  }
  return { ...sizes, layout, palette };
}
