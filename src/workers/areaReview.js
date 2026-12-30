// SPDX-License-Identifier: MPL-2.0
import { areaMask } from '@/utils/areaGeometry.js';
import { logicalPixels } from '@/utils/workArea.js';
import { sampleBoard } from '@/composables/rendering/usePixelProgress.js';
import { keys } from '@/workers/reviewPixels.js';
const palette = new Map(
  keys
    .slice(1)
    .map((key, i) => [key.split(',').reduce((acc, n) => acc * 256 + Number(n), 0), i + 1])
);

// Reports are per named region, including inactive ones. Decode each source
// and observed board only once per report, and release them between tiles.
export async function reportAreas({ rect, rows, blob, board }) {
  const { x, y, width, height, pixelX, pixelY } = rect;
  const source = await logicalPixels(blob, width, height);
  const raw = board ? (await sampleBoard(board)).data : null;
  const excluded = rows.filter((r) => r.selected && r.exclude);
  const reports = [];
  for (const r of rows) {
    if (r.exclude) continue;
    const mask = areaMask({ x, y, regions: [r, ...excluded] }, width, height);
    const colors = new Uint32Array(keys.length);
    let required = 0,
      correct = 0,
      wrong = 0,
      unknown = 0;
    const { data, indices } = source;
    for (let j = 0; j < height; j++) {
      for (let i = j * width; i < (j + 1) * width; i++) {
        if (!mask[i]) continue;
        const k = (indices ? indices[i] : i) * 4;
        if (data[k + 3] < 64) continue;
        const rgb = data[k] * 65536 + data[k + 1] * 256 + data[k + 2];
        if (rgb === 0xdeface) continue;
        required++;
        const b = ((pixelY + j) * 1000 + pixelX + (i % width)) * 4;
        if (!raw) unknown++;
        else if (raw[b + 3] >= 64) {
          if (raw[b] === data[k] && raw[b + 1] === data[k + 1] && raw[b + 2] === data[k + 2]) {
            correct++;
            continue;
          }
          wrong++;
        }
        colors[palette.get(rgb) ?? 0]++;
      }
    }
    reports.push({ id: r.id, colors, required, correct, wrong, unknown });
  }
  return reports;
}
