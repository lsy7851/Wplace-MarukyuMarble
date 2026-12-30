# Template rendering

Both independent renderers draw templates, crosshairs and error indicators above
`pixel-art-layer` and below the host's hover and hotspot indicators. They leave the
board PNG unchanged. Progress uses the original board pixels in either renderer.
The extension checks layer order after style changes and on leaving Correction.
If the board covers a template, the extension moves its own layers back above
the board. Leaving Correction also requests one redraw of the current view
without reloading tiles or changing template visibility.

For the current storage and export pipeline, see [template formats](./TEMPLATE_FORMAT.md).
Earlier [template generation measurements](./TEMPLATE_GENERATION.md) cover the PNG-only path.

## Template rendering settings

Open **Settings → Template Rendering**. Choose a mode and an **Independent renderer**,
then select **Apply Settings**. The limit counts board coordinates, even when multiple
templates overlap or share one GPU layer.

- **Canvas 2D (A)** is the default for new installations and existing settings without
  a renderer preference. Each independent tile uses one 3,000 × 3,000 MapLibre canvas.
  The progress worker returns transparent patches to update the affected areas. This
  renderer displayed simple templates sooner in the [offline comparison](./WEBGL_COMPARISON.md).
- **WebGL 2 (C)** uses one MapLibre custom layer for eligible tiles. Each tile stores
  8-bit indices and an RGBA8 palette at board resolution, or full RGBA8 if it has more
  than 256 distinct colors including alpha. The shader reconstructs the 3 × 3 dot pattern
  and draws effects from a mask. This reduced memory use and sped up full updates with
  effects in the same tests. Tilted views can differ slightly from Canvas 2D.

WebGL uses Canvas 2D for individual tiles with non-center subpixels or overlapping
chunks with crosshairs. It also uses Canvas 2D if custom layers, WebGL 2 or texture
workers are unavailable, or if the map uses terrain or a non-Mercator projection.
These fallbacks preserve the selected renderer. The original indexed tiles and PNGs stay unchanged.

Switching the renderer releases the previous layers and replays diagnostics from
recent board images. The switch alone keeps each tile's assignment and requires no
new board requests. During **Pause** the display stays frozen until **Resume**.
Explicit refresh and resume still request fresh tiles.

| Mode | Behavior |
| --- | --- |
| Automatic (default) | Keep up to 12 independent tiles. Choose any whole number from 1 to 20. Extra visible tiles use local raster composition. |
| Independent tiles only | Keep all visible template tiles separate from the board regardless of the saved limit. This can use substantial memory. |
| Composite only | Draw each matching template onto a local copy of its board tile. The renderer selector is disabled and its value is preserved. |

Automatic mode keeps independent tiles that remain in view. When space opens up, it first
uses board tiles that already contain just the original pixels. If slots remain, it requests
the originals of visible composited tiles. Each new overlay waits for its own board to load
so two copies of the template do not appear together. MapLibre may reuse a composited tile
when panning back into the area.

For example, when a thirteenth tile appears at the default limit, the first twelve tiles
stay independent. Only the new coordinate needs composition. If one of the twelve leaves and
the thirteenth stays, the renderer restores that tile to an independent overlay. Each switch
invalidates cached output and pending results at that coordinate. Removing a template baked
into the map may require a source refresh to clear MapLibre's offscreen textures.

