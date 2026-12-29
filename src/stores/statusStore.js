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
import { ref } from 'vue';
import { useSettingsStore } from '@/stores/settingsStore.js';

export const useStatusStore = defineStore('status', () => {
  const error = ref('');

  function clearError() {
    error.value = '';
  }

  // Routine actions already have visible results in the workspace. Keep
  // their diagnostic details out of the layout, even when logging is on.
  function handleDisplayStatus(text) {
    clearError();
    if (useSettingsStore().debugLoggingEnabled) console.debug('[Marukyu Marble]', text);
  }

  function handleDisplayError(text) {
    error.value = text;
    console.error('[Marukyu Marble]', text);
  }

  return { error, clearError, handleDisplayStatus, handleDisplayError };
});
