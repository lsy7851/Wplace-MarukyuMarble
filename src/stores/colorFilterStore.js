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

  async function update(changes) {
    const values = {};
    for (const [name, value] of Object.entries(changes)) {
      // The storage bridge uses structured cloning and cannot transfer Vue proxies.
      values[keys[name]] = Array.isArray(value) ? [...value] : value;
    }
    try {
      await chromeStorageCompat.sync.set(values);
      loadFromStorage(values);
      return true;
    } catch {
      status.handleDisplayError('Could not save color filter preferences.');
      return false;
    }
  }

  // Both the panel and its external toggle must wait for the same write.
  function guardedUpdate(name) {
    const saving = ref(false);
    async function commit(value) {
      if (saving.value) return false;
      saving.value = true;
      try {
        return await update({ [name]: value });
      } finally {
        saving.value = false;
      }
    }
    return [saving, commit];
  }

  const [savingCompact, updateCompactCollapsed] = guardedUpdate('compactCollapsed');
  const [savingExclusions, updateExcludedColors] = guardedUpdate('excludedColors');

  loadSettings();
  return {
    ...toRefs(preferences),
    loadFromStorage,
    savingExclusions,
    updateExcludedColors,
    updateViewMode: (viewMode) => update({ viewMode }),
    updateSortMode: (sortMode) => update({ sortMode }),
    updateIncludeWrongPixels: (includeWrongPixels) => update({ includeWrongPixels }),
    savingCompact,
    updateCompactCollapsed,
    resetSettings: () => update(defaults()),
  };
});
