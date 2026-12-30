// SPDX-License-Identifier: MPL-2.0
import { onScopeDispose, shallowRef } from 'vue';
import { createSharedComposable } from '@vueuse/core';
import { isValidTileCoord, tileToLatLng } from '@/utils/coordinates.js';

const KEY = 'mmPixelLocator';
const MIN_DIAMETER = 36;
// The 3px border and 3px inset shadow in PixelLocator.vue sit inside the box.
const INSET = 6;
const CORNER_GAP = 6;

export function pixelCenter([tx, ty, x, y]) {
  return tileToLatLng(tx, ty, x + 0.5, y + 0.5);
}

function resume() {
  try {
    const saved = sessionStorage.getItem(KEY);
    if (!saved) return;
    sessionStorage.removeItem(KEY);
    const { coords, kind, expires } = JSON.parse(saved);
    if (expires < Date.now() || !Array.isArray(coords) || !isValidTileCoord(...coords)) return;
    const { lat, lng } = pixelCenter(coords);
    const params = new URLSearchParams(location.search);
    if (params.get('lat') === String(lat) && params.get('lng') === String(lng))
      return { coords, kind };
  } catch {
    // Browsers can block sessionStorage. Navigation should still work.
  }
}

export const usePixelLocator = createSharedComposable(() => {
  const ring = shallowRef(null);
  let pending = resume();
  let detach;

  function clear() {
    detach?.();
    detach = undefined;
    pending = undefined;
    ring.value = null;
  }

  function connectMap() {
    if (!pending || detach) return;
    const map = window.mmmap;
    if (!map?.project || !map?.getCanvas || !map?.on || !map?.off) return;
    const target = pending;
    const { coords, kind } = target;
    const center = pixelCenter(coords);
    const [tx, ty, px, py] = coords;
    const corners = [
      tileToLatLng(tx, ty, px, py),
      tileToLatLng(tx, ty, px + 1, py),
      tileToLatLng(tx, ty, px, py + 1),
      tileToLatLng(tx, ty, px + 1, py + 1),
    ];
    let arrived = false;
    let timer = setTimeout(clear, 20000);
    function position() {
      if (pending !== target) return;
      if (map !== window.mmmap) return clear();
      const canvas = map.getCanvas();
      if (!canvas?.isConnected) return;
      const box = canvas.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const point = map.project(center);
      if (!point || !Number.isFinite(point.x + point.y)) return;
      // Draw throughout the flight. Only the dismissal clock waits for arrival.
      if (
        !arrived &&
        !target.starting &&
        !map.isMoving?.() &&
        (!map.loaded || map.loaded() || map.isStyleLoaded?.())
      ) {
        arrived = true;
        clearTimeout(timer);
        timer = setTimeout(clear, 8000);
      }
      const x = Math.max(0, Math.min(box.width, point.x));
      const y = Math.max(0, Math.min(box.height, point.y));
      const outside = x !== point.x || y !== point.y;
      if (outside && arrived) {
        ring.value = null;
        return;
      }
      // Show a small arc at the edge until the target enters the view. Once
      // visible, even a tilted or narrow map must leave every corner clear.
      let size = MIN_DIAMETER;
      if (!outside) {
        for (const corner of corners) {
          const edge = map.project(corner);
          if (!edge || !Number.isFinite(edge.x + edge.y)) continue;
          const radius = Math.hypot(x - edge.x, y - edge.y);
          size = Math.max(size, (radius + INSET + CORNER_GAP) * 2);
        }
      }
      ring.value = { x: box.left + x, y: box.top + y, size, kind };
    }
    function escape(event) {
      if (event.key === 'Escape') clear();
    }
    const handlers = {
      move: position,
      moveend: position,
      resize: position,
      load: position,
      idle: position,
      click: clear,
      remove: clear,
    };
    for (const [name, fn] of Object.entries(handlers)) map.on(name, fn);
    document.addEventListener('keydown', escape);
    window.addEventListener('scroll', position, true);
    target.position = position;
    detach = () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('scroll', position, true);
      for (const [name, fn] of Object.entries(handlers)) map.off(name, fn);
    };
    position();
  }

  function highlight(coords, kind, reload = false) {
    clear();
    const target = { coords, kind, starting: true };
    pending = target;
    if (reload) {
      try {
        sessionStorage.setItem(KEY, JSON.stringify({ coords, kind, expires: Date.now() + 30000 }));
      } catch {
        // Navigation remains available without cross-document highlighting.
      }
    }
    connectMap();
    return {
      started() {
        if (pending !== target) return;
        target.starting = false;
        if (target.position) target.position();
        else connectMap();
      },
      cancel() {
        if (pending !== target) return;
        clear();
        if (reload) {
          try {
            sessionStorage.removeItem(KEY);
          } catch {
            // Storage may have been unavailable when the navigation began.
          }
        }
      },
    };
  }

  onScopeDispose(clear);
  return { ring, highlight, connectMap, clear };
});
