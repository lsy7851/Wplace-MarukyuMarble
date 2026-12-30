// SPDX-License-Identifier: MPL-2.0
export const dotShapes = ['dot', 'square', 'slash', 'plus', 'cross'];
function invalid() {
  throw new Error('Invalid template options.');
}
export function safeFolder(value) {
  if (value === '' || value == null) return '';
  if (typeof value !== 'string' || value.length > 240 || /[\\:\x00-\x1f]/.test(value)) invalid();
  const parts = value.split('/').map((s) => s.trim());
  if (parts.length > 12 || parts.some((s) => !s || s === '.' || s === '..')) invalid();
  return parts.join('/');
}

// Omit defaults entirely so untouched backups and sync identities are stable.
export function libraryOptions(input) {
  if (input == null) return;
  if (typeof input !== 'object' || Array.isArray(input)) invalid();
  const { tags = [], opacity = 100, shape = 'dot', minZoom = 0 } = input;
  const folder = safeFolder(input.folder);
  if (
    !Array.isArray(tags) ||
    tags.length > 32 ||
    tags.some((s) => typeof s !== 'string' || s.length > 48 || /[\x00-\x1f,]/.test(s)) ||
    !Number.isInteger(opacity) ||
    opacity < 0 ||
    opacity > 100 ||
    !dotShapes.includes(shape) ||
    !Number.isInteger(minZoom) ||
    minZoom < 0 ||
    minZoom > 19
  )
    invalid();
  const unique = [...new Set(tags.map((s) => s.trim()).filter(Boolean))];
  const result = {
    ...(input.unplaced === true && { unplaced: true }),
    ...(folder && { folder }),
    ...(unique.length && { tags: unique }),
    ...(opacity !== 100 && { opacity }),
    ...(shape !== 'dot' && { shape }),
    ...(minZoom && { minZoom }),
  };
  if (Object.keys(result).length) return result;
}

export function browseLibrary(templates, { query = '', folder = '', order = 'manual', summaries }) {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = templates.filter((t) => {
    const f = t.options?.folder ?? '';
    if (folder && f !== folder && !f.startsWith(folder + '/')) return false;
    const title = [t.displayName, f, ...(t.options?.tags ?? []).map((s) => '#' + s)]
      .join(' ')
      .toLowerCase();
    return words.every((w) => title.includes(w));
  });
  if (order === 'name') matches.sort((a, b) => a.displayName.localeCompare(b.displayName));
  if (order === 'recent')
    matches.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  if (['wrong', 'remaining', 'unknown'].includes(order)) {
    function rank(t) {
      const summary = summaries?.get(t.id);
      if (!summary) return -1;
      if (order === 'wrong') return summary.foundWrong;
      if (order === 'unknown') return summary.totalRequired - summary.totalObserved;
      return summary.remaining;
    }
    matches.sort((a, b) => rank(b) - rank(a));
  }
  return matches;
}
