// SPDX-License-Identifier: MPL-2.0
import { computed, inject, nextTick, ref, watch } from 'vue';
import { useReviewStore } from '@/stores/reviewStore.js';
import { usePaletteLayout } from '@/composables/ui/usePaletteLayout.js';
import { usePixelLocator } from '@/composables/ui/usePixelLocator.js';
import { useNavigation } from '@/composables/ui/useNavigation.js';
import {
  cameraForBlock,
  capacity,
  cellSizes,
  fitsScreen,
  screenPlan,
  targetBounds,
  usableSpace,
} from '@/utils/paintingBlocks.js';
import { mapCoords } from '@/workers/reviewPixels.js';
import { tileToLatLng } from '@/utils/coordinates.js';
import { chromeStorageCompat } from '@/utils/storageCompat.js';

export function usePaintingGuide() {
  const review = useReviewStore(),
    root = inject('overlayRoot');
  const { dock } = usePaletteLayout();
  const navigation = useNavigation(),
    locator = usePixelLocator();
  const device = ref(matchMedia('(pointer: coarse)').matches ? 'touch' : 'pointer');
  const preferences = ref({ touch: 40, pointer: 24 });
  const cell = computed(() => preferences.value[device.value]);
  const page = ref(0),
    screens = ref(0);
  const key = 'mmPaintCellSizes';
  let changed = false,
    version = 0;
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
    try {
      await chromeStorageCompat.local.set({ [key]: { ...preferences.value } });
    } catch (e) {
      review.error = e.message;
    }
  }
  function clear() {
    version++;
    review.screen = null;
    screens.value = 0;
    page.value = 0;
  }
  watch(cell, clear, { flush: 'sync' });
  watch(
    () => review.detail,
    async (item, previous) => {
      if (
        !review.screen ||
        !previous ||
        !item ||
        ['x', 'y', 'color', 'kind', 'left', 'top', 'width', 'height'].some(
          (k) => item[k] !== previous[k]
        )
      )
        return clear();
      // Receiving fresh pixels after a flight must never launch another one.
      const stamp = ++version;
      const { left, top, width, height } = review.screen;
      try {
        const updated = await review.screenAt({ left, top, width, height }, item.kind, item.color);
        if (stamp === version) {
          if (updated) review.screen = updated;
          else clear();
        }
      } catch (e) {
        if (stamp === version) {
          clear();
          review.error = e.message;
        }
      }
    },
    { flush: 'sync' }
  );
  function layout() {
    const map = window.mmmap;
    if (!map?.getCanvas || !map.project) throw new Error('The map is not ready yet.');
    const view = map.getCanvas().getBoundingClientRect();
    const panels = [
      dock.value,
      ...root.querySelectorAll(
        '#bm-overlay,#bmcf-compact-list,#bm-top-progress-bar,[data-mm-palette]'
      ),
    ];
    const obstacles = panels
      .filter(
        (el) => el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden'
      )
      .map((el) => el.getBoundingClientRect());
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
    return { view, space, map };
  }
  async function show(block, fit = false) {
    const { map, space, view } = layout();
    const scale = fit
      ? Math.min(cell.value, space.width / (block.width + 2), space.height / (block.height + 2))
      : cell.value;
    const point = (x, y) => {
      const p = map.project(tileToLatLng(0, 0, x, y));
      return { x: p.x + view.left, y: p.y + view.top };
    };
    const { left: x, top: y, width: w, height: h } = targetBounds(block);
    const corners = [point(x, y), point(x + w, y), point(x + w, y + h), point(x, y + h)];
    const current = Math.hypot(corners[0].x - corners[1].x, corners[0].y - corners[1].y) / w;
    const visible =
      current >= scale - 0.01 && fitsScreen(space, corners, Math.min(current, scale) * 0.99);
    if (!visible && (map.getPitch?.() || map.getBearing?.()))
      throw new Error('Level and straighten the map before using screen guidance.');
    const highlight =
      block.count === 1
        ? locator.highlight(
            mapCoords(...block.point),
            block.kind === 'missing' ? 'missing' : 'wrong'
          )
        : null;
    if (!highlight) locator.clear();
    try {
      if (!visible) {
        const target = cameraForBlock(block, view, space, scale);
        const { lat, lng } = tileToLatLng(0, 0, target.x, target.y);
        await navigation.navigateToLocation(lat, lng, Math.max(0, target.zoom));
      }
      highlight?.started();
    } catch (e) {
      highlight?.cancel();
      throw e;
    }
  }
  async function showGroup(by) {
    try {
      const item = by ? await review.step(by) : review.detail;
      clear();
      await nextTick();
      if (item) await show(item, true);
    } catch (e) {
      review.error = e.message;
    }
  }
  async function screen(by = 0) {
    const stamp = ++version;
    const item = review.detail;
    if (!item) return;
    try {
      review.error = '';
      // Keep the controls' height fixed before measuring the free space.
      const { space } = layout();
      const plan = screenPlan(item, capacity(space, cell.value));
      const i = (((page.value + by) % plan.count) + plan.count) % plan.count;
      const result = await review.screenAt(plan.at(i), item.kind, item.color);
      if (stamp !== version || !result) return;
      page.value = i;
      screens.value = plan.count;
      review.screen = result;
      await nextTick();
      if (stamp === version) await show(result);
    } catch (e) {
      if (stamp === version) review.error = e.message;
    }
  }
  return { screen, showGroup, screens, page, cell, device, save, clear };
}
