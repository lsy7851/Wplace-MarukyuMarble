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

// Skirk Marble optionally mirrors its library on the Wplace origin. Never mutate that copy.
const key = 'bmTemplates';
const countKey = key + '_chunkCount';

export function hasSkirkBackup() {
  try {
    return Boolean(localStorage.getItem(key)) || Number(localStorage.getItem(countKey)) > 0;
  } catch {
    return false;
  }
}

export function readSkirkBackup() {
  const count = Number(localStorage.getItem(countKey) ?? 0);
  if (!Number.isSafeInteger(count) || count < 0 || count > localStorage.length) {
    throw new Error('The Skirk backup is incomplete. Export it as JSON from Skirk Marble.');
  }
  const parts = [];
  for (let i = 0; i < count; i++) {
    const part = localStorage.getItem(key + '_part_' + i);
    if (!part) throw new Error('Missing Skirk backup part ' + (i + 1) + ' of ' + count + '.');
    parts.push(part);
  }
  const text = count ? parts.join('') : localStorage.getItem(key);
  try {
    const data = JSON.parse(text);
    if (!data?.templates || typeof data.templates !== 'object' || Array.isArray(data.templates))
      throw new Error();
    return data;
  } catch {
    throw new Error('Could not read the Skirk backup. Try a JSON export instead.');
  }
}
