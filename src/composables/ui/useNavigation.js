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

import { pixelCenter, usePixelLocator } from '@/composables/ui/usePixelLocator.js';
import { workAreaView } from '@/utils/workArea.js';
import {
  buildWplaceUrl,
  isValidLatLng,
  isValidTileCoord,
  tileToLatLng,
} from '@/utils/coordinates.js';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { useCoordinateStore } from '@/stores/coordinateStore.js';
import { useStatusStore } from '@/stores/statusStore.js';

function flyTo(lat, lng, zoom) {
  const requestId = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    function finish(error) {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      if (error) reject(error);
      else resolve();
    }
    function onMessage(event) {
      const message = event.data;
      if (event.source !== window || message?.source !== 'marukyu-marble-main') return;
      if (message.data?.requestId !== requestId) return;
      if (message.type === 'FLY_TO_SUCCESS') finish();
      if (message.type === 'FLY_TO_ERROR')
        finish(new Error(message.data.error || 'Could not move the map.'));
    }
    const timer = setTimeout(() => finish(new Error('Map did not respond.')), 5000);
    window.addEventListener('message', onMessage);
    window.postMessage(
      { source: 'marukyu-marble-isolated', type: 'FLY_TO', data: { requestId, lat, lng, zoom } },
      '*'
    );
  });
}

export function useNavigation() {
  const settings = useSettingsStore();
  const status = useStatusStore();
  const coordinates = useCoordinateStore();
  const locator = usePixelLocator();

  async function navigateToLocation(lat, lng, zoom) {
    if (!isValidLatLng(lat, lng)) throw new Error('Invalid coordinates.');
    if (settings.navigationMethod === 'openurl') {
      window.location.assign(buildWplaceUrl(lat, lng, zoom ?? 13.62));
    } else {
      await flyTo(lat, lng, zoom ?? 16);
    }
  }

  async function flyToCoordinates(coords, zoom, marker) {
    if (!Array.isArray(coords) || coords.length !== 4 || !isValidTileCoord(...coords)) {
      throw new Error('Enter whole tile coordinates (0–2047) and pixel coordinates (0–999).');
    }
    const [tx, ty, px, py] = coords;
    const { lat, lng } = marker ? pixelCenter(coords) : tileToLatLng(tx, ty, px, py);
    const highlight = marker
      ? locator.highlight(coords, marker, settings.navigationMethod === 'openurl')
      : undefined;
    try {
      await navigateToLocation(lat, lng, zoom);
      highlight?.started();
    } catch (error) {
      highlight?.cancel();
      throw error;
    }
    status.handleDisplayStatus(`Navigating to tile ${tx},${ty} • pixel ${px},${py}.`);
  }

  async function flyToTemplate(source) {
    const template = workAreaView(source);
    const [tileX, tileY, pixelX, pixelY] = template.coords;
    coordinates.setInputCoords({ tileX, tileY, pixelX, pixelY });
    await flyToCoordinates(template.coords);
  }

  // Use MapLibre's projection and the user's existing navigation method. Visiting
  // several layers must not toggle them or replace the placement coordinates.
  async function viewTemplates(templates) {
    if (!templates.length) return;
    if (templates.length === 1) return flyToCoordinates(templates[0].coords);
    let west = Infinity,
      south = Infinity,
      east = -Infinity,
      north = -Infinity;
    for (const template of templates) {
      const [tx, ty, px, py] = template.coords;
      const start = tileToLatLng(tx, ty, px, py);
      const end = tileToLatLng(
        tx,
        ty,
        px + (template.imageWidth || 1),
        py + (template.imageHeight || 1)
      );
      west = Math.min(west, start.lng);
      south = Math.min(south, end.lat);
      east = Math.max(east, end.lng);
      north = Math.max(north, start.lat);
    }
    const camera = window.mmmap?.cameraForBounds?.(
      [
        [west, south],
        [east, north],
      ],
      {
        padding: 32,
        maxZoom: 19.5,
      }
    );
    if (!camera)
      throw new Error('The map cannot fit these templates yet. Try again after it loads.');
    await navigateToLocation(camera.center.lat, camera.center.lng, camera.zoom);
  }

  return { navigateToLocation, flyToCoordinates, flyToTemplate, viewTemplates };
}
