<script setup>
// SPDX-License-Identifier: MPL-2.0
import { computed, inject, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { useIndexedDB } from '@/composables/storage/useIndexedDB.js';
import { usePaletteLayout } from '@/composables/ui/usePaletteLayout.js';
import { useTemplateStore } from '@/stores/templateStore.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { t } from '@/i18n/index.js';
import { pickTemplateColor } from '@/utils/pixelInspection.js';
import { containingCell } from '@/utils/referenceArt.js';
import { findSwatch } from '@/utils/wplacePalette.js';

const root = inject('overlayRoot');
const templates = useTemplateStore();
const db = useIndexedDB();
const status = useStatusStore();
const { dock, bounds, viewport } = usePaletteLayout();
const active = shallowRef(null);
const busy = ref(false);
const message = ref('');
const hintPosition = computed(() => {
  const { top, bottom } = bounds.value;
  return top > viewport.height.value - bottom
    ? { bottom: viewport.height.value - top + 6 + 'px' }
    : { top: bottom + 6 + 'px' };
});

function cancel() {
  active.value?.abort();
  active.value = null;
  message.value = '';
  busy.value = false;
}

function toggle() {
  if (active.value) return cancel();
  const map = window.mmmap;
  const canvas = map?.getCanvas?.();
  if (!canvas?.isConnected || !map.unproject) {
    status.handleDisplayError('The map is not ready yet.');
    return;
  }
  const controller = new AbortController();
  const { signal } = controller;
  active.value = controller;
  canvas.classList.add('mm-pick-template');
  signal.addEventListener('abort', () => canvas.classList.remove('mm-pick-template'));
  window.addEventListener('blur', cancel, { signal });
  document.addEventListener('visibilitychange', cancel, { signal });
  const options = { signal, capture: true, passive: false };
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      cancel();
    },
    options
  );

  // Some paint tools start on press. Keep the whole gesture off the map,
  // and only read the template for a completed primary click or tap.
  function intercept(e) {
    if ((e.type === 'pointermove' || e.type === 'mousemove') && !e.buttons) return;
    if (e.target !== canvas) {
      if (e.type === 'click' && !e.target.closest?.('#mm-template-picker, #bm-button-move'))
        cancel();
      return;
    }
    e.stopImmediatePropagation();
    // Let the browser synthesize a click for a tap.
    if (!e.type.startsWith('touch')) e.preventDefault();
    if (e.type === 'click' && e.button === 0 && !busy.value) pick(e);
  }
  for (const type of [
    'pointerdown',
    'pointermove',
    'mousedown',
    'mousemove',
    'touchstart',
    'touchmove',
    'touchend',
    'pointerup',
    'mouseup',
    'click',
    'dblclick',
  ])
    window.addEventListener(type, intercept, options);

  async function pick(event) {
    busy.value = true;
    message.value = '';
    try {
      const rect = canvas.getBoundingClientRect();
      const point = map.unproject([
        ((event.clientX - rect.left) * canvas.clientWidth) / rect.width,
        ((event.clientY - rect.top) * canvas.clientHeight) / rect.height,
      ]);
      if (!Number.isFinite(point?.lng + point?.lat)) throw new Error();
      const key = await pickTemplateColor(templates.renderTemplates, db, containingCell(point));
      if (signal.aborted) return;
      if (window.mmmap !== map || !canvas.isConnected) return cancel();
      if (!key) {
        message.value = 'No visible template color here. Try another pixel.';
        return;
      }
      const swatch = findSwatch(key);
      if (!swatch || !dock.value?.contains(swatch)) {
        message.value = 'This color is unavailable in the open palette.';
        return;
      }
      cancel();
      swatch.click();
    } catch {
      if (!signal.aborted) message.value = 'Could not read the template color.';
    } finally {
      if (!signal.aborted) busy.value = false;
    }
  }
}
watch([dock, () => templates.renderTemplates], cancel);
onScopeDispose(cancel);
</script>

<template>
  <button
    v-if="templates.renderTemplates.length"
    id="mm-template-picker"
    type="button"
    :aria-pressed="!!active"
    :aria-busy="busy"
    :aria-label="t('Pick a template color')"
    :title="t(active ? 'Cancel template color picking' : 'Pick a template color')"
    @click.stop="toggle"
  >
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="m10 7 7 7m-5-5 5-5a2.12 2.12 0 1 1 3 3l-5 5M11 8 4 15v3l-1 3 3-1h3l7-7" />
    </svg>
  </button>
  <Teleport v-if="active && bounds" :to="root">
    <span
      id="mm-picker-hint"
      role="status"
      :style="hintPosition"
      class="pointer-events-none fixed inset-x-0 z-mm-hint mx-auto w-fit max-w-[95vw] rounded-mm-small bg-mm-surface px-2 py-1.5 text-center text-mm-label text-mm-text shadow-mm-panel"
    >
      {{ t(message || 'Pick a template pixel. Press Esc or tap the eyedropper again to cancel.') }}
    </span>
  </Teleport>
</template>
