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
import { useEventListener } from '@vueuse/core';
import { useColorFilter } from '@/composables/features/useColorFilter.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { colorPalette, getColorKey } from '@/utils/colorPalette.js';

export function usePaletteShortcuts() {
  const status = useStatusStore();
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
        event.code !== 'KeyX' ||
        selecting ||
        event.repeat ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return;
      const target = event.composedPath()[0];
      if (
        target?.isContentEditable ||
        target?.matches?.('input, textarea, select, [role="textbox"]')
      )
        return;
      selecting = true;
      originalCursor = document.body.style.cursor;
      document.body.style.cursor = 'crosshair';
      status.handleDisplayStatus('Hold X and click a Wplace color to highlight only that color.');
    },
    true
  );
  useEventListener(
    document,
    'keyup',
    (event) => {
      if (event.code === 'KeyX') release();
    },
    true
  );
  useEventListener(window, 'blur', release);
  useEventListener(document, 'visibilitychange', release);
  onScopeDispose(release);

  useEventListener(
    document,
    'click',
    (event) => {
      if (!selecting) return;
      const button = event.target.closest?.('button[id^="color-"]');
      const id = button?.id.match(/^color-(\d+)$/)?.[1];
      const color = colorPalette[id];
      if (!color) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (id === '0') {
        status.handleDisplayStatus('The eraser cannot be highlighted.');
        return;
      }
      enhanceOnly(getColorKey(color.rgb));
    },
    true
  );
}
