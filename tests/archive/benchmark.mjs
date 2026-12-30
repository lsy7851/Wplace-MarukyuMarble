// SPDX-License-Identifier: MPL-2.0
// Opt-in. Never starts a browser, reads a real library or uses the network.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { relative } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { clearAllCache } from '@napi-rs/canvas';
import { loadSource } from '../aliased.mjs';
import { installCanvas, pixels } from './canvas.mjs';
import { scenarios } from './fixtures.mjs';
import { exportLibrary, generate, loadFormat, prepare } from './runtime.mjs';

const baseline = '56645afd5263c085c500f627cdb37dd2028c3f78';
const runs = Number(process.env.MM_BENCH_RUNS ?? 9);
const warmups = 2;
const output = process.env.MM_BENCH_OUTPUT;
const cmd = (name, args) => execFileSync(name, args, { encoding: 'utf8', timeout: 5000 });

// Use the actual pre-change sources without checking out another branch.
// The benchmark needs local Git history. Ordinary unit tests do not.
const original = {
  name: 'pinned-archive-baseline',
  setup(build) {
    build.onLoad({ filter: /\/src\/.*\.js$/ }, ({ path }) => {
      const file = relative(process.cwd(), path);
      if (file.startsWith('src/')) return { contents: cmd('git', ['show', baseline + ':' + file]) };
    });
  },
};

function resources() {
  if (process.platform !== 'darwin') return {};
  const vm = cmd('/usr/bin/vm_stat', []);
  const pages = Number(/^Swapouts:\s+(\d+)/m.exec(vm)?.[1]);
  const pageSize = Number(/page size of (\d+)/.exec(vm)?.[1]);
  const pressure = Number(cmd('/usr/sbin/sysctl', ['-n', 'kern.memorystatus_vm_pressure_level']));
  const swap = pages * pageSize;
  assert.ok(
    Number.isSafeInteger(swap) && [1, 2].includes(pressure),
    'Memory pressure critical or unavailable'
  );
  return { pressure, swap };
}

const digest = (value) => createHash('sha256').update(value).digest('hex');
const median = (values) => {
  const sorted = values.toSorted((a, b) => a - b);
  return (sorted[Math.floor((values.length - 1) / 2)] + sorted[Math.floor(values.length / 2)]) / 2;
};

async function timed(fn) {
  const start = performance.now();
  const value = await fn();
  return { value, ms: performance.now() - start };
}

function clean() {
  clearAllCache();
  globalThis.gc();
}

// Recreate the common sync envelope with deterministic UUIDs and timestamps.
// The transport's gzip and Base64 limits apply to this, not to the download.
function syncBytes(file) {
  const templates = {};
  for (const [i, [key, record]] of Object.entries(file.templates).entries()) {
    const { thumbnail, ...fields } = record;
    const syncId = digest(String(i))
      .slice(0, 32)
      .replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
    templates[key] = { ...fields, syncId };
  }
  const at = '2026-01-02T00:00:00.000Z';
  const text = JSON.stringify({
    ...file,
    templates,
    createdAt: at,
    lastModified: at,
    sync: {
      version: 1,
      libraryId: '00000000-1111-2222-3333-444444444444',
      hash: digest(JSON.stringify(templates)),
    },
  });
  const gzip = gzipSync(text).length;
  return { syncJson: Buffer.byteLength(text), syncGzip: gzip, syncChars: Math.ceil(gzip / 3) * 4 };
}

