# Template archive v2

Marukyu Marble stores ordinary pixel art at its original resolution. A 1000×1000
tile can still render as 3000×3000 dots. The extra eight transparent cells per
pixel are generated when the renderer or a compatibility export needs them.

## Compatibility

| Input or output | Behavior |
| --- | --- |
| Unversioned JSON or `formatVersion: 1` | Accept Blue Marble, Skirk Marble and Marukyu libraries. The legacy `schemaVersion` field does not set the archive version. |
| Earlier v2 with PNGs | Read the existing work area, dimensions, flags and full image. |
| **Marukyu Marble v2** | Default. Write `whoami: "MarukyuMarble"` and `formatVersion: 2`. Keep full artwork, work areas and color filters. Omit `schemaVersion` and the embedded preview. |
| **Skirk Marble (full image)** | Write `whoami: "BlueMarble"` and `schemaVersion: "1.0.0"` with no `formatVersion`. Copy existing PNGs byte for byte, expand indexed artwork to 3× PNGs and omit the work area. |
| Future versions or invalid tiles | Reject the entire import before applying any changes. |

Choose **Templates → Manage → JSON format** before a single or bulk export.
Readers from before the compact format may not understand indexed tiles. Use the
compatibility option before switching back to an older reader.

No bulk migration runs against existing local data. Native export checks old PNGs
of at least 512 bytes and converts the exported copy only if all nine subpixels
match the normal dot layout, the palette is eligible and the result is smaller.
The conversion cost recurs on export while the local source remains a PNG.
Smaller PNGs pass through. New uploads have already been checked. Device sync
compares decoded pixels for eligible tiles so equivalent PNG and indexed copies
match. Nonstandard layouts retain their exact PNG identity. Shared snapshot
integrity still covers the actual transmitted records. A previous sync baseline
is translated only when its exact earlier fingerprint is available.

## Work areas and library fields

The v2 image remains complete even when only a few pixels are visible. These
optional fields belong to a template record.

| Field | Portable meaning |
| --- | --- |
| `workArea` | `x`, `y`, `width`, `height` and `enabled`. Pixel offsets start at the original image's top left. An older record without `regions` selects the single rectangle. |
| `workArea.regions` | Up to 128 named rectangles or polygons with `selected`, `exclude` and optional `assignee`. Each has its own image-relative box. A polygon also has an array of integer `[x,y]` points. The limit is 4,096 points across the image. |
| `options` | Optional `folder`, `tags`, `unplaced`, `opacity`, `shape` and `minZoom`. Default values can be omitted. An unplaced image must be positioned before activation. |

For multiple regions the outer box bounds all selected inclusions. Union those
inclusions, then remove selected exclusions. Test polygon membership at pixel
centres using the even-odd rule. These rules apply to both display and counting.
The importer rebuilds the palette from the saved artwork. A v2 reader that only
understands the outer box may show excluded pixels. Use matching extension
versions on both devices for multi-region sync.

The block brush merges adjacent spans into rectangles. It stores disconnected
parts and holes in a single polygon with six integer points per rectangle.
Retraced links along a shared edge cancel under the even-odd rule. Existing
multi-region readers can display these areas without a format change.

The separate `MarukyuMarbleAreas` v1 file contains a fingerprint of the decoded
image dimensions and logical pixels, plus selected regions and their aliases.
Moving or repacking the same image preserves this identity. Changing its pixels
invalidates the assignment. No board position, original image, review history
or keyboard profile is included. An area file does not reserve a location.

## Representation

`templates[order + " " + author].tiles` retains its map-coordinate keys. A PNG
value is ordinary Base64. An indexed value has the prefix `i8:` followed by Base64
of the same binary packet stored in IndexedDB as `application/x-marukyu-indexed`.
The archive version and the packet version are independent.

| Offset in bytes | Value |
| --- | --- |
| 0 | Packet version 1 |
| 1 | One transform (0, 1, 4 or 8), optionally combined with flag `0x02` for zlib-wrapped DEFLATE of the index payload |
| 2–3, 4–5 | Width and height, unsigned big-endian, each 1–1000 |
| 6 | Number of palette entries minus one |
| 7 onward | 1–256 RGBA entries, then the transformed index payload |

All indices are 8-bit. Transparency counts as a palette entry. Partial alpha,
the `#deface` checkerboard, noncentral marks and more than 256 distinct RGBA
values keep the PNG path. No color quantization is applied.

