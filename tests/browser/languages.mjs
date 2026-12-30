// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { extension, png, upload, mockTiles, tile } from '../extension.mjs';

async function chooseLanguage(page, code) {
  const korean = code === 'ko';
  await page.locator('#bm-button-settings-direct').click();
  const settings = page.getByRole('dialog', { name: korean ? 'Settings' : '설정', exact: true });
  const options = settings.locator('#bm-language');
  assert.deepEqual(await options.locator('option').allTextContents(), ['English', '한국어']);
  await options.selectOption(code);
  await settings.getByRole('button', { name: korean ? 'Save and close' : '저장 후 닫기' }).click();
  await settings.waitFor({ state: 'hidden' });
}

async function checkTemplateButtons(page, labels) {
  const buttons = page.locator('#mm-template-sources > button');
  assert.deepEqual(await buttons.allInnerTexts(), labels);
  for (const width of [320, 390, 1384]) {
    await page.setViewportSize({ width, height: 740 });
    // The overlay measures the new viewport on the next animation frame.
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    );
    const fits = await buttons.evaluateAll((items) => {
      const first = items[0].getBoundingClientRect();
      return items.every((item) => {
        const rect = item.getBoundingClientRect();
        return (
          rect.y === first.y &&
          rect.height === first.height &&
          item.clientWidth > 0 &&
          item.scrollWidth === item.clientWidth
        );
      });
    });
    assert.ok(fits, `source buttons should fit on one row at ${width}px`);
  }
  await page.setViewportSize({ width: 320, height: 568 });
}

test('switch languages without relabeling a template, persist across reload and search both palettes', async (t) => {
  const page = await extension(t);
  await mockTiles(page, await png(page, 1000, 1000, null));
  await upload(
    page,
    await png(page, 2, 1, 'black', [[1, 0, 'white']]),
    [40, 40, 2, 2],
    'Black.png'
  );
  await chooseLanguage(page, 'ko');
  await page.getByRole('tab', { name: '작업' }).click();
  await page.locator('#bm-mini-tracker').getByText('Black', { exact: true }).waitFor();
  await page.getByRole('button', { name: '색상 관리', exact: true }).click();
  const colors = page.getByRole('dialog', { name: '도안 색상 필터' });
  await colors.getByText('진행률과 크로스헤어').waitFor();
  for (const query of ['black', '검정']) {
    await colors.getByLabel('색상 검색').fill(query);
    await colors.getByText('검정', { exact: true }).waitFor();
    assert.equal(await colors.getByText('흰색', { exact: true }).count(), 0);
  }
  await page.keyboard.press('Escape');
  await colors.waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.reload();
  for (const name of ['작업', '교정', '장소', '도안']) {
    await page.getByRole('tab', { name }).click();
    if (name === '교정') {
      await page.getByRole('tabpanel', { name }).getByText('교정 설정').waitFor();
    }
    assert.ok(
      await page.locator('#bm-overlay').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      name
    );
  }
  await checkTemplateButtons(page, ['이미지 업로드', 'JSON 가져오기', '맵에서 도안 추출']);
  await page.getByRole('button', { name: 'Black 작업 영역' }).click();
  const area = page.getByRole('dialog', { name: '작업 영역' });
  await area.getByRole('spinbutton', { name: '너비' }).fill('3');
  assert.match(await area.getByRole('alert').innerText(), /도안 안에서/);
  await area.getByRole('spinbutton', { name: '너비' }).fill('1');
  await area.getByText('영역 적용').click();
  await area.waitFor({ state: 'hidden' });
  await tile(page, 40, 40);
  const summary = page.getByText(/영역 · 0% · 1개 남음/);
  await summary.waitFor();
  assert.ok(await summary.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await page.locator('#bm-button-sync').click();
  const sync = page.getByRole('dialog', { name: '도안 동기화' });
  await sync.getByRole('button', { name: '브라우저 동기화' }).click();
  await sync.getByText('보내기', { exact: true }).waitFor();
  await sync.getByText('Black', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await sync.waitFor({ state: 'hidden' });
  await chooseLanguage(page, 'en');
  await page.getByRole('tab', { name: 'Templates' }).click();
  await page.getByRole('button', { name: 'Work area for Black' }).waitFor();
  await checkTemplateButtons(page, ['Upload image', 'Import JSON', 'Capture map']);
});
