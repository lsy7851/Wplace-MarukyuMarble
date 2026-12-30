// SPDX-License-Identifier: MPL-2.0
import { safeFolder } from '@/utils/libraryOptions.js';

const table = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let b = 0; b < 8; b++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1;
  return i;
});
export function crc32(bytes) {
  let n = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) n = table[(n ^ bytes[i]) & 255] ^ (n >>> 8);
  return (n ^ 0xffffffff) >>> 0;
}
export const bundleLimit = 128 * 1024 * 1024;
const invalid = () => new Error('Invalid or unsupported ZIP file.');
const large = () => new Error('This batch is too large. Split it into smaller batches.');
export function safePath(path) {
  if (
    typeof path !== 'string' ||
    path.startsWith('/') ||
    path.includes('\\') ||
    /[\x00-\x1f:]/.test(path)
  )
    throw invalid();
  const parts = path.split('/'),
    name = parts.pop();
  if (!name || name.length > 240 || name === '.' || name === '..' || parts.some((s) => !s.trim()))
    throw invalid();
  const folder = safeFolder(parts.join('/'));
  return { folder, name, path: folder ? folder + '/' + name : name };
}
export function normalName(name) {
  const result = name
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/^\.+|[. ]+$/g, '')
    .trim();
  return Array.from(result || 'Template')
    .slice(0, 155)
    .join('');
}

// List entries without expanding any pixels. Only local, single-volume
// ZIP32 archives using Store or Deflate are supported. Never extract to disk.
export async function readBundle(file) {
  if (file.size > bundleLimit) throw large();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const u16 = (i) => view.getUint16(i, true),
    u32 = (i) => view.getUint32(i, true);
  let end = bytes.length - 22;
  for (; end >= Math.max(0, bytes.length - 65557); end--)
    if (u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === bytes.length) break;
  if (
    end < Math.max(0, bytes.length - 65557) ||
    u16(end + 4) ||
    u16(end + 6) ||
    u16(end + 8) !== u16(end + 10)
  )
    throw invalid();
  const count = u16(end + 10),
    start = u32(end + 16);
  if (count > 512) throw large();
  if (start + u32(end + 12) !== end) throw invalid();
  const paths = new Set(),
    entries = [];
  let pos = start,
    total = 0;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50) throw invalid();
    const method = u16(pos + 10),
      crc = u32(pos + 16),
      length = u32(pos + 20),
      size = u32(pos + 24),
      offset = u32(pos + 42);
    const n = u16(pos + 28);
    if (
      u16(pos + 8) & 1 ||
      ![0, 8].includes(method) ||
      u16(pos + 34) ||
      pos + 46 + n > end ||
      offset + 30 > start ||
      u32(offset) !== 0x04034b50 ||
      u16(offset + 8) !== method ||
      u16(offset + 6) & 1 ||
      u16(offset + 26) !== n
    )
      throw invalid();
    const nameBytes = bytes.subarray(pos + 46, pos + 46 + n);
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(nameBytes);
    const begin = offset + 30 + n + u16(offset + 28);
    if (begin + length > start || nameBytes.some((byte, k) => bytes[offset + 30 + k] !== byte))
      throw invalid();
    pos += 46 + n + u16(pos + 30) + u16(pos + 32);
    if ((total += size) > bundleLimit) throw large();
    if (raw.endsWith('/')) {
      safePath(raw + 'folder');
      continue;
    }
    const entry = safePath(raw);
    if (paths.has(entry.path)) throw invalid();
    paths.add(entry.path);
    if (
      entry.path.startsWith('__MACOSX/') ||
      entry.name.startsWith('.') ||
      !/[.](?:png|jpe?g|webp|gif|wplace)$/i.test(entry.name)
    )
      continue;
    const load = async () => {
      const input = file.slice(begin, begin + length);
      let data;
      if (method === 0) {
        if (size !== length) throw invalid();
        data = new Uint8Array(await input.arrayBuffer());
      } else {
        const reader = input
          .stream()
          .pipeThrough(new DecompressionStream('deflate-raw'))
          .getReader();
        data = new Uint8Array(size);
        let p = 0;
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (p + value.length > size) throw invalid();
            data.set(value, p);
            p += value.length;
          }
          if (p !== size) throw invalid();
        } finally {
          await reader.cancel().catch(() => {});
        }
      }
      if (crc32(data) !== crc) throw invalid();
      const ext = entry.name.split('.').pop().toLowerCase().replace('jpg', 'jpeg');
      return new File([data], entry.name, {
        type: ext === 'wplace' ? 'application/json' : 'image/' + ext,
      });
    };
    entries.push({ ...entry, load, size });
  }
  if (pos !== end) throw invalid();
  return entries;
}

export function omitPreviews(entries) {
  const official = new Set(
    entries.filter((e) => /\.wplace$/i.test(e.path)).map((e) => e.path.slice(0, -7).toLowerCase())
  );
  return entries.filter(
    (e) => !(/\.png$/i.test(e.path) && official.has(e.path.slice(0, -4).toLowerCase()))
  );
}

export async function collectFiles(files) {
  const entries = [];
  let bytes = 0;
  for (const file of files) {
    if (/\.zip$/i.test(file.name)) {
      for (const entry of await readBundle(file)) {
        entries.push(entry);
        bytes += entry.size;
      }
    } else {
      entries.push({ ...safePath(file.name), load: async () => file, size: file.size });
      bytes += file.size;
    }
    if (bytes > bundleLimit || entries.length > 256) throw large();
  }
  if (!entries.length) throw new Error('No supported images found.');
  return entries;
}

// PNG payloads already use Deflate. Store them verbatim with UTF-8 names.
export async function writeBundle(entries) {
  if (!entries.length || entries.length > 256) throw large();
  const contents = [],
    index = [],
    paths = new Set();
  let offset = 0,
    central = 0;
  for (const entry of entries) {
    let path = safePath(entry.path).path;
    const original = path;
    for (let i = 2; paths.has(path.toLowerCase()); i++)
      path = original.replace(/(\.[^/.]+)?$/, (_, ext) => ' (' + i + ')' + (ext ?? ''));
    paths.add(path.toLowerCase());
    const name = new TextEncoder().encode(path);
    const blob = await entry.load();
    if (offset + blob.size > bundleLimit) throw large();
    const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    const local = new Uint8Array(30 + name.length),
      a = new DataView(local.buffer);
    a.setUint32(0, 0x04034b50, true);
    a.setUint16(4, 20, true);
    a.setUint16(6, 0x800, true);
    a.setUint16(12, 33, true);
    a.setUint32(14, crc, true);
    a.setUint32(18, blob.size, true);
    a.setUint32(22, blob.size, true);
    a.setUint16(26, name.length, true);
    local.set(name, 30);
    const record = new Uint8Array(46 + name.length),
      b = new DataView(record.buffer);
    b.setUint32(0, 0x02014b50, true);
    b.setUint16(4, 20, true);
    record.set(local.subarray(4, 30), 6);
    b.setUint32(42, offset, true);
    record.set(name, 46);
    contents.push(local, blob);
    index.push(record);
    offset += local.length + blob.size;
    central += record.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, index.length, true);
  end.setUint16(10, index.length, true);
  end.setUint32(12, central, true);
  end.setUint32(16, offset, true);
  if (offset + central + 22 > bundleLimit) throw large();
  return new Blob([...contents, ...index, end], { type: 'application/zip' });
}
