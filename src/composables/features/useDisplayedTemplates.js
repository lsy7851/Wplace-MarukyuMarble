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

import { computed, onScopeDispose, shallowRef } from 'vue';
import { createSharedComposable } from '@vueuse/core';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { tileToLatLng } from '@/utils/coordinates.js';

function intersects(template, bounds) {
  const [tx, ty, px, py] = template.coords;
  const start = tileToLatLng(tx, ty, px, py);
  const end = tileToLatLng(
    tx,
    ty,
    px + (template.imageWidth || 1),
    py + (template.imageHeight || 1)
  );
  if (start.lat < bounds.south || end.lat > bounds.north) return false;
  // MapLibre can report longitudes outside ±180 for wrapped copies of the world.
  const offset = 360 * Math.ceil((bounds.west - end.lng) / 360);
  return start.lng + offset <= bounds.east;
}

function combineLayers(layers) {
  if (layers.size === 1) return layers.values().next().value;
  const colorBreakdown = {};
  for (const layer of layers.values()) {
    for (const [key, color] of Object.entries(layer.colorBreakdown)) {
      const current = colorBreakdown[key];
      if (!current) {
        colorBreakdown[key] = { ...color };
        continue;
      }
      current.painted += color.painted;
      current.wrong += color.wrong;
      current.missing += color.missing;
      current.required += color.required;
      current.firstWrongPixel ??= color.firstWrongPixel;
      current.firstMissingPixel ??= color.firstMissingPixel;
    }
  }
  return { colorBreakdown };
}

export const useDisplayedTemplates = createSharedComposable(() => {
  const templates = useTemplateStore();
  const settings = useSettingsStore();
  const bounds = shallowRef(null);
  let map;

  function readBounds() {
    try {
      const box = map?.getBounds?.();
      if (!box) {
        bounds.value = null;
        return;
      }
      const west = box.getWest(),
        east = box.getEast(),
        south = box.getSouth(),
        north = box.getNorth();
      bounds.value = [west, east, south, north].every(Number.isFinite)
        ? { west, east: east < west ? east + 360 : east, south, north }
        : null;
    } catch {
      bounds.value = null;
    }
  }

  function connectMap() {
    if (map === window.mmmap) return;
    map?.off?.('moveend', readBounds);
    map = window.mmmap;
    map?.on?.('moveend', readBounds);
    readBounds();
  }
  onScopeDispose(() => map?.off?.('moveend', readBounds));

  const focused = computed(() => {
    if (!settings.smartDetectionEnabled) return null;
    const enabled = templates.enabledTemplates;
    const latest = templates.tileProgress.get(templates.lastTile);
    const visible = bounds.value
      ? enabled.filter((template) => intersects(template, bounds.value))
      : enabled.filter((template) => latest?.has(template.id));
    return visible.length === 1 ? visible[0] : null;
  });
  const tracked = computed(() => (focused.value ? [focused.value] : templates.enabledTemplates));
  const progress = computed(() => {
    const result = new Map();
    for (const [tile, layers] of templates.tileProgress) {
      const stats = focused.value ? layers.get(focused.value.id) : combineLayers(layers);
      if (stats) result.set(tile, stats);
    }
    return result;
  });
  return { connectMap, focused, tracked, progress };
});
