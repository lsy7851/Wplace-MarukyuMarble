# Stage 3 rendering decision

Each independent tile uses **one MapLibre canvas**. This keeps the template,
crosshairs and error indicators together above `pixel-art-layer`. The board PNG
passes through to Wplace unchanged on this path. The extension places its layers
below the next host layer, so the host's hover and hotspot indicators stay visible.

When the board changes, the progress worker classifies the original server pixels
and returns transparent patches with the counts. The renderer keeps the same canvas
and updates the texture once per changed tile. It skips full-resolution patches
for offscreen tiles and replays a recent board on re-entry. Template edits and
display options can use the last observed board without requesting it again.
Explicit refresh and resume still request fresh tiles.

## Template rendering settings

**Settings → Template Rendering** controls how the extension displays templates. All modes
use the same 1,000 × 1,000 board pixels and 3,000 × 3,000 template resolution. Overlapping
templates at the same board coordinate count as one tile.

| Mode | Behavior |
| --- | --- |
| Automatic (default) | Keep up to 12 independent canvases. Choose any whole number from 1 to 20. Extra visible tiles use local raster composition. |
| Independent canvases only | Keep a canvas for every visible tile regardless of the saved limit. This requires MapLibre canvas support and can use substantial memory. |
| Composite only | Draw each matching template onto a local copy of its board tile. No independent layers are installed. |

Automatic mode keeps independent tiles that remain in view. When space opens up, it first
uses board tiles that already contain just the original pixels. If slots remain, it requests
the originals of visible composited tiles. Each new canvas waits for its own board to load
so two copies of the template do not appear together. MapLibre may reuse a composited tile
when panning back into the area.

For example, when a thirteenth tile appears at the default limit, the first twelve canvases
stay attached. Only the new coordinate needs composition. If one of the twelve leaves and
the thirteenth stays, the renderer restores that tile to an independent canvas. Each switch
invalidates cached output and pending results at that coordinate. Removing a template baked
into the map may require a source refresh to clear MapLibre's offscreen textures.

One full-size RGBA surface takes about 34 MiB before texture uploads and temporary buffers.
Lowering the limit reduces the number of resident canvases. Compositing also needs memory
while decoding, drawing and encoding tiles, so the limit does not bound total browser memory.
The progress worker's 32 MiB sample cache stays the same at every limit.

If the map rejects canvas layers, Automatic uses local composition. Independent canvases only
keeps the board unmodified and reports an installation error. Select Composite only to keep
using templates on that map.

### Panning across a limit

The following local check compared the previous eight-tile cap (`51ab15e`) with Automatic
at its default of twelve (`0bb6757`). Each row shows the median from six moves in two fresh Chromium
profiles, after one warm-up round trip per profile. A move finished once all expected
sources had loaded and the WebGL markers matched on two consecutive frames.

| Visible tiles | Previous time | Automatic time | Previous board requests | Automatic board requests |
| --- | ---: | ---: | ---: | ---: |
| 8 → 9 | 2,323 ms | 112 ms | 15 | 0 |
| 9 → 8 | 732 ms | 35 ms | 9 | 0 |

The 1,200 × 720 viewport contained up to twelve board tiles. In a separate 1,920 × 1,080
viewport, the first 12 → 13 move took 363 ms with one request for the extra tile. Repeated
12 → 13 and 13 → 12 moves each took about 31 ms with no requests. All twelve independent
canvases remained attached. These are local timings on an Apple M1 with Chromium 151,
MapLibre GL JS 5.21.1, 500 × 500 template pixels per coordinate, Smart Cache and all effects
enabled. A new area or an evicted texture can require more requests on the live map.

## Alternatives

| Build | Measured commit | Attached canvases with all effects on four tiles |
| --- | --- | ---: |
| Stage 2 | `9ca448c` | 0 |
| A, one canvas per tile | `c4c2da2` | 4 |
| B, static and dynamic layers | `421291f` | 8 |
| C, separate feature layers | `4233bfb` | 16 |

Stage 2 already used independent canvases for ordinary templates. With advanced
effects it drew the board and template into a replacement PNG. B keeps a static
template surface and draws crosshairs, any overlapping templates above them and
diagnostics on a second surface. C separates template dots, selected-color crosses,
wrong-color crosses and the error map. A temporary per-template mask in C hides
colors without erasing lower layers. Extra layers can be needed for overlaps.

## Results