- **0** stores row-major indices. Dense, irregular data generally goes directly to DEFLATE.
- **1** stores a color byte and a run length minus one as unsigned LEB128, repeated for each run.
- **4** copies short spans on small images. With `N` palette entries, bytes below `N` are literal indices. For other bytes let `c = byte - N` and `g = min(3, floor(c / 32))`. Copy `c - 32g + 2` indices from a distance of `1`, `width - 1`, `width + 1` or `width` for groups 0–3. Overlap is allowed.
- **8** predicts horizontal run ends on larger images. Each row begins at column zero. A literal below `N` starts a run and any following bytes at or above `N + 96` extend it by `byte - N - 95` pixels each. Otherwise `c = byte - N` in 0–95 selects a column in the preceding row at offset `floor(c / 32)` from the current column. Copy its color and adjust its exclusive run end by the signed ZigZag value in the low five bits of `c`. Runs are maximal within a row.

Modes 4 and 8 require at most 128 palette entries. A deterministic sample skips
the search on noisy tiles. When a few flat runs are insufficient, the encoder uses
mode 4 up to 16,384 cells and mode 8 above that. It abandons a transform that would
exceed one quarter of the original index length. DEFLATE is retained only when it
saves bytes. Every path validates lengths, palette references and decoded bounds.
The preview samples at most 128×128 positions in whole-image coordinates.
The [codec](../src/utils/indexedTile.js) and [transforms](../src/utils/indexedPacking.js)
define the wire format.

## Offline benchmark

On 2026-12-30, Node v22.24.0 on an Apple M1 (arm64, macOS) ran the production
code from `56645af` and `f9de0f1` on the same deterministic RGBA
inputs. The baseline is the previous PNG-only v2 implementation. Each case used two
warmups followed by nine measured pairs with alternating order. Tables show medians.
The PNG and ImageData operations use `@napi-rs/canvas` 0.1.80. The suite never
opens a browser or connects to Wplace.

### File size and elapsed time

File sizes are UTF-8 bytes in the actual download layout. Tile bytes count the
image blobs alone, excluding metadata, previews, IndexedDB overhead and the optional
WebGL cache. Total time covers tile generation, JSON export and re-import. Each
median total is calculated from individual runs.

| Input | Tile bytes before → after | JSON before → after | JSON saved | Total ms before → after | Speedup |
| --- | ---: | ---: | ---: | ---: | ---: |
| 32×32 icon | 396 → 150 | 1,789 → 682 | 61.9% | 1.312 → 0.774 | 1.70× |
| 100×200 across 4 tiles | 3,124 → 1,232 | 6,834 → 2,222 | 67.5% | 10.679 → 1.870 | 5.71× |
| 16 × 64×64 stickers | 16,747 → 6,916 | 54,548 → 14,047 | 74.2% | 36.541 → 9.150 | 3.99× |
| 1000×1000 sparse | 90,802 → 15,926 | 124,018 → 21,735 | 82.5% | 324.472 → 18.647 | 17.40× |
| 1000×1000 poster | 195,632 → 43,101 | 274,663 → 57,968 | 78.9% | 369.665 → 23.222 | 15.92× |
| 1000×1000 dither | 952,606 → 450,604 | 1,320,656 → 601,305 | 54.5% | 462.249 → 45.710 | 10.11× |
| 1000×1000 random | 1,689,608 → 753,186 | 2,327,449 → 1,004,746 | 56.8% | 499.726 → 43.947 | 11.37× |
| 256×256 synthetic 530 colors | 11,335 → 11,335 | 16,927 → 15,605 | 7.8% | 34.146 → 22.962 | 1.49× |
| 100×200 guides and alpha | 8,805 → 8,805 | 13,295 → 12,225 | 8.0% | 11.911 → 10.004 | 1.19× |

The final two cases exercise PNG fallback. The 530-color image is synthetic input.
It does not imply that Wplace offers that many paint colors. In those cases only
the JSON envelope and the import path improved. For the poster, even minifying
the old JSON leaves 274,491 bytes.

### Breakdown in milliseconds

