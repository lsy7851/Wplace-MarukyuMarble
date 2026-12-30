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
/**
 * API Messages Composable
 * Receives messages from API Interceptor (MAIN world) and distributes to appropriate stores
 */
import { onMounted, onUnmounted } from 'vue';
import { until } from '@vueuse/core';
import { usePixelLocator } from '@/composables/ui/usePixelLocator.js';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { useDisplayedTemplates } from '@/composables/features/useDisplayedTemplates.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useUserStore } from '@/stores/userStore.js';
import { useCoordinateStore } from '@/stores/coordinateStore.js';
import { useServerStore } from '@/stores/serverStore.js';
import { useTemplateRenderer } from '@/composables/rendering/useTemplateRenderer.js';
import { useMapLibreRenderer } from '@/composables/rendering/useMapLibreRenderer.js';
import { BOARD_TILE_EVENT } from '@/utils/boardTiles.js';

const MESSAGE_SOURCE = 'marukyu-marble-main';

/**
 * Setup API message listener
 * Distributes incoming messages from API Interceptor to appropriate stores
 */
export function useApiMessages() {
  const locator = usePixelLocator();
  const userStore = useUserStore();
  const coordStore = useCoordinateStore();
  const serverStore = useServerStore();
  const canvas = useMapLibreRenderer();
  const renderer = useTemplateRenderer(canvas.extensions);
  const settings = useSettingsStore();
  const displayed = useDisplayedTemplates();
  let mounted = false;
  const ready = Promise.all([
    useTemplateStore().loadTemplates(),
    until(() => settings.isInitialized).toBe(true),
  ]).then(() => {
    if (mounted) canvas.start();
  });

  function connectMap() {
    locator.connectMap();
    displayed.connectMap();
    canvas.connectMap();
  }

  function handleBoardTile(event) {
    const { tileX, tileY, response } = event.detail ?? {};
    if (!(response instanceof Response)) return;
    if (canvas.observe(response, [tileX, tileY])) event.preventDefault();
  }

  function announceReady() {
    window.postMessage({ source: 'marukyu-marble-isolated', type: 'UI_READY' }, '*');
  }

  /**
   * Handle incoming messages from MAIN world API Interceptor
   * @param {MessageEvent} event
   */
  function handleMessage(event) {
    // Security: Only process messages from same window
    if (event.source !== window) return;

    const message = event.data;

    // Only process messages from our API Interceptor
    if (message?.source !== MESSAGE_SOURCE) return;

    const { type, data } = message;

    // Distribute message to appropriate store
    switch (type) {
      case 'INTERCEPTOR_READY':
        announceReady();
        break;

      case 'MAP_READY':
        connectMap();
        break;

      case 'USER_INFO':
        handleUserInfo(data);
        break;

      case 'USER_NOT_LOGGED_IN':
        handleUserNotLoggedIn(data);
        break;

      case 'PIXEL_DATA':
        handlePixelData(data);
        break;

      case 'TILE_SERVER_DETECTED':
        handleTileServerDetected(data);
        break;

      case 'TILE_RENDER_REQUEST':
        handleTileRenderRequest(message);
        break;

      default:
        break;
    }
  }

  /**
   * Handle USER_INFO message
   * @param {Object} data
   */
  function handleUserInfo(data) {
    userStore.setUserInfo({
      id: data.id,
      name: data.name,
      level: data.level,
      pixelsPainted: data.pixelsPainted,
      droplets: data.droplets,
      charges: data.charges,
      maxCharges: data.maxCharges,
      measuredAt: data.measuredAt,
      cooldownMs: data.cooldownMs,
      canPaint: data.canPaint,
    });
  }

  /**
   * Handle USER_NOT_LOGGED_IN message
   * @param {Object} data
   */
  function handleUserNotLoggedIn() {
    userStore.clearUserInfo();
  }

  /**
   * Handle PIXEL_DATA message (coordinate detection)
   * @param {Object} data
   */
  function handlePixelData(data) {
    coordStore.setCoords({
      tileX: data.tileX,
      tileY: data.tileY,
      pixelX: data.pixelX,
      pixelY: data.pixelY,
    });
  }

  /**
   * Handle TILE_RENDER_REQUEST message from API interceptor
   * @param {Object} message - { blobID, tileX, tileY, blob }
   */
  async function handleTileRenderRequest(message) {
    const { blobID, tileX, tileY, blob } = message;

    try {
      await ready;
      connectMap();
      const start = performance.now();
      // Requests queued before settings and IndexedDB were ready can still
      // use the independent path once the map is known.
      const coords = [tileX, tileY];
      const processedBlob = canvas.observe(blob, coords)
        ? blob
        : await renderer.drawTemplateOnTile(blob, coords);
      if (settings.debugLoggingEnabled) {
        const elapsed = (performance.now() - start).toFixed(1);
        console.info(`[Marukyu Marble] Tile processed in ${elapsed} ms (${processedBlob.size} bytes)`);
      }

      window.postMessage({
        source: MESSAGE_SOURCE,
        type: 'TILE_PROCESSED',
        blobID,
        processedBlob
      }, '*');
    } catch {
      // Return original blob on error
      window.postMessage({
        source: MESSAGE_SOURCE,
        type: 'TILE_PROCESSED',
        blobID,
        processedBlob: blob
      }, '*');
    }
  }

  /**
   * Handle TILE_SERVER_DETECTED message
   * @param {Object} data - { url }
   */
  function handleTileServerDetected(data) {
    if (data.url) {
      serverStore.setTileServerUrl(data.url);
    }
  }

  // Setup listener on component mount
  onMounted(() => {
    mounted = true;
    connectMap();
    window.addEventListener(BOARD_TILE_EVENT, handleBoardTile);
    window.addEventListener('message', handleMessage);
    announceReady();
  });

  // Cleanup listener on component unmount
  onUnmounted(() => {
    mounted = false;
    window.removeEventListener(BOARD_TILE_EVENT, handleBoardTile);
    window.removeEventListener('message', handleMessage);
  });

  return {
    // Expose for testing if needed
    handleMessage,
  };
}
