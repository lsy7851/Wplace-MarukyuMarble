// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension } from '../extension.mjs';

test('the renderer and the 1 to 20 tile limit survive both fixed modes and cancellation', async (t) => {
  const page = await extension(t, { width: 360, height: 640 });
  const open = () => page.locator('#bm-button-settings-direct').click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  const mode = settings.getByLabel('Template Rendering');
  const renderer = settings.getByLabel('Independent renderer');
  const limit = settings.getByLabel('Independent tile limit');
  const apply = settings.getByText('Apply Settings');
  const save = async () => {
    await apply.click();
    await settings.waitFor({ state: 'hidden' });
    await page.reload();
    await open();
  };
  await open();
  assert.equal(await mode.inputValue(), 'auto');
  assert.equal(await renderer.inputValue(), 'canvas');
  assert.deepEqual(await renderer.locator('option').allTextContents(), [
    'Canvas 2D (A)',
    'WebGL 2 (C)',
  ]);
  await renderer.selectOption('webgl');
  assert.equal(await limit.inputValue(), '12');
  for (const value of ['', '2.5', '21']) {
    await limit.fill(value);
    assert.ok(await apply.isDisabled());
    assert.equal(await limit.getAttribute('aria-invalid'), 'true');
    assert.match(await settings.getByRole('alert').innerText(), /1 to 20/);
  }
  await limit.fill('1');
  await save();
  assert.equal(await limit.inputValue(), '1');
  assert.equal(await renderer.inputValue(), 'webgl');
  await limit.fill('20');
  await save();
  assert.equal(await limit.inputValue(), '20');
  await limit.fill('');
  for (const value of ['independent', 'composite']) {
    await mode.selectOption(value);
    assert.ok(await limit.isDisabled());
    assert.equal(await renderer.isDisabled(), value === 'composite');
    await save();
    assert.equal(await mode.inputValue(), value);
    assert.equal(await renderer.inputValue(), 'webgl');
    assert.equal(await limit.inputValue(), '20');
  }
  await mode.selectOption('auto');
  assert.ok(await limit.isEnabled());
  assert.ok(await renderer.isEnabled());
  await renderer.selectOption('canvas');
  await limit.fill('7');
  page.once('dialog', (dialog) => dialog.accept());
  await settings.getByText('Cancel', { exact: true }).click();
  await settings.waitFor({ state: 'hidden' });
  await open();
  assert.equal(await mode.inputValue(), 'composite');
  assert.equal(await renderer.inputValue(), 'webgl');
  assert.ok(await renderer.isDisabled());
  assert.equal(await limit.inputValue(), '20');
});

test('invalid synchronized rendering preferences revert to automatic defaults', async (t) => {
  const page = await extension(t);
  await page.evaluate(() =>
    chrome.storage.sync.set({
      mmTemplateRenderMode: 'unknown',
      mmTemplateRenderer: 'rgba',
      mmCanvasTileLimit: 20.5,
    })
  );
  await page.reload();
  await page.locator('#bm-button-settings-direct').click();
  assert.equal(await page.getByLabel('Template Rendering').inputValue(), 'auto');
  assert.equal(await page.getByLabel('Independent renderer').inputValue(), 'canvas');
  assert.equal(await page.getByLabel('Independent tile limit').inputValue(), '12');
});
