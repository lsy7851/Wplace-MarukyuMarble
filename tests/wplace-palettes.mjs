// SPDX-License-Identifier: MPL-2.0
import { colorPalette, getColorKey, getRGBCSS } from '../src/utils/colorPalette.js';

const counts = [1178222, 11165, 3814, 214707, 89404, 44, 81, 9999, 10000];

export function paintPanel(skin, expanded = true) {
  const pixel = skin === 'pixel';
  const buttons = colorPalette.flatMap(({ name, rgb, free }, id) => {
    if (!expanded && !free) return [];
    const color = id ? getRGBCSS(rgb) : 'transparent';
    const attrs = pixel ? 'class="game-color-swatch"' : `id="color-${id}"`;
    return `<button ${attrs} aria-label="${name}" aria-pressed="${id === 1}" style="background:${color}"></button>`;
  });
  // Transparent comes last. Expansion interleaves new colors in the grid.
  buttons.push(buttons.shift());
  if (expanded) buttons.splice(3, 0, buttons.splice(31, 1)[0]);
  return `<section class="${pixel ? 'game-paint-panel' : 'bottom-0'} fixture-${skin}" style="position:fixed;bottom:10px;left:12px;right:12px">
    <div class="${pixel ? 'game-panel-surface' : 'rounded-box'}">
      <header><h2>Paint pixel</h2></header>
      <button class="picker" aria-pressed="false" aria-label="Color Picker" style="background:black"></button>
      <div class="grid ${pixel ? 'paint-palette' : ''}">${buttons.join('')}</div>
    </div>
  </section>`;
}

export const panelStyles = `<style>
  #native .grid[hidden] {display:none}
  #native section {box-sizing:border-box;background:white;border:2px solid #182942;padding:12px;color:#182942;font:14px Arial}
  #native header {display:flex;align-items:center;gap:8px;margin-bottom:8px}
  #native h2 {margin:0;font-size:18px}
  #native .picker {position:absolute;right:12px;top:12px;width:24px;height:24px}
  #native .grid {display:grid;grid-template-columns:repeat(32,minmax(0,1fr));gap:4px}
  #native .grid button {min-width:0;aspect-ratio:1;padding:0;overflow:hidden;border:2px solid #21345188}
  #native .grid button:last-child {background:repeating-conic-gradient(#ddd 0% 25%,white 0% 50%) 0 0/8px 8px!important}
  #native .fixture-legacy,#native .fixture-legacy button {border-radius:7px}
  @media(max-width:900px) {#native .grid {grid-template-columns:repeat(12,minmax(0,1fr))}}
</style>`;

// Seed only the statistics. A layout test does not need million-pixel images.
export async function seedCounts(page) {
  const palette = Object.fromEntries(
    colorPalette.slice(1).map(({ rgb }, i) => [getColorKey(rgb), counts[i % counts.length]])
  );
  await page.evaluate(async (palette) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('marukyu-marble');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction('templates', 'readwrite');
    const total = Object.values(palette).reduce((a, b) => a + b);
    tx.objectStore('templates').put({
      id: 'counts',
      sortID: 1,
      displayName: 'Counts',
      enabled: true,
      coords: [1, 2, 0, 0],
      imageWidth: 4000,
      imageHeight: 4000,
      validPixelCount: total,
      pixelCount: total,
      colorPalette: palette,
    });
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  }, palette);
  await page.reload();
  await page.locator('#bm-overlay').waitFor();
}
