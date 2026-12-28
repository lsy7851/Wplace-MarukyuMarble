// SPDX-License-Identifier: MPL-2.0
import { readdir } from 'node:fs/promises';

// One node:test entry point keeps all browser cases in the same process.
// Serial execution is essential because the extension owns profile-wide data.
const directory = new URL('./browser/', import.meta.url);
for (const file of (await readdir(directory)).sort()) {
  if (file.endsWith('.mjs')) await import(new URL(file, directory));
}

// Run optional local compatibility checks in the same Chromium session.
if (process.env.MAPLIBRE_DIST) await import('./maplibre.mjs');
if (process.env.SKIRK_SOURCE) await import('./skirk.mjs');