| Input | Encode | Decode to 1× | Export | Import | Export from an existing PNG |
| --- | ---: | ---: | ---: | ---: | ---: |
| 32×32 icon | 0.568 → 0.254 | 0.094 → 0.067 | 0.079 → 0.074 | 0.664 → 0.422 | 0.073 |
| 100×200 across 4 tiles | 5.868 → 0.511 | 0.434 → 0.119 | 0.107 → 0.110 | 4.676 → 1.248 | 1.773 |
| 16 × 64×64 stickers | 16.790 → 3.152 | 1.497 → 1.259 | 0.310 → 0.313 | 19.235 → 5.726 | 6.905 |
| 1000×1000 sparse | 230.437 → 13.121 | 8.515 → 4.236 | 0.378 → 0.127 | 93.569 → 5.489 | 44.248 |
| 1000×1000 poster | 206.196 → 15.978 | 9.228 → 5.009 | 0.843 → 0.207 | 162.779 → 7.052 | 47.596 |
| 1000×1000 dither | 251.528 → 33.102 | 12.881 → 9.416 | 3.410 → 1.712 | 209.046 → 10.844 | 70.736 |
| 1000×1000 random | 269.310 → 28.112 | 16.332 → 9.894 | 5.811 → 2.766 | 223.792 → 12.559 | 71.342 |
| 256×256 synthetic 530 colors | 18.078 → 16.382 | 0.665 → 0.609 | 0.120 → 0.120 | 15.865 → 6.484 | 5.412 |
| 100×200 guides and alpha | 6.365 → 6.358 | 0.288 → 0.280 | 0.104 → 0.103 | 5.384 → 3.521 | 0.967 |

- **Encode** starts with prepared RGBA tiles and includes color counts and the stored image blobs. Both runs exclude source-file decoding, splitting and initial thumbnail generation.
- **Decode** reads the stored blobs into the same 1× RGBA representation. This separate probe is excluded from total time.
- **Export** loads blobs through the same memory-backed interface, encodes Base64 and serializes JSON. The old export used indentation and contained the thumbnail. The new one omits both.
- **Import** parses and validates JSON, decodes tiles, counts colors and generates a fresh preview. Disk and IndexedDB latency, browser UI, workers, GPU and network time are excluded.
- **Existing PNG** measures native export from pre-change local tiles. For the poster it costs 47.596 ms instead of 0.207 ms when the compact packet is already stored. Some tiny exports differ by only a few microseconds.

### Compression and sync

The isolated comparison starts after building the same index table. All sizes
include the same seven-byte header and the RGBA palette. Each pair of values
gives bytes and median encoding time in ms. Gzip and DEFLATE here compress only
the raw indices. The production method selects the transform per tile.

| Input | Raw bytes | Gzip bytes / ms | DEFLATE bytes / ms | Adaptive bytes / ms |
| --- | ---: | ---: | ---: | ---: |
| 32×32 icon | 1,079 | 189 / 0.425 | 177 / 0.334 | 150 / 0.096 |
| 100×200 across 4 tiles | 20,392 | 1,390 / 0.984 | 1,342 / 0.751 | 1,232 / 0.113 |
| 16 × 64×64 stickers | 67,504 | 8,003 / 3.072 | 7,811 / 2.741 | 6,916 / 0.398 |
| 1000×1000 sparse | 1,000,263 | 20,414 / 3.086 | 20,402 / 2.935 | 15,926 / 2.498 |
| 1000×1000 poster | 1,000,263 | 63,978 / 12.430 | 63,966 / 12.217 | 43,101 / 5.350 |
| 1000×1000 dither | 1,000,219 | 450,616 / 23.032 | 450,604 / 22.884 | 450,604 / 22.495 |
| 1000×1000 random | 1,000,263 | 753,198 / 17.599 | 753,186 / 17.558 | 753,186 / 17.520 |

Browser sync allows 8 MiB of JSON and 60,000 Base64 characters after gzip.
A deterministic sync envelope for the poster went from 225,672 to 58,400
characters. The sparse case went from 77,504 to 22,008. The dither and
random cases still exceed the limit. Names, metadata and other templates share
the quota. Use shared-file sync for larger libraries. A separate
[sync test](../tests/unit/archive-sync.test.mjs) also sends and restores the
poster through the production provider with in-memory storage.

The benchmark compares full 3× pixels, exact PNG bytes for fallback tiles,
geometry and color counts. All nine cases passed. Peak resident memory for the
whole Node process was 428.4 MiB across both implementations. macOS reported
normal pressure at every boundary and zero new swap writes. This does not
measure per-format memory savings or browser performance.

## Reproduction

Use Node 22 with the frozen dependencies and the local Git history containing
`56645afd5263c085c500f627cdb37dd2028c3f78`. Run from the repository root.

```sh
pnpm test:unit
MM_BENCH_OUTPUT=/tmp/marukyu-archive.json pnpm bench:archive
```

The [benchmark](../tests/archive/benchmark.mjs) reads prior sources with `git show`,
leaves the checkout in place and records every timed sample in the optional output
file. `MM_BENCH_RUNS` overrides the count. `MM_BENCH_CASES=poster,corners` runs a subset.
For macOS it checks memory pressure and cumulative swap writes between runs and stops
on critical pressure or 256 MiB of new writes.