Median time in milliseconds from a board refresh to the expected WebGL markers,
correct progress, loaded sources and a ready toggle. Rows use four tiles unless
specified. All effects include both crosshairs, borders, the error map and one
hidden color.

| Scenario | Stage 2 | A | B | C |
| --- | ---: | ---: | ---: | ---: |
| All effects, four tiles | 1,238.4 | 299.6 | 306.2 | 364.9 |
| All effects, one tile | 840.5 | 238.8 | 239.3 | 287.2 |
| Error map | 1,006.9 | 230.6 | 163.8 | 164.1 |
| Both crosshairs | 831.9 | 265.1 | 265.8 | 330.4 |
| Hide one color | 633.4 | 117.1 | 116.3 | 122.8 |
| Template only | 122.8 | 123.2 | 123.1 | 122.2 |

With four tiles and all effects, time on the renderer main thread fell from
870.8 ms to 61.7 ms on A. The median longest animation-frame gap during
a refresh was 203.1 ms in stage 2 and 20.1 ms on A. Panning and zooming without
tile updates gave similar render intervals across builds.

Median increase in peak browser process footprint in MiB over the same loaded
map with the template disabled. The peak includes activation, refreshes, movement
and repeated toggles in a fresh browser session.

| Scenario | Stage 2 | A | B | C |
| --- | ---: | ---: | ---: | ---: |
| All effects, four tiles | 1,511.3 | 920.8 | 1,517.5 | 2,096.1 |
| All effects, one tile | 813.4 | 594.0 | 875.3 | 1,320.0 |
| Error map | 1,593.5 | 918.9 | 1,422.4 | 1,490.9 |
| Both crosshairs | 1,608.1 | 908.2 | 1,432.9 | 1,931.9 |
| Hide one color | 1,570.2 | 893.5 | 875.0 | 993.4 |
| Template only | 822.6 | 842.3 | 820.5 | 822.2 |

A and B took similar time with all effects. A held the smaller footprint. With the
four-tile overlay active after garbage collection, median increases were
488.2 MiB on A, 929.1 MiB on B and 1,548.4 MiB on C.
B's advantage with only the error map enabled comes from reusing the static layer
and transferring a native-resolution error mask. At that setting A also rebuilds
the template dots. A prioritizes lower memory use for the combined workload.
Template-only timings were similar in all four builds.

## What changes when zooming out

At the reference zoom and at pixel ratio 2, A, B and C matched each other
exactly across 6.48 million sampled pixels. The largest channel difference
from stage 2 was one on a 0–255 scale. With the template disabled all four
builds matched exactly.

At zoom 13.5 and pixel ratio 1, the 3000-pixel tile texture is minified.
Stage 2 filtered the combined PNG. MapLibre now filters the overlay over
the original 1000-pixel board. In a dense four-tile test with all effects,
57,244 of 216,000 sampled pixels differed from stage 2 by more than two in
at least one channel. This can change edge colors. Applying nearest-neighbor
minification in an isolated test reduced the maximum difference to one.
The extension leaves the host's WebGL filters alone.

## Method and limits

- Apple M1, macOS, Chromium 151.0.7922.34, MapLibre GL JS 5.21.1,
  a 1200 × 720 map at pixel ratio 1 and zoom 13.55075. Production extension builds.
- A seeded 1000 × 1000 template with 30 colors, Smart Cache on and local PNGs.
  The same four quadrants cover one tile or the seam of four. Alternating boards
  have 249,992 and 500,016 correct pixels out of one million.
- Four fresh profiles per build and scenario in balanced order. Each ran one
  warm-up and three measured rounds of activation, two refreshes and deactivation.
  Each time cell covers 24 refreshes from four profiles. Each memory cell covers
  four session peaks. Each profile also ran 60 camera moves.
- The process group contains the isolated browser's renderer, GPU and other
  processes. The macOS sampler reads physical footprint at roughly 2 ms intervals.
  Readings include process caches. They do not measure VRAM directly and can
  miss short-lived allocations. Timings exclude live server latency.
- A separate warm-cache test changed one pixel on one of the four tiles with
  all effects on. Median time until idle, matching markers and correct progress
  was 379.1 ms on stage 2 and 98.3 ms on A. A issued one worker
  job for a changed tile and zero for repeated identical PNGs.
- These historical measurements cover views within the eight-tile limit used by
  the measured builds. They predate the per-tile switching described above.

See the [build guide](./BUILDING.md#maplibre-canvas-checks) for the local
WebGL and worker regression tests.