async function verify(api, entries, reference) {
  assert.equal(entries.length, reference.entries.length);
  for (const [i, { tiles, template }] of entries.entries()) {
    const expected = reference.entries[i];
    assert.equal(tiles.size, expected.tiles.size);
    assert.equal(template.pixelCount, expected.template.pixelCount);
    assert.equal(template.validPixelCount, expected.template.validPixelCount);
    assert.deepEqual(template.coords, expected.template.coords);
    for (const [key, blob] of tiles) {
      const before = expected.tiles.get(key);
      if (blob.type === 'image/png') {
        assert.equal(
          digest(new Uint8Array(await before.arrayBuffer())),
          digest(new Uint8Array(await blob.arrayBuffer()))
        );
      } else {
        const decoded = async (b) => {
          const image = await api.decodeChunk(b);
          const hash = digest(pixels(image).data);
          image.close();
          return hash;
        };
        const old = await decoded(before);
        clean();
        assert.equal(await decoded(blob), old, key);
      }
    }
  }
}

// Compare the same 8-bit indices and unchanged 7-byte header + RGBA palette.
// Only the production adaptive packet is written into a real archive.
async function compareCodecs(inputs, codec, guard) {
  const tiles = inputs.flatMap(({ regions }) => regions.map(({ image }) => codec.indexTile(image)));
  if (tiles.some((tile) => !tile)) return;
  async function encode(method) {
    let size = 0;
    for (const tile of tiles) {
      if (method === 'adaptive') {
        size += (await codec.encodeIndexed(tile)).size;
      } else {
        const { width, height, data, indices } = tile;
        let body = indices;
        if (method !== 'raw') {
          const { writable, readable } = new CompressionStream(method);
          const writer = writable.getWriter();
          const [, compressed] = await Promise.all([
            writer.write(body).then(() => writer.close()),
            new Response(readable).arrayBuffer(),
          ]);
          body = compressed;
        }
        const header = Uint8Array.of(
          1,
          0,
          width >> 8,
          width,
          height >> 8,
          height,
          data.length / 4 - 1
        );
        size += new Blob([header, data, body], { type: codec.INDEXED_TILE }).size;
      }
    }
    return size;
  }
  const methods = ['raw', 'gzip', 'deflate', 'adaptive'];
  const result = Object.fromEntries(methods.map((method) => [method, { samples: [] }]));
  for (let i = -warmups; i < runs; i++) {
    guard();
    for (const method of methods) {
      const { value, ms } = await timed(() => encode(method));
      result[method].bytes = value;
      if (i >= 0) result[method].samples.push(ms);
    }
    methods.push(methods.shift());
  }
  for (const resultRow of Object.values(result)) resultRow.median = median(resultRow.samples);
  return result;
}

async function measure(api, inputs, legacy) {
  const generated = await timed(() => generate(api, inputs));
  const exported = await timed(async () => {
    const file = await exportLibrary(api, generated.value);
    const text = legacy ? JSON.stringify(file, null, 2) : JSON.stringify(file);
    return { file, text };
  });
  const { text } = exported.value;
  const imported = await timed(() => api.decodeArchive(JSON.parse(text)));
  // Additional standalone decode benchmark. This is NOT a second import
  // and is excluded from the generation + export + import total.
  const decoded = await timed(async () => {
    for (const { tiles } of imported.value) {
      for (const blob of tiles.values()) await api.sampleTemplate({ blob });
    }
  });
  return {
    generation: generated.ms,
    export: exported.ms,
    import: imported.ms,
    total: generated.ms + exported.ms + imported.ms,
    decode: decoded.ms,
  };
}

function summarize(times) {
  return Object.fromEntries(
    Object.keys(times[0]).map((key) => [key, median(times.map((r) => r[key]))])
  );
}

