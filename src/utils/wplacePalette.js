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

import { colorPalette, paintColors, getColorKey, getRGBCSS } from '@/utils/colorPalette.js';

export const swatchSelector = 'button[id^="color-"], .game-paint-panel button.game-color-swatch';
const byBackground = new Map(paintColors.map((color) => [getRGBCSS(color.rgb), color]));

export function swatchColor(button) {
  const id = button?.id.match(/^color-(\d+)$/)?.[1];
  if (id !== undefined) return colorPalette[id];
  if (!button?.matches('.game-paint-panel button.game-color-swatch')) return;
  // Do not infer panel order. A palette can be reordered or contain a subset.
  return byBackground.get(getComputedStyle(button).backgroundColor);
}

export function findSwatch(key) {
  return [...document.querySelectorAll(swatchSelector)].find((button) => {
    if (button.matches(':disabled, [aria-disabled="true"]') || button.closest('[hidden]'))
      return false;
    const color = swatchColor(button);
    return color && color !== colorPalette[0] && getColorKey(color.rgb) === key;
  });
}
