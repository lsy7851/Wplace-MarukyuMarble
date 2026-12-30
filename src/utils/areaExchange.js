// SPDX-License-Identifier: MPL-2.0
import { normalizeRegions } from '@/utils/areaGeometry.js';
import { readImageRect } from '@/utils/templateImage.js';
import { fingerprint } from '@/utils/templateSync.js';
import { Template } from '@/models/Template.js';

// Hash a canonical grid of logical pixels, so that a moved or re-encoded
// copy matches. No name, board coordinates or image is sent with an assignment.
export async function areaIdentity(template, load) {
  const chunks = [template.imageWidth, template.imageHeight];
  for (const rect of Template.regions([0, 0, 0, 0], ...chunks.slice(0, 2))) {
    chunks.push(await fingerprint((await readImageRect(template, load, rect)).data));
  }
  return fingerprint(JSON.stringify(chunks));
}
export async function exportAreas(template, rows, load) {
  const { regions } = normalizeRegions(template, rows);
  return {
    format: 'MarukyuMarbleAreas',
    version: 1,
    artwork: await areaIdentity(template, load),
    regions: regions.filter((r) => r.selected),
  };
}
export async function importAreas(template, file, load) {
  if (file?.format !== 'MarukyuMarbleAreas' || file.version !== 1)
    throw new Error('Unsupported area file.');
  const { regions } = normalizeRegions(template, file.regions);
  if (file.artwork !== (await areaIdentity(template, load)))
    throw new Error('This file belongs to a different image or revision.');
  return regions;
}
