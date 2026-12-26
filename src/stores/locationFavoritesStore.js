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
import { isValidLatLng, isValidZoom } from '@/utils/coordinates.js';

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
  const zoom =
    typeof location.zoom === 'string' && location.zoom.trim()
      ? Number(location.zoom)
      : location.zoom;
  return {
    lat,
    lon,
    ...(isValidZoom(zoom) ? { zoom } : {}),
    primaryName: String(location.primaryName),
    secondaryInfo: String(location.secondaryInfo || ''),
    fullAddress: String(location.fullAddress || ''),
    addedAt: location.addedAt ?? Date.now(),
  };
}

function matches(item, lat, lon) {
  const record = normalize(item);
  return record?.lat === lat && record.lon === lon;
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
    if (Array.isArray(header)) return { items: header, count: 0 };
    if (!Number.isInteger(count) || count < 1 || count > 512) throw new Error('Invalid favorites');
    const keys = Array.from({ length: count }, (_, i) => part(i));
    const groups = await sync.get(keys);
    if (keys.some((k) => !Array.isArray(groups[k])))
      throw new Error('Favorites are still syncing.');
    return { items: keys.flatMap((k) => groups[k]), count };
  }

  async function loadFavorites() {
    originals.value = readSkirkFavorites();
    if (loading) return loading;
    isLoaded.value = false;
    loading = pending
      .then(readFavorites)
      .then((data) => {
        favorites.value = unique(data.items);
        isLoaded.value = true;
        error.value = '';
      })
      .catch(() => {
        error.value = 'Could not load favorites. Reopen favorites to try again.';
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
        error.value = '';
        // Start from the latest raw records. Preserve legacy fields and edits
        // from other tabs, even when our displayed list is filtered.
        const { items, count: parts } = await readFavorites();
        favorites.value = unique(items);
        const next = makeList(items);
        const groups = splitFavorites(next);
        const count = groups.length === 1 ? 0 : groups.length;
        const update = { [key]: count ? { parts: count } : next };
        if (count)
          groups.forEach((group, i) => {
            update[part(i)] = group;
          });
        await sync.set(update);
        favorites.value = unique(next);
        const obsolete = Array.from({ length: Math.max(0, parts - count) }, (_, i) =>
          part(count + i)
        );
        // The new header and records are already saved. A cleanup failure
        // must not prompt the user to submit the same change again.
        if (obsolete.length) {
          try {
            await sync.remove(obsolete);
          } catch {
            error.value = 'Favorites saved, but some unused sync data could not be removed.';
          }
        }
        return true;
      })
      .catch((e) => {
        error.value = 'Could not sync favorites. ' + e.message;
        return false;
      });
    return pending;
  }

  function isFavorited(lat, lon) {
    // A MapLibre round trip can shift the center by a fraction of a degree
    // far below one pixel. Keep exact coordinates for storage and edits.
    return favorites.value.some(
      (fav) => Math.abs(fav.lat - lat) < 1e-9 && Math.abs(fav.lon - lon) < 1e-9
    );
  }

  function addFavorite(location) {
    const record = normalize(location);
    if (!record) return false;
    return change((list) => {
      if (isFavorited(record.lat, record.lon))
        throw new Error('This location is already in your favorites.');
      return [...list, record];
    });
  }

  function renameFavorite(location, name) {
    const primaryName = name.trim();
    if (!primaryName) return false;
    return change((list) => {
      const index = list.findIndex((item) => matches(item, location.lat, location.lon));
      if (index === -1) throw new Error('This favorite no longer exists.');
      list[index] = { ...list[index], primaryName };
      return list;
    });
  }

  function removeFavorite(lat, lon) {
    return change((list) => list.filter((item) => !matches(item, lat, lon)));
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
    renameFavorite,
    addFavorite,
    removeFavorite,
    clearAllFavorites: () => change(() => []),
    importFavorites: () => change((list) => [...list, ...importable.value.map(normalize)]),
  };
});
