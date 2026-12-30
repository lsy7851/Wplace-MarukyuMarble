// SPDX-License-Identifier: MPL-2.0
import { defineStore } from 'pinia';
import { shallowReactive } from 'vue';

// Share original compressed blobs. No overlay pixels, downloads or polling.
export const useBoardFeed = defineStore('board-feed', () => {
  const recent = shallowReactive(new Map());
  let bytes = 0;
  function remember(name, blob) {
    if (!blob?.size) return;
    const previous = recent.get(name);
    if (previous?.blob === blob) return;
    bytes += blob.size - (previous?.blob.size ?? 0);
    recent.delete(name);
    recent.set(name, { blob, at: Date.now() });
    while (recent.size > 32 || bytes > 24 * 1024 * 1024) {
      const first = recent.keys().next().value;
      bytes -= recent.get(first).blob.size;
      recent.delete(first);
    }
  }
  return { recent, remember };
});
