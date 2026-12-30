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

import { Template } from '@/models/Template.js';
import { useServerStore } from '@/stores/serverStore.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { useIndexedDB } from '@/composables/storage/useIndexedDB.js';
import { downloadBlob } from '@/utils/download.js';
import { INDEXED_TILE, indexedHeader } from '@/utils/indexedTile.js';

// Older local templates did not store dimensions. Read only the headers.
async function dimensions(template) {
  if (template.imageWidth && template.imageHeight) {
    return { width: template.imageWidth, height: template.imageHeight };
  }
  const db = useIndexedDB();
  const [tx, ty, px, py] = template.coords;
  let width = 0,
    height = 0;
  for (const key of await db.getTemplateTileKeys(template.id)) {
    const { tileX, tileY, pixelX, pixelY } = Template.parseTileKey(key);
    const blob = await db.loadTile(template.id, key);
    if (!blob) throw new Error('Template tiles are unavailable.');
    const view = new DataView(await blob.slice(0, 24).arrayBuffer());
    const { width: w, height: h } =
      blob.type === INDEXED_TILE
        ? indexedHeader(new Uint8Array(view.buffer), blob.size)
        : {
            width: view.getUint32(16) / Template.SHREAD_SIZE,
            height: view.getUint32(20) / Template.SHREAD_SIZE,
          };
    width = Math.max(width, (tileX - tx) * Template.TILE_SIZE + pixelX - px + w);
    height = Math.max(height, (tileY - ty) * Template.TILE_SIZE + pixelY - py + h);
  }
  return { width, height };
}

async function drawBoardRegion(ctx, region, base) {
  const { tileX, tileY, pixelX, pixelY, x, y, width, height } = region;
  // The interceptor passes raw requests through without overlays, even while paused.
  const url = `${base}/${tileX}/${tileY}.png?raw=true`;
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Tile ${tileX},${tileY} returned HTTP ${response.status}.`);
  const image = await createImageBitmap(await response.blob());
  try {
    if (image.width !== Template.TILE_SIZE || image.height !== Template.TILE_SIZE) {
      throw new Error(`Unexpected image size for tile ${tileX},${tileY}.`);
    }
    ctx.drawImage(image, pixelX, pixelY, width, height, x, y, width, height);
  } finally {
    image.close();
  }
}

export function useScreenshot() {
  const server = useServerStore();
  const status = useStatusStore();
  async function saveTemplateScreenshot(template) {
    if (!template) throw new Error('No template loaded.');
    if (!template.coords || !Template.validateCoordinates(...template.coords)) {
      throw new Error('Template coordinates are unavailable.');
    }
    const base = server.tileServerBaseUrl;
    if (!base) throw new Error('Open the board to load its tiles first.');
    const { width, height } = await dimensions(template);
    if (![width, height].every((n) => Number.isInteger(n) && n > 0))
      throw new Error('Template size is unavailable.');
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('The screenshot is too large for this browser.');
    ctx.imageSmoothingEnabled = false;
    status.handleDisplayStatus(`Capturing ${template.displayName} (${width}×${height})…`);
    for (const region of Template.regions(template.coords, width, height)) {
      await drawBoardRegion(ctx, region, base);
    }
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const [tx, ty, px, py] = template.coords;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    downloadBlob(
      blob,
      `wplace_template_area_${String(tx).padStart(4, '0')},${String(ty).padStart(4, '0')}_${stamp}.png`
    );
    status.handleDisplayStatus(
      `Saved ${template.displayName} (${width}×${height}px) at tile ${tx},${ty} • pixel ${px},${py}.`
    );
  }
  return { saveTemplateScreenshot };
}
