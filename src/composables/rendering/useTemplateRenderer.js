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
import { Template } from '@/models/Template';
import { useTemplateStore } from '@/stores/templateStore';
import { useIndexedDB } from '@/composables/storage/useIndexedDB';
import { useTileCache } from '@/composables/storage/useTileCache';
import { useErrorMap } from '@/composables/rendering/useErrorMap';
import { useEnhancedRendering } from '@/composables/rendering/useEnhancedRendering';
import { usePixelProgress } from '@/composables/rendering/usePixelProgress';

/**
 * Template rendering composable (Orchestrator)
 *
 * Coordinates tile rendering pipeline:
 * 1. Cache lookup
 * 2. Template matching
 * 3. Canvas rendering (delegates to useEnhancedRendering for crosshairs)
 * 4. Pixel progress counting (delegates to usePixelProgress)
 * 5. Error map overlay
 *
 * Reference: old-src/templateManager.js:487-1310
 * Reference: old-src/tileManager.js:249-365 (cache integration)
 */
export function useTemplateRenderer() {
  const templateStore = useTemplateStore();
  const db = useIndexedDB();
  const tileCache = useTileCache();
  const { createErrorMap } = useErrorMap();
  const { createEnhancement } = useEnhancedRendering();
  const { createTileProgress, countPixelProgress } = usePixelProgress();

  /**
   * Core rendering function (without cache)
   * @param {Blob} tileBlob - Canvas tile from Wplace API
   * @param {[number, number]} tileCoords - [tileX, tileY]
   * @returns {Promise<{blob: Blob, progress?: object}>} Render result and observations
   */
  async function renderTileCore(tileBlob, tileCoords) {
    const [tileX, tileY] = tileCoords;
    const tileSize = Template.TILE_SIZE;
    const drawMult = Template.SHREAD_SIZE;

    // STEP 1: Find matching templates
    const matchingTemplates = await findMatchingTemplates(tileX, tileY);

    if (matchingTemplates.length === 0) {
      return { blob: tileBlob };
    }

    // STEP 2: Create canvas
    const canvas = new OffscreenCanvas(tileSize * drawMult, tileSize * drawMult);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    // Draw base tile from server
    const baseBitmap = await createImageBitmap(tileBlob);
    try {
      ctx.drawImage(baseBitmap, 0, 0, canvas.width, canvas.height);
    } finally {
      baseBitmap.close();
    }

    // Snapshot the original pixels once for progress, diagnostics and crosshairs.
    const server = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const filters = templateStore.templates[0];
    if (!filters) return { blob: tileBlob };
    const errorMap = createErrorMap(filters);
    const stats = createTileProgress();
    for (const { template, tileKey, coords } of matchingTemplates) {
      const chunk = await db.loadTile(template.id, tileKey);
      if (!chunk) continue;
      const bitmap = await createImageBitmap(chunk);
      try {
        const layer = new OffscreenCanvas(bitmap.width, bitmap.height);
        const layerCtx = layer.getContext('2d', { willReadFrequently: true });
        layerCtx.drawImage(bitmap, 0, 0);
        const image = layerCtx.getImageData(0, 0, layer.width, layer.height);
        const enhancement = createEnhancement(filters, image, server, coords);
        countPixelProgress(stats, server, image, coords, errorMap, enhancement);
        if (enhancement?.apply()) layerCtx.putImageData(image, 0, 0);
        ctx.drawImage(layer, coords.pixelX * drawMult, coords.pixelY * drawMult);
      } finally {
        bitmap.close();
      }
    }

    errorMap?.draw(ctx);
    return { blob: await canvas.convertToBlob({ type: 'image/png' }), progress: stats };
  }

  /**
   * Main rendering function called for each tile update
   * Integrates with useTileCache for caching and pause functionality
   *
   * @param {Blob} tileBlob - Canvas tile from Wplace API
   * @param {[number, number]} tileCoords - [tileX, tileY]
   * @returns {Promise<Blob>} Modified tile with templates overlaid
   */
  async function drawTemplateOnTile(tileBlob, tileCoords) {
    if (!templateStore.templatesShouldBeDrawn || !templateStore.enabledTemplates.length) {
      return tileBlob;
    }
    const { blob, progress } = await tileCache.processTile(tileBlob, tileCoords, renderTileCore);
    if (progress) templateStore.setTileProgress(tileCoords.join(','), progress);
    return blob;
  }

  /**
   * Find templates that have tiles overlapping with current tile
   */
  async function findMatchingTemplates(tileX, tileY) {
    const matching = [];

    for (const template of templateStore.sortedTemplates) {
      if (!template.enabled) continue;

      const templateTileKeys = await db.getTemplateTileKeys(template.id);

      for (const tileKey of templateTileKeys) {
        const coords = Template.parseTileKey(tileKey);
        if (coords.tileX === tileX && coords.tileY === tileY) {
          matching.push({ template, tileKey, coords });
        }
      }
    }

    return matching;
  }

  return { drawTemplateOnTile };
}
