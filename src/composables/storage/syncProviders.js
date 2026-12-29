// SPDX-License-Identifier: MPL-2.0
import { chromeStorageCompat } from '@/utils/storageCompat.js';
import { fingerprint } from '@/utils/templateSync.js';

const HEAD = 'mmTemplateSync';
const CHUNK = 7500;
const PARTS = 8;
const KEYS = Array.from({ length: PARTS }, (_, i) => HEAD + i);
const MAX_TEXT = 8 * 1024 * 1024;
const stale = () => new Error('The shared library changed. Review it again before syncing.');
const tooLarge = () => new Error('This library is too large for browser sync. Use a shared file.');

async function transform(blob, codec, max) {
  const reader = blob.stream().pipeThrough(codec).getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return new Blob(parts);
    if ((size += value.length) > max) {
      await reader.cancel();
      throw tooLarge();
    }
    parts.push(value);
  }
}

// Reserve space for settings and favorites. Write one complete generation
// in one API call. Sync can deliver individual keys out of order, so verify
// the payload before attempting decompression or reading any deletions.
export function browserSync(storage = chromeStorageCompat.sync) {
  async function read() {
    const values = await storage.get([HEAD, ...KEYS]);
    const head = values[HEAD];
    if (head === undefined && KEYS.every((key) => values[key] === undefined)) return '';
    const packed = KEYS.map((key) => values[key] ?? '').join('');
    if (head?.version !== 1 || !packed || (await fingerprint(packed)) !== head.hash) {
      throw new Error('Browser sync is incomplete. Wait for the other device and try again.');
    }
    const bytes = Uint8Array.from(atob(packed), (c) => c.charCodeAt(0));
    return (await transform(new Blob([bytes]), new DecompressionStream('gzip'), MAX_TEXT)).text();
  }

  async function write(expected, text) {
    const raw = new Blob([text]);
    if (raw.size > MAX_TEXT) throw tooLarge();
    const zipped = await transform(raw, new CompressionStream('gzip'), (CHUNK * PARTS * 3) / 4);
    const bytes = new Uint8Array(await zipped.arrayBuffer());
    let packed = '';
    for (let i = 0; i < bytes.length; i += 3000) {
      packed += btoa(String.fromCharCode(...bytes.subarray(i, i + 3000)));
    }
    const values = { [HEAD]: { version: 1, hash: await fingerprint(packed) } };
    KEYS.forEach((key, i) => {
      values[key] = packed.slice(i * CHUNK, (i + 1) * CHUNK);
    });
    if ((await read()) !== expected) throw stale();
    try {
      await storage.set(values);
    } catch {
      throw new Error('Could not save to browser sync. Check its quota or use a shared file.');
    }
    if ((await read()) !== text) throw stale();
  }
  return { read, write };
}

// Never retain a file handle in site storage. Pick just the sync file, never
// an entire folder. No file writes occur before a reviewed plan is applied.
export async function chooseSyncFile(create) {
  const options = {
    types: [{ description: 'Marukyu Marble', accept: { 'application/json': ['.json'] } }],
  };
  const handle = create
    ? await window.showSaveFilePicker({ ...options, suggestedName: 'MarukyuMarble-sync.json' })
    : (await window.showOpenFilePicker(options))[0];
  const read = async () => (await handle.getFile()).text();
  if (create && (await handle.getFile()).size) {
    throw new Error('Choose a new file. Existing files will not be overwritten.');
  }
  if (!create && !(await handle.getFile()).size) {
    throw new Error('Choose a Marukyu Marble sync file.');
  }
  async function requestWrite() {
    if ((await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') {
      throw new Error('Allow changes to this sync file to continue.');
    }
  }
  async function write(expected, text) {
    const stream = await handle.createWritable({ mode: 'exclusive' });
    try {
      if ((await read()) !== expected) throw stale();
      await stream.write(text);
      await stream.close();
    } catch (error) {
      await stream.abort().catch(() => {});
      throw error;
    }
  }
  return { name: handle.name, read, requestWrite, write };
}
