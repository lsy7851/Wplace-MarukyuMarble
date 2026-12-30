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

function percentage(painted, required) {
  if (!required) return 0;
  if (painted === required) return 100;
  return Math.min(99.99, Math.round((painted * 10000) / required) / 100);
}

export function countPixels(templates, tiles, includeWrong, deductions) {
  // Palette totals include work in tiles that have not been visited yet.
  const stats = Object.create(null);
  for (const template of templates) {
    for (const [key, value] of Object.entries(template.colorPalette)) {
      // #deface is a checkerboard marker, not a paint target.
      if (key === '222,250,206' || key === 'transparent') continue;
      const count = Number(value?.count ?? value);
      if (!Number.isFinite(count) || count <= 0) continue;
      const color = (stats[key] ??= { totalRequired: 0, painted: 0, wrong: 0, missing: 0 });
      color.totalRequired += count;
    }
  }

  if (deductions)
    for (const [key, n] of Object.entries(deductions)) {
      if (stats[key] && (stats[key].totalRequired -= n) <= 0) delete stats[key];
    }
  // Count only observations belonging to the tracked template(s).
  for (const tile of tiles) {
    for (const [key, observed] of Object.entries(tile.colorBreakdown)) {
      const color = stats[key];
      if (!color) continue;
      color.painted += observed.painted;
      color.wrong += observed.wrong;
      color.missing += observed.missing;
    }
  }
  for (const color of Object.values(stats)) {
    color.observed = Math.min(color.totalRequired, color.painted + color.wrong + color.missing);
    if (includeWrong) color.painted += color.wrong;
    color.painted = Math.min(color.totalRequired, color.painted);
    color.needsCrosshair = color.totalRequired - color.painted;
    color.percentage = percentage(color.painted, color.totalRequired);
  }
  return stats;
}

export function summarizeProgress(stats, excludedColors) {
  let totalRequired = 0;
  let totalPainted = 0;
  let totalWrong = 0;
  let totalObserved = 0;
  let excludedCount = 0;
  let foundWrong = 0;
  let foundMissing = 0;
  const excluded = new Set(excludedColors);
  for (const [key, color] of Object.entries(stats)) {
    // The location lists include excluded colors, but the progress meter does not.
    foundWrong += color.wrong;
    foundMissing += color.missing;
    if (excluded.has(key)) {
      excludedCount++;
      continue;
    }
    totalObserved += color.observed;
    totalRequired += color.totalRequired;
    totalPainted += color.painted;
    totalWrong += color.wrong;
  }
  return {
    totalRequired,
    totalPainted,
    totalWrong,
    totalObserved,
    excludedCount,
    foundWrong,
    foundMissing,
    remaining: totalRequired - totalPainted,
    percentage: percentage(totalPainted, totalRequired),
  };
}

// The library lists all enabled layers even when the map focuses a single one.
// Bucket tile observations once rather than scanning the map once per layer.
export function libraryProgress(enabled, tileProgress, preferences) {
  const layers = new Map(enabled.map((t) => [t.id, []]));
  for (const tile of tileProgress.values()) {
    for (const [id, data] of tile) layers.get(id)?.push(data);
  }
  const results = new Map();
  for (const template of enabled) {
    const stats = countPixels([template], layers.get(template.id), preferences.includeWrongPixels);
    results.set(template.id, summarizeProgress(stats, preferences.excludedColors));
  }
  return results;
}
