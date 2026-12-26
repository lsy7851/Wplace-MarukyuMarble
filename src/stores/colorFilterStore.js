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

import { defineStore } from 'pinia';
import { reactive, ref, toRefs } from 'vue';
import { chromeStorageCompat } from '@/utils/storageCompat.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { FILTER_KEYS as keys } from './settings/storageKeys.js';

function defaults() {
  return {
    excludedColors: [],
    viewMode: 'grid',
    sortMode: 'default',
    compactCollapsed: false,
    includeWrongPixels: false,
  };
}

export const useColorFilterStore = defineStore('colorFilter', () => {
  const preferences = reactive(defaults());
  const status = useStatusStore();
  const pending = new Set();
  const savingCompact = ref(false);

  // A click during startup takes precedence over an older stored preference.
  async function loadSettings() {
    try {
      const stored = await chromeStorageCompat.sync.get(Object.values(keys));
      loadFromStorage(stored, true);
    } catch {
      status.handleDisplayError('Could not load color filter preferences.');
    }
  }

  function loadFromStorage(stored, initial = false) {
    for (const [name, key] of Object.entries(keys)) {
      const value = stored[key];
      if (value === undefined || (initial && pending.has(name))) continue;
      if (!initial) pending.add(name);
      if (Array.isArray(preferences[name])) {
        if (Array.isArray(value)) preferences[name] = value;
      } else if (typeof value === typeof preferences[name]) {
        preferences[name] = value;
      }
    }
  }

  function update(changes) {
    const values = {};
    for (const [name, value] of Object.entries(changes)) {
      pending.add(name);
      preferences[name] = value;
      // The storage bridge uses structured cloning and cannot transfer Vue proxies.
      values[keys[name]] = Array.isArray(value) ? [...value] : value;
    }
    return save(values);
  }

  async function save(values) {
    try {
      await chromeStorageCompat.sync.set(values);
      return true;
    } catch {
      status.handleDisplayError('Could not save color filter preferences.');
      return false;
    }
  }

  // Reloading after the panel disappears can discard a queued storage message.
  // Keep the last confirmed state until the extension acknowledges the write.
  async function updateCompactCollapsed(value) {
    if (savingCompact.value) return;
    savingCompact.value = true;
    pending.add('compactCollapsed');
    try {
      if (await save({ [keys.compactCollapsed]: value })) preferences.compactCollapsed = value;
    } finally {
      savingCompact.value = false;
    }
  }

  loadSettings();
  return {
    ...toRefs(preferences),
    loadFromStorage,
    updateExcludedColors: (excludedColors) => update({ excludedColors }),
    updateViewMode: (viewMode) => update({ viewMode }),
    updateSortMode: (sortMode) => update({ sortMode }),
    updateIncludeWrongPixels: (includeWrongPixels) => update({ includeWrongPixels }),
    savingCompact,
    updateCompactCollapsed,
    resetSettings: () => update(defaults()),
  };
});
