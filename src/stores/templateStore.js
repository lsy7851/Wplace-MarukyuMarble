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
import { libraryOptions } from '@/utils/libraryOptions.js';
import { chromeStorageCompat } from '@/utils/storageCompat.js';
import { moveEntry } from '@/utils/templatePlacement.js';
import { areaFields } from '@/utils/areaGeometry.js';
import { measureArea, workAreaView } from '@/utils/workArea.js';
import { Template } from '@/models/Template.js';
import { useTileRefresh } from '@/composables/rendering/useTileRefresh.js';
import { useIndexedDB } from '@/composables/storage/useIndexedDB.js';
import { useStatusStore } from '@/stores/statusStore.js';

export const useTemplateStore = defineStore('template', () => {
  const templates = ref([]);
  const tileProgress = ref(new Map());
  const lastTile = ref(null);
  const isLoading = ref(false);
  const error = ref(null);
  const db = useIndexedDB();
  const { refreshTiles } = useTileRefresh();
  const status = useStatusStore();
  const soloId = ref(''),
    lastVisit = ref('');
  chromeStorageCompat.local
    .get('mmLastVisit')
    .then((data) => {
      if (!lastVisit.value) lastVisit.value = data?.mmLastVisit ?? '';
    })
    .catch(() => {});
  function remember(id) {
    lastVisit.value = id;
    chromeStorageCompat.local.set({ mmLastVisit: id }).catch(() => {});
  }
  const enabledTemplates = computed(() => {
    const single = soloId.value && templates.value.find((t) => t.id === soloId.value);
    return (single ? [single] : templates.value.filter((t) => t.enabled)).map(workAreaView);
  });
  function solo(id = '') {
    if (id && templates.value.find((t) => t.id === id)?.options?.unplaced) return;
    soloId.value = id;
    libraryChanged();
  }
  // A temporary look at the board does not edit saved activation or replace
  // the tracked set. Keep the last observations available while hidden.
  const overlayHidden = ref(false);
  const referenceId = ref('');
  const renderTemplates = computed(() => {
    if (overlayHidden.value) return [];
    if (!referenceId.value) return enabledTemplates.value;
    return [...enabledTemplates.value].sort(
      (a, b) => Number(a.id === referenceId.value) - Number(b.id === referenceId.value)
    );
  });
  function setReference(id) {
    referenceId.value = id;
    refreshTiles({ overlayOnly: true });
  }

  function toggleOverlay() {
    overlayHidden.value = !overlayHidden.value;
    refreshTiles({ overlayOnly: true });
  }
  let loading;

  function loadTemplates() {
    if (loading) return loading;
    isLoading.value = true;
    loading = db
      .loadTemplates()
      .then((records) => {
        templates.value = records.map(Template.fromJSON);
        error.value = null;
      })
      .catch((e) => {
        error.value = 'Failed to load templates: ' + e.message;
        status.handleDisplayError(error.value);
      })
      .finally(() => {
        isLoading.value = false;
      });
    return loading;
  }

  function libraryChanged() {
    if (soloId.value && !templates.value.some((t) => t.id === soloId.value)) soloId.value = '';
    if (referenceId.value && !templates.value.some((t) => t.id === referenceId.value))
      referenceId.value = '';
    if (!enabledTemplates.value.length) overlayHidden.value = false;
    lastTile.value = null;
    tileProgress.value.clear();
    refreshTiles({ overlayOnly: true });
  }

  // Publish to Vue and invalidate the map only after the entire write commits.
  async function addTemplates(entries) {
    await loadTemplates();
    if (error.value) throw new Error(error.value);
    if (!entries.length) return;
    const records = await db.addTemplates(
      entries.map(({ template, tiles, replaceId, movedAt }) => ({
        replaceId,
        metadata: template.toJSON(),
        chunks: tiles,
        movedAt,
      }))
    );
    for (const { template, textures } of entries) {
      if (textures?.size) {
        await Promise.all(
          [...textures].map(([key, value]) => db.storeTexture(template.id, key, value))
        );
      }
    }
    const replaced = new Set(entries.map((entry) => entry.replaceId).filter(Boolean));
    templates.value = templates.value
      .filter((template) => !replaced.has(template.id))
      .concat(records.map(Template.fromJSON))
      .sort((a, b) => a.sortID - b.sortID);
    libraryChanged();
  }

  async function place(id, coords) {
    const original = templates.value.find((t) => t.id === id);
    if (!original) throw new Error('This template no longer exists.');
    const source = Template.fromJSON(JSON.parse(JSON.stringify(original.toJSON())));
    const entry = await moveEntry(source, coords, (key) => db.loadTile(id, key));
    const wasReference = referenceId.value === id,
      wasSolo = soloId.value === id;
    await addTemplates([entry]);
    if (wasReference) setReference(entry.template.id);
    if (wasSolo) solo(entry.template.id);
    if (lastVisit.value === id) remember(entry.template.id);
    return entry.template.id;
  }

  async function applySync(entries, sync) {
    await db.addTemplates(entries, sync);
    if (!entries.length && !sync.remove.length) return;
    templates.value = (await db.loadTemplates()).map(Template.fromJSON);
    libraryChanged();
  }

  async function addTemplate(template, tiles, replaceId, textures) {
    await addTemplates([{ template, tiles, replaceId, textures }]);
  }

  async function deleteTemplates(ids) {
    await db.deleteTemplates(ids);
    templates.value = templates.value.filter((template) => !ids.includes(template.id));
    libraryChanged();
  }

  async function updateTemplateState(id, enabled) {
    const template = templates.value.find((t) => t.id === id);
    if (!template) return;
    await setTemplatesEnabled([id], enabled);
    status.handleDisplayStatus(
      `${enabled ? 'Enabled' : 'Disabled'} template "${template.displayName}"!`
    );
  }

  async function setTemplatesEnabled(ids, enabled) {
    if (enabled) {
      const deferred = new Set(templates.value.filter((t) => t.options?.unplaced).map((t) => t.id));
      ids = ids.filter((id) => !deferred.has(id));
      if (!ids.length) return;
    }
    const changes = { enabled, updatedAt: new Date().toISOString() };
    await db.updateTemplates(ids.map((id) => ({ id, changes })));
    for (const template of templates.value) {
      if (ids.includes(template.id)) Object.assign(template, changes);
    }
    libraryChanged();
  }

  async function organize(id, input, position) {
    const item = templates.value.find((t) => t.id === id);
    if (!item) throw new Error('This template no longer exists.');
    const options = libraryOptions(input);
    const changes = { options, updatedAt: new Date().toISOString() };
    const updates = [{ id, changes }];
    const order = templates.value.slice();
    const moving =
      Number.isSafeInteger(position) &&
      position >= 1 &&
      position <= order.length &&
      order[position - 1] !== item;
    if (moving) {
      order.splice(order.indexOf(item), 1);
      order.splice(position - 1, 0, item);
      order.forEach((t, i) => {
        if (t === item) changes.sortID = i;
        else if (t.sortID !== i) updates.push({ id: t.id, changes: { sortID: i } });
      });
    }
    await db.updateTemplates(updates);
    Object.assign(item, changes);
    if (moving) {
      order.forEach((t, i) => (t.sortID = i));
      templates.value = order;
    }
    if (moving || item.enabled || item.id === soloId.value) refreshTiles({ overlayOnly: true });
  }

  async function saveWorkArea(id, rect) {
    const template = templates.value.find((t) => t.id === id);
    if (!template) throw new Error('This template no longer exists.');
    const saved = template.workArea;
    let workArea = null;
    if (
      rect &&
      saved &&
      JSON.stringify({ ...areaFields(rect), enabled: true }) ===
        JSON.stringify({ ...areaFields(saved), enabled: true })
    ) {
      workArea = { ...JSON.parse(JSON.stringify(saved)), enabled: rect.enabled !== false };
    } else if (rect) {
      workArea = await measureArea(template, rect, (key) => db.loadTile(id, key));
    }
    const changes = { workArea, updatedAt: new Date().toISOString() };
    await db.updateTemplates([{ id, changes }]);
    Object.assign(template, changes);
    // Edits to one area must not discard observations of other templates.
    for (const [key, layers] of tileProgress.value) {
      layers.delete(id);
      if (!layers.size) tileProgress.value.delete(key);
    }
    if (template.enabled || template.id === soloId.value) refreshTiles({ overlayOnly: true });
  }

  async function renameTemplateById(id, displayName) {
    const template = templates.value.find((t) => t.id === id);
    if (!template) return;
    const changes = { displayName, updatedAt: new Date().toISOString() };
    await db.updateTemplates([{ id, changes }]);
    Object.assign(template, changes);
    status.handleDisplayStatus(`Renamed to "${displayName}"`);
  }

  // Keep fast, consecutive clicks responsive. IndexedDB commits writes in order,
  // so the most recent successful snapshot is the rollback point on failure.
  const colorWrites = new WeakMap();
  async function updateTemplateColors(targets, edit) {
    const updates = targets.map((view) => {
      const template = view.original ?? view;
      const { disabledColors, enhancedColors, updatedAt } = template;
      let writes = colorWrites.get(template);
      if (!writes) {
        writes = { saved: { disabledColors, enhancedColors, updatedAt } };
        colorWrites.set(template, writes);
      }
      const next = {
        disabledColors: new Set(disabledColors),
        enhancedColors: new Set(enhancedColors),
        updatedAt: new Date().toISOString(),
      };
      edit(next);
      writes.latest = next;
      Object.assign(template, next);
      return { template, next, writes };
    });
    refreshTiles({ overlayOnly: true });
    try {
      await db.updateTemplates(
        updates.map(({ template, next }) => ({
          id: template.id,
          changes: {
            disabledColors: [...next.disabledColors],
            enhancedColors: [...next.enhancedColors],
            updatedAt: next.updatedAt,
          },
        }))
      );
      for (const { writes, next } of updates) writes.saved = next;
    } catch (error) {
      for (const { template, writes, next } of updates) {
        if (writes.latest === next) Object.assign(template, writes.saved);
      }
      refreshTiles({ overlayOnly: true });
      throw error;
    } finally {
      for (const { template, writes, next } of updates) {
        if (writes.latest === next) colorWrites.delete(template);
      }
    }
  }

  function setTileProgress(tileCoords, stats) {
    // A cache hit has no new sample but still tells us which tile is displayed.
    if (stats) tileProgress.value.set(tileCoords, stats);
    lastTile.value = tileCoords;
  }

  return {
    templates,
    soloId,
    solo,
    lastVisit,
    remember,
    organize,
    enabledTemplates,
    referenceId,
    setReference,
    renderTemplates,
    overlayHidden,
    toggleOverlay,
    tileProgress,
    lastTile,
    isLoading,
    error,
    loadTemplates,
    addTemplate,
    addTemplates,
    applySync,
    deleteTemplates,
    renameTemplateById,
    saveWorkArea,
    place,
    updateTemplateState,
    setTemplatesEnabled,
    updateTemplateColors,
    setTileProgress,
  };
});
