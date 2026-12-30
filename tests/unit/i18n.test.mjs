// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { paintColors } from '../../src/utils/colorPalette.js';
import ko from '../../src/i18n/ko.js';
import { loadSource } from '../aliased.mjs';

const {
  supportedLanguage,
  translate,
  t,
  matchesColor,
  locationDetail,
  translateError,
  language,
  createUiSettings,
} = await loadSource(`
  export * from '@/i18n/index.js';
  export { createUiSettings } from '@/stores/settings/uiSettings.js';
`);

test('choose Korean from the browser or an explicit preference, keep language across partial writes', () => {
  for (const code of ['ko', 'ko-KR', 'KO-kr']) assert.equal(supportedLanguage(code), 'ko');
  for (const code of ['kok', 'ja', 'en-US', '', undefined])
    assert.equal(supportedLanguage(code), 'en');
  const settings = createUiSettings();
  settings.loadFromStorage({ mmLanguage: 'ko' });
  settings.loadFromStorage({ mmLanguage: 'unknown' });
  assert.equal(settings.getCurrentSettings().language, 'ko');
  assert.equal(settings.getStorageData({ mobileMode: true }).mmLanguage, undefined);
  assert.equal(settings.getStorageData({ language: 'en' }).mmLanguage, 'en');
  assert.equal(t('Work'), '작업');
  settings.loadFromStorage({ mmLanguage: 'en' });
  assert.equal(t('Work'), 'Work');
});

test('translations preserve every interpolation token and cover all paint colors', () => {
  const tokens = (text) => (text.match(/\{\w+\}/g) || []).sort();
  for (const [key, value] of Object.entries(ko)) {
    assert.ok(value.trim(), key);
    assert.deepEqual(tokens(value), tokens(key), key);
  }
  for (const { name } of paintColors) {
    assert.ok(ko[name], name);
    assert.ok(matchesColor(name, ko[name]));
    assert.ok(matchesColor(name, name.toLowerCase()));
  }
  assert.equal(translate('ko', 'toString'), 'toString');
  assert.equal(translate('en', 'Settings'), 'Settings');
  assert.equal(translate('ko', 'Unknown phrase'), 'Unknown phrase');
  assert.equal(
    translate('ko', 'Work area for {name}', { name: 'Black {x} $&' }),
    'Black {x} $& 작업 영역'
  );
});

test('translate coordinate descriptions and archive errors without translating user input', () => {
  language.value = 'ko';
  assert.equal(locationDetail('Tile 10, 11 · Pixel 500, 499'), '타일 10, 11 · 픽셀 500, 499');
  assert.equal(locationDetail('Settings'), 'Settings');
  const message = 'Template "Black" could not be read. No image tiles';
  assert.equal(translateError(message), '도안 “Black”을 읽지 못했습니다. 이미지 타일이 없습니다.');
  language.value = 'en';
  assert.equal(translateError(message), message);
});
