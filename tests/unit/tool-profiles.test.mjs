// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadSource } from '../aliased.mjs';
globalThis.window = { addEventListener() {}, postMessage() {} };
const {
  readProfile,
  defaultProfile,
  useToolStore,
  createPinia,
  setActivePinia,
  colorPalette,
  chromeStorageCompat,
} = await loadSource(`
 export * from '@/stores/toolStore.js';
 export {createPinia,setActivePinia} from 'pinia';
 export {colorPalette} from '@/utils/colorPalette.js';
 export {chromeStorageCompat} from '@/utils/storageCompat.js';
`);
test('normal and correction modes have independent, optional shortcuts; duplicates are never executed twice', async () => {
  const p = readProfile({
    follow: 1,
    keys: { highlight: '', nextGroup: 'AltShift+KeyN', overlay: 'AltShift+KeyN', quick: 'Delete' },
  });
  assert.equal(p.follow, false);
  assert.equal(p.keys.highlight, '');
  assert.equal(p.keys.nextGroup, '');
  assert.equal(p.keys.quick, '');
  assert.equal(defaultProfile().keys.highlight, 'KeyX');
});
test('visibility never changes counts, unknown swatches stay visible, and explicit disabled state is respected', async () => {
  setActivePinia(createPinia());
  chromeStorageCompat.local.get = async () => ({});
  chromeStorageCompat.local.set = async () => {};
  const tools = useToolStore();
  await tools.ready;
  const color = colorPalette.find((c) => !c.free),
    colorKey = color.rgb.join(',');
  const entry = { colorKey, stats: { totalRequired: 8, needsCrosshair: 8 } };
  await tools.set('hideLocked', true);
  assert.equal(tools.inView(entry), true);
  tools.updatePalette([{ color, button: { matches: (s) => s.includes('disabled') } }]);
  assert.equal(tools.inView(entry), false);
  tools.reviewing = true;
  assert.equal(tools.inView(entry), true);
  await tools.set('hideDone', true);
  assert.equal(tools.inView({ ...entry, stats: { totalRequired: 8, needsCrosshair: 0 } }), false);
  assert.equal(entry.stats.totalRequired, 8);
  await tools.set('follow', true);
  tools.selected = 1;
  assert.equal(tools.inView(entry), false);
  tools.selected = colorPalette.indexOf(color);
  assert.equal(tools.inView(entry), true);
});