test('compare actual production archive round trips on identical prepared RGBA tiles', async (t) => {
  assert.equal(
    typeof globalThis.gc,
    'function',
    'Run node --expose-gc --test tests/archive/benchmark.mjs'
  );
  assert.ok(Number.isSafeInteger(runs) && runs > 0);
  installCanvas();
  const previous = await loadFormat([original]);
  const current = await loadFormat();
  const codec = await loadSource("export * from '@/utils/indexedTile.js';");
  const initial = resources();
  const report = {
    baseline,
    revision: cmd('git', ['rev-parse', 'HEAD']).trim(),
    runs,
    warmups,
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpu: cpus()[0]?.model,
    maxPressure: initial.pressure,
    rows: [],
  };
  function guard() {
    clean();
    if (process.platform !== 'darwin') return;
    const { pressure, swap } = resources();
    report.maxPressure = Math.max(report.maxPressure, pressure);
    report.swapBytes = swap - initial.swap;
    assert.ok(
      report.swapBytes >= 0 && report.swapBytes < 256 * 1024 ** 2,
      'Swap write budget reached'
    );
  }
  const selection = process.env.MM_BENCH_CASES?.split(',');
  t.diagnostic(
    'case format tile_bytes json_bytes sync_chars encode_ms export_ms import_ms total_ms decode_ms'
  );
  for (const scenario of scenarios) {
    if (selection && !selection.includes(scenario.name)) continue;
    await t.test(scenario.name, async () => {
      guard();
      const inputs = prepare(current, scenario);
      const reference = await generate(previous, inputs);
      const currentLib = await generate(current, inputs);
      const row = { ...scenario, tiles: inputs.reduce((n, input) => n + input.regions.length, 0) };
      // The reference PNG decoder defines counts for premultiplied alpha.
      const palettes = (entries) => entries.map(({ template }) => template.colorPalette);
      let expectedColors;
      for (const [key, api, library] of [
        ['before', previous, reference],
        ['after', current, currentLib],
      ]) {
        const file = await exportLibrary(api, library);
        const text = key === 'before' ? JSON.stringify(file, null, 2) : JSON.stringify(file);
        row[key] = {
          storage: library.bytes,
          json: Buffer.byteLength(text),
          minified: Buffer.byteLength(JSON.stringify(file)),
          ...syncBytes(file),
          samples: [],
        };
        clean();
        const entries = await api.decodeArchive(JSON.parse(text));
        if (key === 'before') expectedColors = palettes(entries);
        else assert.deepEqual(palettes(entries), expectedColors);
        await verify(current, entries, reference);
        clean();
      }
      const converted = await exportLibrary(current, reference);
      const migrated = JSON.stringify(converted);
      row.existingPng = { json: Buffer.byteLength(migrated), samples: [] };
      const migratedEntries = await current.decodeArchive(JSON.parse(migrated));
      assert.deepEqual(palettes(migratedEntries), expectedColors);
      await verify(current, migratedEntries, reference);
      for (let i = -warmups; i < runs; i++) {
        guard();
        for (const key of i % 2 ? ['before', 'after'] : ['after', 'before']) {
          clean();
          const sample = await measure(
            key === 'before' ? previous : current,
            inputs,
            key === 'before'
          );
          if (i >= 0) row[key].samples.push(sample);
        }
        clean();
        const { ms } = await timed(async () =>
          JSON.stringify(await exportLibrary(current, reference))
        );
        if (i >= 0) row.existingPng.samples.push(ms);
      }
      for (const key of ['before', 'after']) row[key].median = summarize(row[key].samples);
      row.existingPng.export = median(row.existingPng.samples);
      row.codecs = await compareCodecs(inputs, codec, guard);
      if (row.codecs) assert.equal(row.codecs.adaptive.bytes, row.after.storage);
      report.rows.push(row);
      guard();
      report.peakRssKiB = process.resourceUsage().maxRSS;
      if (output) writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
      for (const key of ['before', 'after']) {
        const { storage, json, syncChars, median } = row[key];
        const times = Object.values(median).map((n) => n.toFixed(3));
        t.diagnostic([scenario.name, key, storage, json, syncChars, ...times].join(' '));
      }
      t.diagnostic(
        `Existing PNG export ${row.existingPng.json} bytes ${row.existingPng.export.toFixed(3)} ms`
      );
    });
  }
  assert.ok(report.rows.length);
  t.diagnostic(
    `Node peak RSS ${report.peakRssKiB} KiB. Swap delta ${report.swapBytes ?? 'n/a'} bytes.`
  );
});
