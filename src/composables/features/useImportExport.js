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

import { useTemplateStore } from '@/stores/templateStore.js';
import { useStatusStore } from '@/stores/statusStore.js';
import { useIndexedDB } from '@/composables/storage/useIndexedDB.js';
import { decodeArchive, encodeArchive } from '@/utils/templateArchive.js';
import { downloadBlob } from '@/utils/download.js';

export function useImportExport() {
  const templates = useTemplateStore();
  const db = useIndexedDB();
  const status = useStatusStore();

  async function importFromFile(file) {
    const text = await file.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('Choose a valid JSON file.');
    }
    await importArchive(data, file.name);
  }

  async function importArchive(data, source) {
    const entries = await decodeArchive(data);
    await templates.addTemplates(entries);
    status.handleDisplayStatus(`Imported ${entries.length} template(s) from ${source}.`);
  }

  async function exportToFile({
    selection = templates.templates,
    filename = 'MarukyuMarble-templates.json',
    legacy = false,
  } = {}) {
    const archive = await encodeArchive([...selection], db, { legacy });
    const blob = new Blob([JSON.stringify(archive)], { type: 'application/json' });
    downloadBlob(blob, filename);
    status.handleDisplayStatus(`Exported ${archive.templateCount} template(s) to ${filename}.`);
  }

  function exportTemplate(template, legacy = false) {
    const name = template.displayName.replace(/[\\/:*?"<>|]/g, '_');
    return exportToFile({
      selection: [template],
      filename: (name || 'template') + '.json',
      legacy,
    });
  }

  return { importFromFile, importArchive, exportToFile, exportTemplate };
}
