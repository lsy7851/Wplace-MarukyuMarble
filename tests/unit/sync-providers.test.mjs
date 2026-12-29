// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { loadSource } from '../aliased.mjs';

const { browserSync } = await loadSource(
  "export { browserSync } from '@/composables/storage/syncProviders.js';"
);

function fixture() {
  const state = { data: { mmLanguage: 'ko' }, writes: 0, full: false };
  const provider = browserSync({
    async get(keys) {
      return Object.fromEntries(keys.map((key) => [key, state.data[key]]));
    },
    async set(batch) {
      if (state.full) throw new Error('Quota');
      for (const [key, value] of Object.entries(batch)) {
        assert.ok(Buffer.byteLength(key + JSON.stringify(value)) <= 8192);
      }
      state.writes++;
      Object.assign(state.data, batch);
    },
  });
  return { state, provider };
}

test('sync reassembles split data and refuses incomplete or outdated copies', async () => {
  const { state, provider } = fixture();
  assert.equal(await provider.read(), '');
  const record = JSON.stringify({ name: '무지개', image: randomBytes(16000).toString('base64') });
  await provider.write('', record);
  assert.equal(state.writes, 1);
  assert.ok(state.data.mmTemplateSync1.length);
  assert.equal(await provider.read(), record);
  await assert.rejects(provider.write('', 'stale'), /changed/);
  const part = state.data.mmTemplateSync1;
  delete state.data.mmTemplateSync1;
  await assert.rejects(provider.read(), /incomplete/);
  await assert.rejects(provider.write(record, 'replacement'), /incomplete/);
  assert.equal(state.writes, 1);
  state.data.mmTemplateSync1 = part;
  await provider.write(record, '작은 도안');
  assert.equal(state.data.mmTemplateSync1, '');
  assert.equal(await provider.read(), '작은 도안');
  assert.equal(state.data.mmLanguage, 'ko');
});

test('exceeding compressed capacity or browser quota preserves the last complete snapshot', async () => {
  const { state, provider } = fixture();
  await provider.write('', 'original');
  await assert.rejects(
    provider.write('original', randomBytes(54000).toString('base64')),
    /too large/
  );
  state.full = true;
  await assert.rejects(provider.write('original', 'smaller'), /quota/);
  assert.equal(state.writes, 1);
  assert.equal(await provider.read(), 'original');
});
