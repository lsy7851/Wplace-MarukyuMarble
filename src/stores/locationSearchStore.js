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
import { ref, computed } from 'vue';
import { searchPlaces } from '@/utils/placeSearch.js';

export const useLocationSearchStore = defineStore('locationSearch', () => {
  const isOpen = ref(false);
  const query = ref('');
  const results = ref([]);
  const isLoading = ref(false);
  const error = ref('');
  const hasResults = computed(() => results.value.length > 0);
  const hasQuery = computed(() => Boolean(query.value.trim()));

  const cache = new Map();
  let timer;
  let request;
  let nextRequest = 0;

  function cancelPending() {
    clearTimeout(timer);
    request?.abort();
    request = undefined;
    isLoading.value = false;
  }

  function clearAll() {
    cancelPending();
    query.value = '';
    results.value = [];
    error.value = '';
  }

  function close() {
    clearAll();
    isOpen.value = false;
  }

  async function run(text) {
    nextRequest = Date.now() + 1250;
    const controller = new AbortController();
    request = controller;
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const places = await searchPlaces(text, controller.signal);
      if (request !== controller) return;
      if (cache.size >= 20) cache.delete(cache.keys().next().value);
      cache.set(text, places);
      results.value = places;
    } catch {
      if (request === controller) error.value = 'Could not search places. Press Enter to retry.';
    } finally {
      clearTimeout(timeout);
      if (request === controller) {
        request = undefined;
        isLoading.value = false;
      }
    }
  }

  function search(value, immediate = false) {
    const text = value.trim();
    if (request && query.value.trim() === text) {
      query.value = value;
      return;
    }
    clearAll();
    query.value = value;
    if (!text) return;
    if (cache.has(text)) {
      results.value = cache.get(text);
      return;
    }
    isLoading.value = true;
    const delay = Math.max(immediate ? 0 : 650, nextRequest - Date.now());
    timer = setTimeout(() => run(text), delay);
  }

  function open() {
    isOpen.value = true;
  }
  return {
    isOpen,
    open,
    close,
    toggle: () => (isOpen.value ? close() : open()),
    query,
    results,
    isLoading,
    error,
    hasResults,
    hasQuery,
    search,
    cancelPending,
    clearAll,
  };
});
