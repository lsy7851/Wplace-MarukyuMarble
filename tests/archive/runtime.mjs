// SPDX-License-Identifier: MPL-2.0
import { loadSource } from '../aliased.mjs';
import { fixture, sliceRegion } from './fixtures.mjs';

// No Worker constructor exists in the Node benchmark. Use the same encoder
// as the worker and the extension's serial fallback for both revisions.
export function loadFormat(plugins = []) {
  return loadSource(
    `
    export * from '@/utils/templateArchive.js';
    export * from '@/utils/workArea.js';
    export { Template } from '@/models/Template.js';
    export { sampleTemplate } from '@/composables/rendering/usePixelProgress.js';
    export { makeThumbnail, useImageProcessing } from '@/composables/features/useImageProcessing.js';
    export { mergeTileStats } from '@/workers/templatePixels.js';
    export { encodeTemplateTile } from '@/workers/encodeTemplateTile.js';
  `,
    [
      ...plugins,
      {
        name: 'no-browser-workers',
        setup(build) {
          build.onResolve({ filter: /\?worker&inline$/ }, () => ({
            path: 'unused',
            namespace: 'worker',
          }));
          build.onLoad({ filter: /.*/, namespace: 'worker' }, () => ({
            contents: 'export default null',
          }));
        },
      },
    ]
  );
}

export function library(entries) {
  const blobs = new Map(entries.map(({ template, tiles }) => [template.id, tiles]));
  const db = {
    async getTemplateTileKeys(id) {
      return [...blobs.get(id).keys()].sort();
    },
    async loadTile(id, key) {
      return blobs.get(id).get(key);
    },
  };
  const bytes = entries.reduce(
    (total, { tiles }) => total + [...tiles.values()].reduce((sum, blob) => sum + blob.size, 0),
    0
  );
  return { db, entries, templates: entries.map(({ template }) => template), bytes };
}

export function prepare(api, scenario) {
  const { width, height, count = 1, origin = [0, 0] } = scenario;
  return Array.from({ length: count }, (_, i) => {
    const coords = [20 + i * 3, 42, ...origin];
    const image = fixture(scenario, i + 1);
    const source = new OffscreenCanvas(width, height);
    source.getContext('2d').putImageData(new ImageData(image.data, width, height), 0, 0);
    const thumbnail = api.makeThumbnail(source);
    source.width = 0;
    const metadata = {
      id: `local-${i}`,
      authorID: 'AB',
      sortID: i,
      displayName: `${scenario.name} #${i}`,
      coords,
      imageWidth: width,
      imageHeight: height,
      pixelCount: width * height,
      thumbnail,
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const regions = [...api.Template.regions(coords, width, height)].map((region) => ({
      key: region.key,
      image: sliceRegion(image, region),
    }));
    return { metadata, regions };
  });
}

export async function generate(api, inputs) {
  const entries = [];
  for (const { metadata, regions } of inputs) {
    // Match createTemplateTiles. The PNG-only revision ignores this local hint.
    const stats = {
      optimizedTiles: true,
      colorPalette: {},
      validPixelCount: 0,
      transparentPixelCount: 0,
    };
    const tiles = new Map();
    for (const { key, image } of regions) {
      const tile = await api.encodeTemplateTile({ image, step: 3, prepareTexture: false });
      api.mergeTileStats(stats, tile.stats);
      tiles.set(key, tile.blob);
    }
    entries.push({ template: new api.Template({ ...metadata, ...stats }), tiles });
  }
  return library(entries);
}

export function exportLibrary(api, { templates, db }, options) {
  return api.encodeArchive(templates, db, options);
}
