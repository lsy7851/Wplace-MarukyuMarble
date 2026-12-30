// SPDX-License-Identifier: MPL-2.0
import { ref } from 'vue';
import ko from '@/i18n/ko.js';

export function supportedLanguage(locale) {
  return /^ko(?:-|$)/i.test(locale ?? '') ? 'ko' : 'en';
}

export const defaultLanguage = supportedLanguage(globalThis.navigator?.language);
export const language = ref(defaultLanguage);

export function translate(locale, message, values) {
  if (typeof message !== 'string') return message;
  const text = locale === 'ko' && Object.hasOwn(ko, message) ? ko[message] : message;
  if (!values) return text;
  return text.replace(/\{(\w+)\}/g, (token, name) =>
    Object.hasOwn(values, name) ? String(values[name]) : token
  );
}

export function t(message, values) {
  return translate(language.value, message, values);
}

export function regionSummary({ groups, total }) {
  if (total === 1) return t('1 region · 1 pixel');
  const p = total.toLocaleString();
  if (groups === 1) return t('1 region · {p} pixels', { p });
  return t('{n} regions · {p} pixels', { n: groups.toLocaleString(), p });
}

// Palette keys, template names and saved records keep the original data.
export function matchesColor(name, query) {
  return name.toLowerCase().includes(query) || translate('ko', name).includes(query);
}

export function locationDetail(text) {
  const match = text?.match(/^Tile (\d+), (\d+) · Pixel (\d+), (\d+)$/);
  return match
    ? t('Tile {x}, {y} · Pixel {px}, {py}', {
        x: match[1],
        y: match[2],
        px: match[3],
        py: match[4],
      })
    : text;
}
export function markerColor(name) {
  return name?.startsWith('Custom RGB(') ? t('Custom') + name.slice(6) : t(name);
}

// Keep browser/worker diagnostics intact. Translate our messages at display
// time, including the context attached to errors from the archive reader.
const contexts = [
  'Failed to create template:',
  'Failed to load templates:',
  'Failed to clear storage:',
  'Screenshot failed.',
  'Could not navigate to this pixel.',
  'Failed to navigate.',
  'Could not sync favorites.',
];

export function translateError(message) {
  if (!message || language.value !== 'ko') return message;
  const prefix = contexts.find((text) => message.startsWith(text + ' '));
  if (prefix) return t(prefix) + ' ' + translateError(message.slice(prefix.length + 1));

  const template = message.match(/^Template "(.+)" could not be read\. (.+)$/s);
  if (template)
    return t('Template "{name}" could not be read. {cause}', {
      name: template[1],
      cause: translateError(template[2]),
    });
  const missing = message.match(/^No local image tiles for "(.+)"$/s);
  if (missing) return t('No local image tiles for "{name}"', { name: missing[1] });
  const part = message.match(/^Missing Skirk backup part (\d+) of (\d+)\.$/);
  if (part)
    return t('Missing Skirk backup part {part} of {total}.', { part: part[1], total: part[2] });
  const tile = message.match(/^(Missing image tile|Incorrect image tile size at) (.+)$/);
  if (tile) return t(tile[1] + ' {key}', { key: tile[2] });
  const size = message.match(/^Unexpected image size for tile ([\d,]+)\.$/);
  if (size) return t('Unexpected image size for tile {key}.', { key: size[1] });
  const http = message.match(/^Tile ([\d,]+) returned HTTP (\d+)\.$/);
  if (http) return t('Tile {key} returned HTTP {status}.', { key: http[1], status: http[2] });
  return t(message);
}
