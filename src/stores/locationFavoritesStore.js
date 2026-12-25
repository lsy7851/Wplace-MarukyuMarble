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
import { computed, ref } from 'vue';
import { chromeStorageCompat } from '@/utils/storageCompat.js';
import { isValidLatLng } from '@/utils/coordinates.js';

const key = 'bm-location-favorites';
const part = (index) => key + ':' + index;
const sync = chromeStorageCompat.sync;

function normalize(location) {
  const latitude = location?.lat;
  const longitude = location?.lon ?? location?.lng;
  if (!String(latitude ?? '').trim() || !String(longitude ?? '').trim()) return null;
  const lat = Number(latitude),
    lon = Number(longitude);
  if (!isValidLatLng(lat, lon) || !location.primaryName) return null;
  return {
    lat,
    lon,
    primaryName: String(location.primaryName),
    secondaryInfo: String(location.secondaryInfo || ''),
    fullAddress: String(location.fullAddress || ''),
    addedAt: location.addedAt ?? Date.now(),
  };
}

function unique(records) {
  const items = new Map();
  for (const data of records) {
    const record = normalize(data);
    if (!record) continue;
    const id = [record.lat, record.lon].join(',');
    if (!items.has(id)) items.set(id, record);
  }
  return [...items.values()];
}

function readSkirkFavorites() {
  try {
    const records = JSON.parse(localStorage.getItem('bm-search-favorites'));
    return Array.isArray(records) ? unique(records) : [];
  } catch {
    return [];
  }
}

// Group whole entries below the per-item sync quota, including UTF-8 names.
// A single group keeps the original storage format for existing installations.
function splitFavorites(items) {
  const encoder = new TextEncoder();
  const groups = [[]];
  let used = 2;
  for (const item of items) {
    const bytes = encoder.encode(JSON.stringify(item)).length + 1;
    if (bytes > 7800) throw new Error('A favorite is too large to sync. Shorten its name.');
    if (used + bytes > 7800) {
      groups.push([]);
      used = 2;
    }
    groups.at(-1).push(item);
    used += bytes;
  }
  return groups;
}

export const useLocationFavoritesStore = defineStore('locationFavorites', () => {
  const favorites = ref([]);
  const originals = ref([]);
  const isLoaded = ref(false);
  const filterQuery = ref('');
  const error = ref('');
  let parts = 0;
  let loading;
  let pending = Promise.resolve();
  const count = computed(() => favorites.value.length);
  const filteredFavorites = computed(() => {
    const text = filterQuery.value.toLowerCase().trim();
    return favorites.value.filter((fav) =>
      [fav.primaryName, fav.secondaryInfo, fav.fullAddress].join(' ').toLowerCase().includes(text)
    );
  });
  const importable = computed(() =>
    originals.value.filter((fav) => !isFavorited(fav.lat, fav.lon))
  );

  async function readFavorites() {
    const header = (await sync.get(key))[key] ?? [];
    const count = header.parts ?? 0;
    if (Array.isArray(header)) return { items: unique(header), count: 0 };
    if (!Number.isInteger(count) || count < 1 || count > 512) throw new Error('Invalid favorites');
    const keys = Array.from({ length: count }, (_, i) => part(i));
    const groups = await sync.get(keys);
    if (keys.some((k) => !Array.isArray(groups[k])))
      throw new Error('Favorites are still syncing.');
    return { items: unique(keys.flatMap((k) => groups[k])), count };
  }

  async function loadFavorites() {
    originals.value = readSkirkFavorites();
    if (loading) return loading;
    loading = readFavorites()
      .then((data) => {
        favorites.value = data.items;
        parts = data.count;
        isLoaded.value = true;
        error.value = '';
      })
      .catch(() => {
        error.value = 'Could not load favorites. Reopen search to try again.';
        isLoaded.value = false;
      })
      .finally(() => {
        loading = undefined;
      });
    return loading;
  }

  function change(makeList) {
    pending = pending
      .then(async () => {
        if (!isLoaded.value) await loadFavorites();
        if (!isLoaded.value) return false;
        error.value = '';
        const next = unique(makeList(favorites.value));
        const groups = splitFavorites(next);
        const count = groups.length === 1 ? 0 : groups.length;
        const update = { [key]: count ? { parts: count } : next };
        if (count)
          groups.forEach((group, i) => {
            update[part(i)] = group;
          });
        await sync.set(update);
        favorites.value = next;
        const obsolete = Array.from({ length: Math.max(0, parts - count) }, (_, i) =>
          part(count + i)
        );
        parts = count;
        if (obsolete.length) await sync.remove(obsolete);
        return true;
      })
      .catch((e) => {
        error.value = 'Could not sync favorites. ' + e.message;
        return false;
      });
    return pending;
  }

  function isFavorited(lat, lon) {
    return favorites.value.some((fav) => fav.lat === Number(lat) && fav.lon === Number(lon));
  }

  function toggleFavorite(location) {
    const record = normalize(location);
    if (!record) return false;
    return change((list) =>
      isFavorited(record.lat, record.lon)
        ? list.filter((fav) => fav.lat !== record.lat || fav.lon !== record.lon)
        : [...list, record]
    );
  }

  return {
    favorites,
    filteredFavorites,
    isLoaded,
    filterQuery,
    count,
    error,
    importable,
    loadFavorites,
    isFavorited,
    toggleFavorite,
    addFavorite: (location) => change((list) => [...list, location]),
    removeFavorite: (lat, lon) =>
      change((list) => list.filter((item) => item.lat !== Number(lat) || item.lon !== Number(lon))),
    clearAllFavorites: () => change(() => []),
    importFavorites: () => change((list) => [...list, ...importable.value]),
  };
});
