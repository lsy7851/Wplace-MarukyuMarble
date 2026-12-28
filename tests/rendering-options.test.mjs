// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension } from './extension.mjs';

test('the automatic limit accepts whole numbers from 1 to 20 and survives both fixed modes', async (t) => {
  const page = await extension(t, { width: 360, height: 640 });
  const open = () => page.locator('#bm-button-settings-direct').click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  const mode = settings.getByLabel('Template Rendering');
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
  assert.equal(await limit.inputValue(), '12');
  for (const value of ['', '0', '-1', '2.5', '21']) {
    await limit.fill(value);
    assert.ok(await apply.isDisabled());
    assert.equal(await limit.getAttribute('aria-invalid'), 'true');
    assert.match(await settings.getByRole('alert').innerText(), /1 to 20/);
  }
  await limit.fill('1');
  await save();
  assert.equal(await limit.inputValue(), '1');
  await limit.fill('20');
  await save();
  assert.equal(await limit.inputValue(), '20');
  await limit.fill('');
  for (const value of ['independent', 'composite']) {
    await mode.selectOption(value);
    assert.ok(await limit.isDisabled());
    await save();
    assert.equal(await mode.inputValue(), value);
    assert.equal(await limit.inputValue(), '20');
  }
  await mode.selectOption('auto');
  assert.ok(await limit.isEnabled());
  await limit.fill('7');
  page.once('dialog', (dialog) => dialog.accept());
  await settings.getByText('Cancel', { exact: true }).click();
  await settings.waitFor({ state: 'hidden' });
  await open();
  assert.equal(await mode.inputValue(), 'composite');
  assert.equal(await limit.inputValue(), '20');
});

test('invalid synchronized rendering preferences revert to automatic defaults', async (t) => {
  const page = await extension(t);
  await page.evaluate(() =>
    chrome.storage.sync.set({ mmTemplateRenderMode: 'unknown', mmCanvasTileLimit: 20.5 })
  );
  await page.reload();
  await page.locator('#bm-button-settings-direct').click();
  assert.equal(await page.getByLabel('Template Rendering').inputValue(), 'auto');
  assert.equal(await page.getByLabel('Independent tile limit').inputValue(), '12');
});
