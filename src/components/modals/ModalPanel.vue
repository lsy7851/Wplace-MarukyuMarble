<script setup>
/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { inject, nextTick, useTemplateRef, watch } from 'vue';
import FloatingPanel from '@/components/common/FloatingPanel.vue';

defineOptions({ inheritAttrs: false });
const props = defineProps({ open: Boolean, pinned: Boolean });
const emit = defineEmits(['escape']);

const overlayRoot = inject('overlayRoot');
const panel = useTemplateRef('panel');

// A closing panel stays in the DOM during its fade. It must not receive
// clicks or block Escape on a dialog opened before that animation ends.
function setClosing(element, closing) {
  element.inert = closing;
}

// Pinned colors and the map remain usable alongside these non-blocking dialogs.
watch(
  () => props.open,
  async (open, _, onCleanup) => {
    if (!open || props.pinned) return;
    const root = overlayRoot.getRootNode();
    // Capture the opener before an editor inside the dialog can claim focus.
    const previous = root.activeElement;
    let element;
    let closed = false;

    function onKeydown(event) {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
      const dialogs = overlayRoot.querySelectorAll('[role="dialog"]:not([data-pinned], [inert])');
      if (dialogs[dialogs.length - 1] !== element) return;
      event.preventDefault();
      emit('escape');
    }

    onCleanup(() => {
      closed = true;
      document.removeEventListener('keydown', onKeydown);
      if (element?.contains(root.activeElement)) previous?.focus({ preventScroll: true });
    });

    await nextTick();
    if (closed) return;
    element = panel.value.$el;
    if (!element.contains(root.activeElement)) element.focus({ preventScroll: true });
    document.addEventListener('keydown', onKeydown);
  },
  { immediate: true }
);
</script>

<template>
  <Teleport :to="overlayRoot">
    <Transition
      name="modal-fade"
      @before-leave="setClosing($event, true)"
      @before-enter="setClosing($event, false)"
    >
      <FloatingPanel
        v-if="open"
        ref="panel"
        tabindex="-1"
        :data-pinned="pinned ? '' : undefined"
        v-bind="$attrs"
        role="dialog"
        class="z-2147483646 overflow-hidden focus:outline-none"
      >
        <slot />
      </FloatingPanel>
    </Transition>
  </Teleport>
</template>
