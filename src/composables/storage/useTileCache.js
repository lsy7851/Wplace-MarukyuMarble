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

import { computed, ref, shallowReactive, watch } from 'vue';
import { createSharedComposable } from '@vueuse/core';
import { useSettingsStore } from '@/stores/settingsStore.js';

const MAX_CACHED = 500;
const MAX_FROZEN = 100;

function remember(map, key, value, limit) {
  // Map insertion order doubles as the least-recently-used queue.
  map.delete(key);
  map.set(key, value);
  if (map.size > limit) map.delete(map.keys().next().value);
}

async function sameTile(a, b) {
  if (a === b) return true;
  if (a.size !== b.size || a.type !== b.type) return false;
  // An edited PNG can have exactly the same length. Only compare bytes when
  // there is already a candidate entry for this coordinate.
  const [left, right] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()]);
  const x = new Uint8Array(left);
  const y = new Uint8Array(right);
  for (let i = 0; i < x.length; i++) {
    if (x[i] !== y[i]) return false;
  }
  return true;
}

export const useTileCache = createSharedComposable(() => {
  const settings = useSettingsStore();
  const cache = shallowReactive(new Map());
  const frozen = shallowReactive(new Map());
  const requests = new Map();
  let revision = 0;
  const enabled = computed(() => settings.smartCacheEnabled);
  const paused = computed(() => settings.tileRefreshPaused);
  const hits = ref(0);
  const misses = ref(0);
  const stats = computed(() => ({
    enabled: enabled.value,
    size: cache.size,
    maxSize: MAX_CACHED,
    frozen: frozen.size,
    hits: hits.value,
    misses: misses.value,
  }));

  function invalidateForSettingsChange() {
    revision++;
    requests.clear();
    cache.clear();
    if (!paused.value) frozen.clear();
  }

  watch(
    enabled,
    () => {
      cache.clear();
      hits.value = 0;
      misses.value = 0;
    },
    { flush: 'sync' }
  );
  watch(paused, invalidateForSettingsChange, { flush: 'sync' });

  function rememberForPause(key, blob) {
    if (!paused.value) remember(frozen, key, blob, MAX_FROZEN);
  }

  async function processTile(source, coords, render) {
    const key = coords.join(',');
    if (paused.value) return { blob: frozen.get(key) ?? source };

    // Serialize overlapping reads at one coordinate. Each caller gets an overlay
    // and a slower decode cannot replace the progress from a newer response.
    const previous = requests.get(key);
    const started = revision;
    const run = () => renderCurrent(key, source, coords, render, started);
    const pending = previous ? previous.then(run, run) : run();
    requests.set(key, pending);
    try {
      return await pending;
    } finally {
      if (requests.get(key) === pending) requests.delete(key);
    }
  }

  async function renderCurrent(key, source, coords, render, started) {
    const latest = () => ({ blob: frozen.get(key) ?? source });
    if (revision !== started) return latest();

    const entry = cache.get(key);
    if (entry && (await sameTile(entry.source, source))) {
      if (revision !== started) return latest();
      if (enabled.value) {
        hits.value++;
        remember(cache, key, entry, MAX_CACHED);
        rememberForPause(key, entry.blob);
        return { blob: entry.blob };
      }
    }
    if (revision !== started) return latest();
    const result = await render(source, coords);
    if (revision !== started) return latest();
    if (result.progress) {
      if (enabled.value) {
        misses.value++;
        remember(cache, key, { source, blob: result.blob }, MAX_CACHED);
      }
      // Pause still works when the user opts out of reusing processed tiles.
      rememberForPause(key, result.blob);
    }
    return result;
  }

  function forget(name) {
    cache.delete(name);
  }

  return { processTile, rememberForPause, invalidateForSettingsChange, forget, paused, stats };
});
