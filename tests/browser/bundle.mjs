// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { extension } from '../extension.mjs';

test('the offline session uses the packaged extension scripts', async (t) => {
  const page = await extension(t);
  const url = await page
    .locator('script[src^="chrome-extension://"][src$="/vue-app.js"]')
    .getAttribute('src');
  for (const file of ['vue-app.js', 'api-interceptor.js']) {
    const expected = createHash('sha256')
      .update(await readFile('.output/chrome-mv3/' + file))
      .digest('hex');
    const loaded = await page.evaluate(async (url) => {
      const response = await fetch(url);
      const bytes = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
      return [...new Uint8Array(bytes)].map((v) => v.toString(16).padStart(2, '0')).join('');
    }, new URL(file, url).href);
    assert.equal(loaded, expected, file);
  }
});
