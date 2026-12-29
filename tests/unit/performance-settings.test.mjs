// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const { outputFiles } = await build({
  entryPoints: ['src/stores/settings/performanceSettings.js'],
  alias: { '@': resolve('src') },
  bundle: true,
  format: 'esm',
  write: false,
});
const { createPerformanceSettings } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
);

test('renderer choice is independent of legacy tile limits, partial writes and reset', () => {
  const settings = createPerformanceSettings();
  settings.loadFromStorage({ mmTemplateRenderMode: 'independent', mmCanvasTileLimit: 7 });
  assert.equal(settings.templateRenderer.value, 'canvas');
  const edit = settings.getStorageData({ templateRenderer: 'webgl' });
  assert.equal(edit.mmTemplateRenderer, 'webgl');
  assert.equal(edit.mmTemplateRenderMode, undefined);
  assert.equal(edit.mmCanvasTileLimit, undefined);
  settings.loadFromStorage(edit);
  assert.equal(settings.getCurrentSettings().templateRenderer, 'webgl');
  assert.equal(settings.templateRenderMode.value, 'independent');
  assert.equal(settings.canvasTileLimit.value, 7);
  settings.loadFromStorage({ mmTemplateRenderMode: 'composite' });
  assert.equal(settings.getStorageData().mmTemplateRenderer, 'webgl');
  settings.resetToDefaults();
  assert.equal(settings.getStorageData().mmTemplateRenderer, 'canvas');
});

test('unknown renderer values cannot enable WebGL or be saved', () => {
  const settings = createPerformanceSettings();
  for (const value of ['', 'auto', 'rgba', 'composite', null, true, 1, ['webgl']]) {
    settings.loadFromStorage({ mmTemplateRenderer: value });
    assert.equal(settings.templateRenderer.value, 'canvas');
    assert.throws(() => settings.getStorageData({ templateRenderer: value }), RangeError);
  }
});
