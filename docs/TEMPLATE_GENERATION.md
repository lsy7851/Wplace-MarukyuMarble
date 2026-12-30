# Template generation

These measurements cover the PNG pipeline at the commits named below. For the
current indexed storage path, see the [template format benchmark](./TEMPLATE_FORMAT.md).

[Issue #12](https://github.com/lsy7851/Wplace-MarukyuMarble/issues/12) covers
turning an uploaded image into 3× PNG tiles and palette counts. On a 2,048 × 2,048
image spanning nine tiles, the new generator took **154.50 ms**, down from
**575.65 ms** on the main branch after PR #50. That is 73.2% less time, or
3.73× as fast. Peak renderer memory growth fell by 63.8%. The separate
[rendering measurements](./RENDERING.md) cover showing and updating saved tiles.

## First import on 2026-12-29

The comparison uses Marukyu `bd313c1` before this change and `ed686a5` after it.
The two builds alternated order across six pairs per size. Each observation
started on a fresh page in the same offline browser. The Skirk 1.0.0 column
shows three additional runs of `2a285e8` per size in that session. All times
below are medians. Small differences on the single tile are within the
observed run-to-run variation.

| Input | Tiles | Skirk (ms) | Before (ms) | After (ms) | Time saved vs. before |
| --- | ---: | ---: | ---: | ---: | ---: |
| 256 × 256 | 1 | 19.90 | 18.90 | 18.30 | 3.2% |
| 1,024 × 1,024 | 4 | 137.20 | 166.60 | 71.50 | 57.1% |
| 2,048 × 2,048 | 9 | 522.20 | 575.65 | 154.50 | 73.2% |

| Input | Peak renderer growth before / after (MiB) | Main-thread CPU before / after (ms) | Longest frame gap before / after (ms) |
| --- | ---: | ---: | ---: |
| 256 × 256 | 12.69 / 5.52 | 14.32 / 12.98 | 18.00 / 16.70 |
| 1,024 × 1,024 | 103.11 / 50.81 | 124.66 / 10.39 | 83.45 / 17.65 |
| 2,048 × 2,048 | 333.58 / 120.63 | 448.62 / 23.37 | 110.15 / 27.35 |

For the nine-tile image, all six new measurements fell between 152.5 and
156.9 ms. The previous range was 566.8–621.3 ms. Chrome recorded 24 main-thread
tasks of at least 50 ms across the six previous runs and zero across the six new
runs. The CPU column measures the page's main thread only. The workers also
consume CPU time.

### Repeated imports and WebGL

Four additional pairs per size followed two 256 × 256 imports on each page.
Elapsed time was 17.90 → 18.00 ms for 256 × 256, 166.70 → 67.25 ms for
1,024 × 1,024 and 575.25 → 151.25 ms for 2,048 × 2,048.

In a separate four-pair comparison with WebGL texture preparation enabled,
a first 2,048 × 2,048 import took 583.30 → 161.70 ms. Peak renderer growth
fell from 329.63 to 125.00 MiB. This includes preparing the optional indexed
textures. The timed region ends before the IndexedDB write and map draw.

## How imports work

1. [Image processing](../src/composables/features/useImageProcessing.js) decodes
   the file once, validates the far corner, creates the thumbnail and reads
   only the next required source rectangles. The decoded image stays available
   until the import finishes.
2. [The scheduler](../src/composables/features/templateGeneration.js) transfers
   each rectangle's RGBA buffer to a worker when enabled. It accepts results in
   tile order to preserve palette order, texture allocation and progress. There
   are at most two unfinished tiles per import. A failed worker is retired.
   The page rereads its rectangle and tries the same encoder locally. Every
   worker terminates on completion, failure or early exit.
3. [The pixel loop](../src/workers/templatePixels.js) counts numeric RGB keys
   and copies complete RGBA dots. Only distinct colors per tile need the
   archive's string keys. The alpha threshold and the `#deface` guide keep
   their existing behavior.
4. [The encoder](../src/workers/encodeTemplateTile.js) draws 64 source rows at
   a time on a read-optimized surface. At full width this needs 2.20 MiB of
   scratch pixels alongside a 34.33 MiB output surface. The full PNG still
   measures 3,000 × 3,000. Partial alpha and guides skip the optional texture
   cache. Its existing 32-entry limit applies in source order.

### Choosing the worker count

| Condition, first match wins | Workers |
| --- | ---: |
| Workers unavailable, or a single tile below 250,000 source pixels | 0 |
| A single tile, or fewer than 1,000,000 source pixels | 1 |
| Browser reports at most two logical CPUs or at most 4 GiB of memory | 1 |
| Other multi-tile images | 2 |

These are scheduling heuristics. Browser device hints can be missing or coarse.
The scheduler has no live reading of free system memory.

An exploratory build with numeric color counting and serial generation
(`1d7be5d`) took 116.1 ms for 1,024 × 1,024 and 408.55 ms for 2,048 × 2,048
(two runs each). This isolated an early improvement before worker integration.
The timings for intermediate builds came from separate trials and cannot be
added together.

The same final encoder ran with one and two workers in four alternating pairs.
A second worker saved 41.8% on the largest image at the cost of roughly
35 MiB of extra peak renderer memory. An initial two-worker prototype using
full-size scratch buffers and the default canvas reached 462.3 MiB of
renderer growth in one nine-tile run, which prompted the strip and canvas changes.

| Input | One worker (ms) | Two workers (ms) | One worker (MiB) | Two workers (MiB) |
| --- | ---: | ---: | ---: | ---: |
| 1,024 × 1,024 | 82.10 | 69.50 | 42.09 | 50.60 |
| 2,048 × 2,048 | 264.50 | 154.00 | 85.98 | 120.98 |

Even tiny images can span multiple tiles. In three exploratory pairs for a
100 × 200 image across four tiles, local encoding took 65.6 ms and one worker
took 13.9 ms. A single 256 × 256 PNG took 18.3 ms in both cases and used less
memory locally.

## Measurement and compatibility checks

- Chrome for Testing 151.0.7922.34 ran headless on an Apple M1 with 16 GiB
  at 1,366 × 768 and pixel ratio 1. The three patterned inputs were the same
  31-color PNGs used for issue #11, at tile (1000, 1000), pixel (137, 211).
  About 80% of the input pixels were opaque. The benchmark bundled each
  version's generator with Vite and timed `createTemplateTiles` from a
  prepared file through the resolved result, including worker startup.
- The macOS sampler recorded renderer physical footprint about every 2 ms.
  Growth is the peak minus the pre-call reading for each run. This excludes
  separate GPU and browser processes. Very brief peaks may be missed.
  Chrome's `ThreadTime`, animation frames and the Long Tasks API tracked
  page responsiveness. Other devices and browsers may give different results.
- Across 22 inputs, all 78 PNGs matched `bd313c1` byte for byte and after
  RGBA decoding. All 26 eligible indexed textures matched as well. Tile
  keys and order, thumbnail, palette order and counts, progress callbacks
  and alpha handling matched. Inputs included partially transparent pixels,
  guides, narrow edge tiles, sparse artwork and a screenshot with 13,223
  distinct source colors. The generator accepts arbitrary source RGB values.
- [Pixel tests](../tests/unit/template-pixels.test.mjs) and
  [scheduler tests](../tests/unit/template-generation.test.mjs) run in Node.
  The [extension test](../tests/browser/creation.mjs) verifies worker
  completion, PNG storage and texture eligibility on four tiles. The
  [build guide](./BUILDING.md) describes the offline test environment.
- The benchmark and 25 targeted extension checks shared one offline Chrome
  session. All HTTP responses came from local fixtures. Memory pressure
  stayed at warning level. There were no new system swap writes.

## Historical baseline for issue #11

[Issue #11](https://github.com/lsy7851/Wplace-MarukyuMarble/issues/11) measured the
cost of turning an input PNG into template tiles. This baseline compares Marukyu
Marble 0.91.2 at `c3c366d` with Skirk Marble 1.0.0 at `2a285e8`. The separate
[rendering measurements](./RENDERING.md) cover displaying saved templates and
updating them as the board changes.

On a first import, Marukyu finished the 256 × 256 input sooner. It took longer
for the two larger inputs. At 2,048 × 2,048, elapsed time grew by 21.8% while
the longest main-thread task fell from 352.5 to 93.0 ms. A faster progress
worker during painting would have no effect on this import measurement.

### Earlier first import

Each cell is the median of 20 runs. Memory is the increase in the renderer
process's peak physical footprint over its pre-import reading, in MiB.

| PNG dimensions | Tiles | Skirk (ms) | Marukyu (ms) | Skirk (MiB) | Marukyu (MiB) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 256 × 256 | 1 | 23.9 | 18.9 | 12.4 | 13.0 |
| 1,024 × 1,024 | 4 | 138.0 | 165.7 | 109.5 | 103.6 |
| 2,048 × 2,048 | 9 | 473.8 | 576.8 | 338.1 | 321.9 |

### After two 256 × 256 imports

The order of imports matters. The 1,024 × 1,024 result reversed after warming
up on two small files. The largest file still took 9.6% longer in Marukyu.

| PNG dimensions | Tiles | Skirk (ms) | Marukyu (ms) | Skirk (MiB) | Marukyu (MiB) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 256 × 256 | 1 | 27.8 | 18.1 | 9.0 | 5.7 |
| 1,024 × 1,024 | 4 | 193.9 | 167.0 | 110.6 | 98.2 |
| 2,048 × 2,048 | 9 | 531.5 | 582.7 | 337.8 | 324.5 |

### Original profiling findings

In a separate eight-pair profile of warmed 2,048 × 2,048 imports, the median
share of time spent processing pixels and waiting for PNG output was **92.4%**
in Marukyu. This is the median of the combined share in each run. The phase
medians below come from individually timed sections.

| Phase | Skirk (ms) | Marukyu (ms) |
| --- | ---: | ---: |
| Input decoding | 11.5 | 10.4 |
| Canvas reads, allocation and writes | 102.5 | 26.7 |
| Pixel loop and statistics | 229.1 | 263.3 |
| PNG output, including asynchronous waits | 142.3 | 270.6 |

1. [`drawChunk`](https://github.com/lsy7851/Wplace-MarukyuMarble/blob/c3c366d6618538c14f2101850acf8e96e0dabff6/src/composables/features/useImageProcessing.js#L42-L83)
   builds an RGB string and updates the palette for each paintable pixel.
   Those two lines accounted for 672 of 1,092 samples attributed to this
   function across five CPU profiles. Measure numeric color keys and per-tile
   counts before deciding how much work to parallelize.
2. [`createTemplateTiles`](https://github.com/lsy7851/Wplace-MarukyuMarble/blob/c3c366d6618538c14f2101850acf8e96e0dabff6/src/composables/features/useImageProcessing.js#L109-L124)
   awaits each PNG before preparing the next tile. Compare one and two bounded
   workers to test whether encoding can overlap the next pixel pass. One
   3,000 × 3,000 RGBA buffer alone occupies 34.3 MiB. Measure peak memory
   alongside elapsed time and preserve alpha, marker pixels and palette totals.

### Measurement conditions

- Chrome for Testing 151.0.7922.34 ran headless on an Apple M1 with 16 GiB of
  memory at 1,366 × 768 and device pixel ratio 1. Both implementations ran
  locally in the same browser, serially, with a fresh context per measurement.
- A 31-color patterned PNG with about 80% opaque pixels started at board tile
  (1000, 1000), pixel (137, 211). Both implementations split at 1,000-pixel
  boundaries and produced 3× output. A separate comparison across 13 inputs
  matched tile coordinates and decoded RGBA pixels for all 46 tiles.
- Each timing started at the call to `createTemplateTiles` with a prepared
  file and ended when the returned promise resolved. It included each
  implementation's own auxiliary outputs. File selection, storage and map
  drawing were outside the timed interval.
- Input sizes were shuffled and the order of implementations was balanced.
  Each of the six conditions used 20 pairs, for 240 timed imports. Percentages
  use unrounded medians. No outliers were removed.
- After a garbage collection request, the sampler read the renderer's physical
  footprint about every 2.5 ms. Brief peaks can be missed. Browser and GPU
  processes are excluded, so these numbers cannot predict total system pressure.
