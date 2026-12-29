# Template generation baseline

[Issue #11](https://github.com/lsy7851/Wplace-MarukyuMarble/issues/11) tracks the
cost of turning an input PNG into template tiles. This baseline compares Marukyu
Marble 0.91.2 at `c3c366d` with Skirk Marble 1.0.0 at `2a285e8`. The separate
[rendering measurements](./RENDERING.md) cover displaying saved templates and
updating them as the board changes.

On a first import, Marukyu finished the 256 × 256 input sooner. It took longer
for the two larger inputs. At 2,048 × 2,048, elapsed time grew by 21.8% while
the longest main-thread task fell from 352.5 to 93.0 ms. A faster progress
worker during painting would have no effect on this import measurement.

## First import

Each cell is the median of 20 runs. Memory is the increase in the renderer
process's peak physical footprint over its pre-import reading, in MiB.

| PNG dimensions | Tiles | Skirk (ms) | Marukyu (ms) | Skirk (MiB) | Marukyu (MiB) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 256 × 256 | 1 | 23.9 | 18.9 | 12.4 | 13.0 |
| 1,024 × 1,024 | 4 | 138.0 | 165.7 | 109.5 | 103.6 |
| 2,048 × 2,048 | 9 | 473.8 | 576.8 | 338.1 | 321.9 |

## After two 256 × 256 imports

The order of imports matters. The 1,024 × 1,024 result reversed after warming
up on two small files. The largest file still took 9.6% longer in Marukyu.

| PNG dimensions | Tiles | Skirk (ms) | Marukyu (ms) | Skirk (MiB) | Marukyu (MiB) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 256 × 256 | 1 | 27.8 | 18.1 | 9.0 | 5.7 |
| 1,024 × 1,024 | 4 | 193.9 | 167.0 | 110.6 | 98.2 |
| 2,048 × 2,048 | 9 | 531.5 | 582.7 | 337.8 | 324.5 |

## Where to focus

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

## Measurement conditions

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
