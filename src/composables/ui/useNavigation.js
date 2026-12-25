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

import {
  buildWplaceUrl,
  isValidLatLng,
  isValidTileCoord,
  tileToLatLng,
} from '@/utils/coordinates.js';
import { useSettingsStore } from '@/stores/settingsStore.js';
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

  async function navigateToLocation(lat, lng, zoom) {
    if (!isValidLatLng(lat, lng)) throw new Error('Invalid coordinates.');
    if (settings.navigationMethod === 'openurl') {
      window.location.assign(buildWplaceUrl(lat, lng, zoom ?? 13.62));
    } else {
      await flyTo(lat, lng, zoom ?? 16);
    }
  }

  async function flyToCoordinates(coords, zoom) {
    if (!Array.isArray(coords) || coords.length !== 4 || !isValidTileCoord(...coords)) {
      throw new Error('Enter whole tile coordinates (0–2047) and pixel coordinates (0–999).');
    }
    const [tx, ty, px, py] = coords;
    const { lat, lng } = tileToLatLng(tx, ty, px, py);
    await navigateToLocation(lat, lng, zoom);
    status.handleDisplayStatus(`Navigating to tile ${tx},${ty} • pixel ${px},${py}.`);
  }

  return { navigateToLocation, flyToCoordinates };
}
