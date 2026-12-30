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

import { onScopeDispose } from 'vue';
import { useToolStore } from '@/stores/toolStore.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useReviewStore } from '@/stores/reviewStore.js';
import { useEventBus, useEventListener } from '@vueuse/core';
import { useColorFilter } from '@/composables/features/useColorFilter.js';
import { usePaletteLayout } from '@/composables/ui/usePaletteLayout.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { swatchSelector, swatchColor } from '@/utils/wplacePalette.js';
import { colorPalette, getColorKey } from '@/utils/colorPalette.js';

export function usePaletteShortcuts() {
  const status = useStatusStore();
  const tools = useToolStore(),
    templates = useTemplateStore(),
    review = useReviewStore();
  const navigation = useEventBus('mm-review-navigation');
  const { dock } = usePaletteLayout();
  const { enhanceOnly } = useColorFilter();
  let selecting = false;
  let originalCursor;

  function release() {
    if (!selecting) return;
    selecting = false;
    if (document.body.style.cursor === 'crosshair') document.body.style.cursor = originalCursor;
  }

  useEventListener(
    document,
    'keydown',
    (event) => {
      if (
        event.defaultPrevented ||
        !event.code ||
        selecting ||
        event.repeat ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        (event.altKey && !event.shiftKey)
      )
        return;
      const target = event.composedPath()[0];
      if (
        target?.isContentEditable ||
        target?.matches?.('input, textarea, select, [role="textbox"]')
      )
        return;
      const code = (event.altKey && event.shiftKey ? 'AltShift+' : '') + event.code;
      const name = Object.keys(tools.current.keys).find((key) => tools.current.keys[key] === code);
      if (!name) return;
      if (name !== 'highlight') {
        if ((name === 'nextScreen' || name === 'nextGroup') && !review.detail) return;
        event.preventDefault();
        if (name === 'overlay') templates.toggleOverlay();
        else if (name === 'correction') review.enabled = !review.enabled;
        else if (name === 'quick')
          tools
            .set('quick', !tools.current.quick)
            .catch((e) => status.handleDisplayError(e.message));
        else navigation.emit(name);
        return;
      }
      selecting = event.code;
      originalCursor = document.body.style.cursor;
      document.body.style.cursor = 'crosshair';
      if (code === 'KeyX')
        status.handleDisplayStatus('Hold X and click a Wplace color to highlight only that color.');
    },
    true
  );
  useEventListener(
    document,
    'keyup',
    (event) => {
      if (event.code === selecting || event.key === 'Alt' || event.key === 'Shift') release();
    },
    true
  );
  useEventListener(window, 'blur', release);
  useEventListener(document, 'visibilitychange', release);
  onScopeDispose(release);

  // Wplace can select a swatch before click. Keep the entire primary press
  // out of the host palette, but commit the highlight only on a completed click.
  useEventListener(
    window,
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'],
    (event) => {
      if (!selecting || event.button !== 0) return;
      const button = event.target.closest?.(swatchSelector);
      if (!button || !dock.value?.contains(button)) return;
      const color = swatchColor(button);
      if (!color) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.type !== 'click') return;
      if (color === colorPalette[0]) {
        status.handleDisplayStatus('The eraser cannot be highlighted.');
        return;
      }
      enhanceOnly(getColorKey(color.rgb));
    },
    true
  );
}