One full-size Canvas 2D surface takes about 34 MiB before texture uploads and temporary buffers.
Lowering the limit reduces the number of resident overlays. Compositing also needs memory
while decoding, drawing and encoding tiles, so the limit does not bound total browser memory.
Progress workers share a separate [sample budget](#worker-sample-reuse).

If the selected renderer and any fallback cannot install independent layers, Automatic
uses local composition. Independent tiles only keeps the board unmodified and reports
the error. Try the other renderer or select Composite only to keep using templates.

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

## Work areas and crosshairs

The editor projects the unobstructed map rectangle into the original image,
using the same panel and palette bounds as Correction. Moving or zooming the
frame then affects only the local draft. The editor decodes visible local
tiles one at a time, samples large views to about four million pixels and
releases bitmaps as they leave the view. Overviews spanning more than 25
tiles use the saved thumbnail until the user zooms in.

A saved area uses offsets from the top-left of the original template. On selection,
the extension counts paintable dots inside the selected regions, including tiles the map
has yet to load. It derives a view with a new map origin and intersects that view
with each original chunk. Full chunks keep their original source. Partial chunks
copy the selected indices for an indexed source or crop the original dots at 3×
resolution for a PNG. Disabling the area restores
the original placement and totals. Sync and JSON export keep the full image.

An extended crosshair can continue outside that view, even on a neighboring board
with no template of its own. The worker reports marks that reach an edge. The renderer
splits those marks at tile boundaries and uses previously observed boards to mask
painted cells. **Show crosshairs over painted pixels** changes this mask only.
These continuations never add pixels to progress or trigger their own board requests.

On a supported MapLibre map, one custom layer draws the visible spans for all three
rendering paths, including composition. A canvas-only map uses the bounding rectangle
of the spans on each affected tile. Without map layers, composition can include known
continuations when the host next requests a neighboring tile.

## Worker sample reuse

The first board starts a progress worker. When another coordinate is waiting and
the first worker is busy, a second worker can process it. Refreshes at the same
coordinate stay serialized and coalesce to the newest board. The queue prefers
the worker that holds a tile's samples. After ten idle seconds the helper
returns its visible samples to the primary worker and stops. A later burst
can move a single coordinate back to a new helper.

Transfers move ownership of the pixel, palette, history and counter buffers
through the page. The recipient keeps the painted revision and grid, checks
visibility again and admits only entries that still fit its share. A transfer
can wait up to 250 ms for a reply before the next job decodes the original tile.
The primary can continue processing other coordinates during that wait.
Pausing, replacing the template library or disconnecting the map cancels
outstanding transfers and clears the workers.

### First edit after the helper stops

In an offline Chrome for Testing 151 run on an Apple M1, the first edit to a
tile formerly owned by the helper needed only a small patch. The earlier
queue (`c7b70a5`) dropped the helper's samples after 2.5 seconds. The updated
queue (`2c13bdb`) hands them back after ten seconds. Both measurements waited
for the helper to stop before starting the timer.

| Workload | Earlier median | Updated median | Earlier patch bytes | Updated patch bytes |
| --- | ---: | ---: | ---: | ---: |
| Canvas 2D, one edit on the retired helper's tile | 192.05 ms | 18.45 ms | 40,000,000 | 40 |
| Canvas 2D, subsequent burst across two tiles | 129.85 ms | 19.85 ms | 40,000,040 | 80 |
| WebGL, one edit on a tile returned by the helper | 71.65 ms | 17.25 ms | 1,000,000 | 1 |
| WebGL, first simultaneous edit on four tiles | 114.20 ms | 65.40 ms | 2,000,002 | 4 |

Each edit changed one pixel per targeted board. Patch sizes count the pixel
data sent to the page. They exclude the separate transfer of sample ownership
between workers, progress counts and message headers.

- **Canvas 2D** used a 2,000 × 1,000 template with standard crosshairs and the
  error map. The two production queues and their bundled workers ran in
  alternating order in the same browser. Timings cover submission through
  the last worker reply, excluding map drawing. Each input used one edit
  after retirement, a restore and a two-tile burst that started a new helper.
  All per-color counts matched across versions.
- **WebGL** used a 2,000 × 2,000 template, enhanced crosshairs, the error map
  and an 800 × 600 MapLibre GL JS 5.21.1 viewport. Timings include repaint.
  The earlier run used the same inputs in a separate browser session.
  Eight individual edits across the four inputs targeted returned tiles.
  A second idle interval preceded each four-tile edit. All 88 framebuffer
  hashes and 120 progress comparisons matched the earlier recording.

The four edit patterns used seeds 111, 153, 201 and 267. These small samples
describe a specific idle transition. Continuous edits were sensitive to
measurement timing. In an alternating control with the updated WebGL build,
the median four-tile repaint took 42.00 ms with extra process measurements
before every edit and 32.75 ms with measurements between groups. The worker
span was 23.85 ms in both cases. The earlier recording gave 32.25 ms through
repaint with measurements between groups. Keep sampling intervals consistent
when comparing continuous updates.

### Cache budget

With Smart Cache on, identical board PNGs already bypass progress work. For
changed PNGs the two workers share a limit of
`4 MiB × min(active independent tiles, 20)` and 128 template chunks. Each worker
receives a share proportional to its tile count for bytes and its chunk count
for entries. Twelve independent tiles allow 48 MiB in total. Canvas surfaces,
temporary patches, the GPU and compressed board responses have separate
lifetimes and are outside this budget.

With WebGL and Smart Cache enabled, a single visible chunk can share its decoded
indices and original palette with the progress worker. IndexedDB keeps a separate
FIFO of up to 32 indexed chunks of at least 250,000 pixels (at most 1,001,024
payload bytes each). New opaque or fully transparent dots can be indexed during
upload. Existing and partially transparent art must pass the lossless dot check
on first use. The renderer applies color filters after loading the palette.
Replacement and deletion remove the associated entries. A miss, invalid record
or failed cache write leaves the original tile available. Disabling Smart Cache
bypasses these reads and writes. Exports only include the original art.

- Moving a tile offscreen releases its samples, even if no further PNG arrives.
  Disabling Smart Cache or switching entirely to composition releases all samples.
  The worker keeps admitted visible chunks when a scan exceeds the limit, avoiding
  repeated eviction of every chunk on the next pass.
- The worker stores a 1× sample for progress. For up to 256 distinct RGBA values
  it can use a lossless table with one byte per pixel. A single unindexed chunk
  smaller than 1,024 pixels skips the indexing pass. Samples that cannot use
  the table keep their original RGBA bytes.
- For Canvas 2D diagnostics, the first decode checks that only the centers of
  3×3 cells contain data. Checkerboards and imported noncentral pixels keep the
  full decode path. The original PNGs and the 3,000 × 3,000 output stay intact.

### Small templates and boundaries

A changed board still requires PNG decoding. On a native 1,000 × 1,000 board
the worker can copy the rectangles occupied by templates into one temporary
canvas and read it once. The read includes any gaps between packed rectangles.
A 100 × 200 template split over four otherwise empty tiles needs 20,000 cells
of readback across the four tiles. The worker keeps the original board
coordinates for error markers and navigation.

- For a single indexed chunk, counts cover bands of 32 rows. The renderer can
  still repair a single dot. A one-pixel change with ordinary error marks can
  transfer just 40 bytes to Canvas 2D or one byte to WebGL.
- For disjoint indexed chunks, counts cover 32 × 32 cells aligned to tile
  coordinates and clipped to each template. Every observation compares covered
  cells. Only changed blocks need new counts and first-error positions.
  Neighboring dirty blocks can share a patch. A long crosshair expands the
  repair and also replays arms reaching into it from outside.
- Two bits per cell distinguish empty, matching and other board paint, including
  transparent cells that can receive a crosshair. Histories and per-color
  counters use the same sample budget. Unchanged classifications skip uploads.
  A new surface, lost reply or missing paint history requires a fresh base.
- Canvas 2D restores original dots before applying the current diagnostics.
  WebGL starts with a complete effect mask and updates the affected rectangles.
  Overlapping layers retain their library order and shared error map. Multiple
  chunks use the regular scan if they cannot be packed safely, indexed or
  admitted together. Turning Smart Cache off also uses the regular scan.

### Sparse update measurements

An offline Chrome for Testing 151 session on an Apple M1 compared the worker
from `a97b9b5` with `016f54a`. Each run changed one pixel on each of four
boards with the error map and standard crosshairs enabled. The table shows
median milliseconds from queue submission to the last reply, excluding map
drawing. We rotated the three configurations across three layouts (seeds
111, 153 and 201). Each layout used a warm-up and three edit/restore cycles.

| Four-tile workload | Earlier worker | New worker alone | New worker with helper |
| --- | ---: | ---: | ---: |
| 28 scattered templates | 46.30 | 8.20 | 4.90 |
| One 100 × 200 template, equal split | 14.90 | 6.05 | 3.55 |
| One 100 × 200 template, uneven split | 15.00 | 5.85 | 3.65 |
| Equal split and 20 neighbors | 36.60 | 7.35 | 4.60 |
| Uneven split and 20 neighbors | 37.10 | 7.75 | 4.60 |

For the scattered workload, the median Canvas 2D reply fell from 21,060,700
to 126,720 bytes. The single template kept its 160-byte total across four
repairs. With 28 templates, the median increase in peak browser process
footprint during the worker benchmark was 167, 49 and 69 MiB respectively.
The helper cost about 20 MiB over the optimized single worker in this test.
This includes transient allocations and varies with browser memory reuse.

An 800 × 600 MapLibre GL JS 5.21.1 fixture also measured the time through
repaint. With 28 templates it took 32.5 ms, compared with 82.1 ms in the
earlier baseline recording. The equal split alone took 30.5 ms versus 33.5 ms.
With 20 neighbors it took 32.5 ms versus 65.6 ms. These map results compare
separate sessions with the same inputs. All 264 matched framebuffer samples
agreed. A separate same-session comparison matched 143 Canvas 2D and WebGL
mask outputs, including 11 full 3,000 × 3,000 canvas checks.

### Cost of a changed board

The following comparison ran the bundled workers in a single offline Chromium
151 session on an Apple M1 with 16 GiB of memory. Each pass sent twelve changed
1,000 × 1,000 board PNGs and the same 3,000 × 3,000 template PNG under twelve
different tile keys. Effects were off. The table reports median round-trip time
after warm-up and retained worker backing storage after garbage collection.
It excludes map drawing. Each row used three fresh workers in rotated order,
each with four timed passes.

| Worker | 30 colors | Retained | 530 colors | Retained |
| --- | ---: | ---: | ---: | ---: |
| Original 32 MiB LRU (`b3125c2`) | 984.9 ms | 30.53 MiB | 1,695.3 ms | 30.53 MiB |
| Fixed 32 MiB ceiling on the same revision as the adaptive test | 324.3 ms | 11.46 MiB | 1,501.1 ms | 30.53 MiB |
| Adaptive ceiling (`982825d`) | 324.5 ms | 11.46 MiB | 1,387.9 ms | 45.79 MiB |

The 30-color samples fit under either ceiling once indexed. At 530 colors the
adaptive ceiling avoided four extra template decodes per pass, saving about
7.5% in exchange for 15.26 MiB more retained data compared with the fixed
ceiling on the same code. A separate 20-tile run stopped on a system memory
pressure warning. The 20-canvas cap is a budget limit without a timing claim.

### Map and effects

Local MapLibre GL JS 5.21.1 tests used a 1,200 × 720 viewport at pixel ratio 1.
With twelve full tiles and no effects, changing the capacity and admission policy
alone reduced a full refresh from 1,104 to 787 ms across three paired runs. The
worker retained 45.79 MiB instead of 30.53 MiB. With indexing (`8437dc9`, four
paired runs), refresh time fell from 1,108 to 421 ms. The browser process group's
median peak increase over the loaded map dropped from 2,148 to 1,497 MiB.

With the error map and crosshairs enabled, the original worker skipped the cache.
On twelve full tiles, indexing and partial updates retained 14.32 MiB and cut the
one-pixel update from 231 to 64 ms. The browser group's peak increase was similar
at 1,641 and 1,649 MiB. The final row-splitting change (`982825d`) matched 180
paired pixel and progress checks. In a separate four-tile spot check it reduced
a one-pixel update from 227 to 49 ms and the transferred buffers from 40,000,000
to 40 bytes. These transfers stay inside the browser. The final large MapLibre
repeat stopped under system memory pressure, so the twelve-tile map figures
above describe the indexed build before row splitting.

## Earlier Canvas 2D experiments

The remaining measurements compare the number of Canvas 2D layers in Stage 3.
Here C means one canvas per feature. For the **WebGL 2 (C)** option in Settings,
see the [later shader comparison](./WEBGL_COMPARISON.md).

### Alternatives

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

### Results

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

### What changes when zooming out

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

### Method and limits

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
