// SPDX-License-Identifier: MPL-2.0
// Follow the same visible entry points as the user. Tests must not depend on
// whether an inactive panel stays mounted to retain a draft.
export async function tab(page, name) {
  await page.getByRole('tab', { name: new RegExp('^' + name + '\\b') }).click();
  const panel = page.getByRole('tabpanel', { name: new RegExp('^' + name + '\\b') });
  await panel.waitFor();
  return panel;
}

export async function openManager(page) {
  const templates = await tab(page, 'Templates');
  await templates.locator('#bm-button-manage').click();
  const manager = page.getByRole('dialog', { name: 'Manage Templates' });
  await manager.waitFor();
  return manager;
}

export async function openImport(page) {
  const templates = await tab(page, 'Templates');
  await templates.locator('#bm-button-import').click();
}

export async function openCoordinates(page) {
  const places = await tab(page, 'Places');
  const toggle = places.locator('#bm-go-coordinates');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
}

async function expand(page, selector) {
  const work = await tab(page, 'Work');
  const toggle = work.locator(selector);
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
}

export const openTools = (page) => expand(page, '#bm-button-more');
export const openUsedColors = (page) => expand(page, '#bm-toggle-color-list');
