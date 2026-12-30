// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSource } from '../aliased.mjs';
import { installCanvas } from '../archive/canvas.mjs';
const { displayStyle, styleDots, filterDots, createOverlay } = await loadSource(`
 export * from '@/composables/rendering/displayDots.js';
 export {filterDots} from '@/composables/rendering/templateFilter.js';
 export {createOverlay} from '@/composables/rendering/overlayPatches.js';
`);
installCanvas();
function sample() {
  const image = new ImageData(6, 3);
  image.data.set([10, 0, 50, 255], 28);
  image.data.set([12, 34, 56, 255], 40);
  return image;
}
test('render-only shapes preserve transparent cells and respect disabled targets and zoom', () => {
  for (const [shape, n] of Object.entries({ dot: 1, square: 9, plus: 5, cross: 5, slash: 3 })) {
    const image = sample();
    filterDots(image, ['12,34,56'], 3);
    styleDots(image, displayStyle({ shape, opacity: 50 }, 14));
    const shown = Array.from(image.data).filter((c, i) => i % 4 === 3 && c > 0);
    assert.equal(shown.length, n);
    assert.equal(
      shown.every((n) => n === 128),
      true
    );
    assert.equal(image.data[43], 0);
  }
  assert.equal(displayStyle({ shape: 'cross', minZoom: 13 }, 12.5), undefined);
  assert.equal(displayStyle({ tags: ['a'] }, 14), undefined);
  assert.equal(displayStyle({ shape: 'square', minZoom: 13 }, 13).shape, 'square');
});
test('patches use the same presentation after progress counting and leave the source intact', () => {
  const chunk = {
    coords: { pixelX: 0, pixelY: 0 },
    disabledColors: [],
    enhancedColors: [],
    display: { opacity: 25, shape: 'plus' },
  };
  const image = sample();
  const painter = createOverlay({ errorMapEnabled: false, enhanceWrongColors: false }, 1);
  const options = painter.prepare(chunk, image, { width: 1000 });
  assert.equal(image.data[31], 255);
  options.apply();
  const [patch] = painter.finish();
  assert.equal(patch.image.data[31], 64);
  assert.equal(patch.image.data[7], 64);
});
