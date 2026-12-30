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

// Pixel uses swatches and named toggles. Legacy also exposes numbered
// colors. Only inspect these controls inside a paint panel, never the store.
export const swatchSelector =
  'button[id^="color-"], button.game-color-swatch, .paint-palette button, button[aria-pressed][aria-label]';

const byBackground = new Map(paintColors.map((color) => [getRGBCSS(color.rgb), color]));
const byName = new Map(colorPalette.map((color) => [color.name.toLowerCase(), color]));

export function isVisibleControl(element) {
  return (
    !element.closest('[hidden], [aria-hidden="true"], [inert]') &&
    element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility === 'visible'
  );
}

export function swatchColor(button) {
  if (!button || button.id === 'mm-template-picker') return;
  const id = button.id.match(/^color-(\d+)$/)?.[1];
  if (id !== undefined) return colorPalette[id];

  const label = (button.getAttribute('aria-label') || button.title).trim().toLowerCase();
  const named = byName.get(label);
  // Tool buttons (picker, undo, opacity, etc.) can also be colored toggles.
  if (!button.matches('.game-color-swatch, .paint-palette button')) return named;
  if (named === colorPalette[0] || label === 'eraser') return colorPalette[0];

  // Neither order nor the set of visible colors is stable across expansion.
  // Some themes paint the inner square rather than the interactive button.
  const square = button.querySelector(':scope > :not(.bm-left-badge)[style*="background"]');
  return (
    (square && byBackground.get(getComputedStyle(square).backgroundColor)) ??
    byBackground.get(getComputedStyle(button).backgroundColor) ??
    named
  );
}

// Watch hidden panels too. Switching skins can unhide an existing panel
// instead of replacing the old one.
export function paintPanels() {
  const selector = '.game-paint-panel, .paint-panel';
  const panels = new Set(document.querySelectorAll(selector));
  const anchors = document.querySelectorAll(
    'button#color-1, .paint-palette, button[aria-pressed][aria-label="Black" i]'
  );
  for (const anchor of anchors) {
    if (anchor.closest(selector)) continue;
    for (let el = anchor.parentElement; el && el !== document.body; el = el.parentElement) {
      if (!el.querySelector('h2, header, [role="heading"]')) continue;
      if (
        !anchor.matches('#color-1, .paint-palette') &&
        !el.querySelector('button[aria-pressed][aria-label="Transparent" i]')
      )
        continue;
      if (
        ['absolute', 'fixed'].includes(getComputedStyle(el).position) ||
        [...el.classList].some((name) => name.startsWith('bottom-'))
      ) {
        panels.add(el);
        break;
      }
    }
  }
  return [...panels];
}

export function findPaintPanel(panels = paintPanels()) {
  // A collapsed toolbar can retain its picker and other pressed buttons
  // after a different palette has opened. Require an actual visible color.
  return panels.find(
    (panel) =>
      isVisibleControl(panel) &&
      [...panel.querySelectorAll(swatchSelector)].some((button) => {
        if (!isVisibleControl(button)) return false;
        const color = swatchColor(button);
        return color && color !== colorPalette[0];
      })
  );
}

export function findSwatch(key) {
  const panel = findPaintPanel();
  if (!panel) return;
  return [...panel.querySelectorAll(swatchSelector)].find((button) => {
    if (
      button.matches(':disabled, [aria-disabled="true"], [data-locked="true"]') ||
      !isVisibleControl(button)
    )
      return false;
    const color = swatchColor(button);
    return color && color !== colorPalette[0] && getColorKey(color.rgb) === key;
  });
}
