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
import { displayStyle, styleDots } from '@/composables/rendering/displayDots.js';
import { decodeChunk, renderChunk } from '@/utils/workArea.js';
import { Template } from '@/models/Template';
import { useSettingsStore } from '@/stores/settingsStore.js';
import { useTemplateStore } from '@/stores/templateStore';
import { useIndexedDB } from '@/composables/storage/useIndexedDB';
import { useTileCache } from '@/composables/storage/useTileCache';
import { useErrorMap } from '@/composables/rendering/useErrorMap';
import { useEnhancedRendering } from '@/composables/rendering/useEnhancedRendering';
import { crosshairEdges, crosshairRuns } from '@/composables/rendering/crosshairEdges.js';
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
export function useTemplateRenderer(extensions) {
  const templateStore = useTemplateStore();
  const db = useIndexedDB();
  const tileCache = useTileCache();
  const settings = useSettingsStore();
  const { createErrorMap } = useErrorMap(settings);
  const { createEnhancement } = useEnhancedRendering(settings);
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

    if (matchingTemplates.length === 0 && !extensions?.inline(tileCoords).length) {
      return { blob: tileBlob };
    }

    // STEP 2: Create canvas
    const canvas = new OffscreenCanvas(tileSize * drawMult, tileSize * drawMult);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    // Keep the 3× output, but read the untouched board at its native size.
    // A nonstandard source can cover different subpixels within a single cell.
    let server;
    const baseBitmap = await createImageBitmap(tileBlob);
    try {
      ctx.drawImage(baseBitmap, 0, 0, canvas.width, canvas.height);
      if (baseBitmap.width === tileSize && baseBitmap.height === tileSize) {
        const sample = new OffscreenCanvas(tileSize, tileSize);
        const board = sample.getContext('2d', { willReadFrequently: true });
        board.drawImage(baseBitmap, 0, 0);
        server = board.getImageData(0, 0, tileSize, tileSize);
        sample.width = 0;
      } else {
        server = ctx.getImageData(0, 0, canvas.width, canvas.height);
      }
    } finally {
      baseBitmap.close();
    }

    const errorMap = createErrorMap();
    const progress = new Map();
    const edges = [];
    const dots = [];
    for (const { template, key, coords, crop, clip } of matchingTemplates) {
      const chunk = await db.loadTile(template.id, key);
      if (!chunk) continue;
      const bitmap = await decodeChunk(chunk, crop, clip);
      try {
        const layer = new OffscreenCanvas(bitmap.width, bitmap.height);
        const layerCtx = layer.getContext('2d', { willReadFrequently: true });
        layerCtx.drawImage(bitmap, 0, 0);
        const image = layerCtx.getImageData(0, 0, layer.width, layer.height);
        const edge = crosshairEdges(
          settings,
          {
            coords,
            disabledColors: template.disabledColors,
            enhancedColors: template.enhancedColors,
          },
          image,
          server,
          drawMult
        );
        if (edge) edges.push(edge);
        if (extensions?.needsInline()) {
          const sample = new OffscreenCanvas(bitmap.width / drawMult, bitmap.height / drawMult);
          const pixels = sample.getContext('2d', { willReadFrequently: true });
          pixels.imageSmoothingEnabled = false;
          pixels.drawImage(bitmap, 0, 0, sample.width, sample.height);
          dots.push({
            x: coords.pixelX,
            y: coords.pixelY,
            width: sample.width,
            height: sample.height,
            data: pixels.getImageData(0, 0, sample.width, sample.height).data,
          });
          sample.width = 0;
        }
        const enhancement = createEnhancement(template, image, server, coords);
        const stats = progress.get(template.id) ?? createTileProgress();
        progress.set(template.id, stats);
        countPixelProgress(stats, server, image, coords, {
          errorMap,
          enhancement,
          disabled: template.disabledColors,
        });
        const changed = enhancement?.apply();
        const display = displayStyle(template.options, window.mmmap?.getZoom?.() ?? Infinity);
        if (styleDots(image, display) || changed) layerCtx.putImageData(image, 0, 0);
        ctx.drawImage(layer, coords.pixelX * drawMult, coords.pixelY * drawMult);
      } finally {
        bitmap.close();
      }
    }

    const lines = extensions?.inline(tileCoords, edges);
    if (lines?.length) {
      const runs = crosshairRuns(lines, settings.crosshairOverArt, server, dots);
      const { rgb, alpha } = settings.crosshairColor;
      ctx.fillStyle = `rgba(${rgb.join(',')},${alpha / 255})`;
      for (let i = 0; i < runs.length; i += 4) {
        ctx.fillRect(runs[i], runs[i + 1], runs[i + 2], runs[i + 3]);
      }
    }
    errorMap?.draw(ctx);
    return { blob: await canvas.convertToBlob({ type: 'image/png' }), progress, edges };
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
    if (!templateStore.renderTemplates.length && !tileCache.paused.value) {
      return tileBlob;
    }
    const { blob, progress, edges } = await tileCache.processTile(
      tileBlob,
      tileCoords,
      renderTileCore
    );
    if (edges) extensions?.setEdges(tileCoords, edges);
    templateStore.setTileProgress(tileCoords.join(','), progress);
    return blob;
  }

  /**
   * Find templates that have tiles overlapping with current tile
   */
  async function findMatchingTemplates(tileX, tileY) {
    const matching = [];

    const prefix = Template.getTilePrefix(tileX, tileY);
    for (const template of templateStore.renderTemplates) {
      const keys = await db.getTemplateTileKeys(template.id, prefix);
      for (const tileKey of keys) {
        const part = renderChunk(template, tileKey);
        if (part) matching.push({ template, ...part });
      }
    }

    return matching;
  }

  return { drawTemplateOnTile };
}
