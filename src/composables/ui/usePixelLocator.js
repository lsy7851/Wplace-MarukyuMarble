// SPDX-License-Identifier: MPL-2.0
import { onScopeDispose, shallowRef } from 'vue';
import { createSharedComposable } from '@vueuse/core';
import { isValidTileCoord, tileToLatLng } from '@/utils/coordinates.js';

const KEY = 'mmPixelLocator';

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
    const { coords, kind } = pending;
    const center = pixelCenter(coords);
    const corner = tileToLatLng(...coords);
    let arrived = false;
    let timer = setTimeout(clear, 20000);
    function position() {
      if (map !== window.mmmap) return clear();
      if (!arrived && map.isMoving?.()) return;
      const canvas = map.getCanvas();
      if (!canvas?.isConnected) return;
      const box = canvas.getBoundingClientRect();
      const point = map.project(center);
      const edge = map.project(corner);
      if (!point || !edge || !Number.isFinite(point.x + point.y + edge.x + edge.y)) return;
      if (!arrived) {
        if (map.loaded && !map.loaded() && !map.isStyleLoaded?.()) return;
        arrived = true;
        clearTimeout(timer);
        timer = setTimeout(clear, 8000);
      }
      if (point.x < 0 || point.y < 0 || point.x > box.width || point.y > box.height) {
        ring.value = null;
        return;
      }
      const size = Math.max(
        36,
        Math.min(
          Math.hypot(point.x - edge.x, point.y - edge.y) * 2 + 10,
          Math.min(box.width, box.height) * 0.8
        )
      );
      ring.value = { x: box.left + point.x, y: box.top + point.y, size, kind };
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
    const frame = requestAnimationFrame(position);
    detach = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('scroll', position, true);
      for (const [name, fn] of Object.entries(handlers)) map.off(name, fn);
    };
  }

  function highlight(coords, kind, reload = false) {
    clear();
    pending = { coords, kind };
    if (!reload) return connectMap();
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ ...pending, expires: Date.now() + 30000 }));
    } catch {
      // Navigation remains available without cross-document highlighting.
    }
  }

  onScopeDispose(clear);
  return { ring, highlight, connectMap, clear };
});
