# Building from source

Use Node.js 22 (the version in [`.nvmrc`](../.nvmrc)) and [pnpm](https://pnpm.io/).
If you use nvm, run `nvm install` or `nvm use` in the checkout.

```bash
git clone https://github.com/lsy7851/Wplace-MarukyuMarble.git
cd Wplace-MarukyuMarble
pnpm install --frozen-lockfile
```

## Load a local build

| Browser | Build | Load |
| --- | --- | --- |
| [Chrome](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) | `pnpm build` | Open `chrome://extensions/`, enable **Developer mode**, choose **Load unpacked**, and select `.output/chrome-mv3/`. |
| [Firefox](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) | `pnpm build:firefox` | Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select `.output/firefox-mv2/manifest.json`. Repeat after restarting Firefox. |

On macOS, press **Command–Shift–.** in the file picker to show hidden folders.
Disable other Wplace template overlays and open or reload [Wplace](https://wplace.live/).
The panel appears on the map. To update a local build, build again, reload the extension and refresh Wplace.

For development, use `pnpm dev` or `pnpm dev:firefox` to let WXT launch the browser with live reload.
For ZIP archives, run `pnpm zip` or `pnpm zip:firefox`. Check the output in `.output/`.

[Map favorites](../README.md#working-on-the-map) require no geocoding service, API key or build configuration.

## Regression tests

Use Node 22 and install the development dependencies with `pnpm install --frozen-lockfile`.

| Command | Coverage | Browser launches |
| --- | --- | --- |
| `pnpm test:unit` | Coordinates, bounds, settings, timers, counters, rendering, archive codecs, image round trips and simulated IndexedDB sync in Node. No extension build required. | 0 |
| `pnpm bench:archive` | [Compare the PNG baseline and compact v2](./TEMPLATE_FORMAT.md) in Node using local Git history and generated images. | 0 |
| `pnpm test:browser` | Builds Chrome MV3 and exercises the extension UI, storage bridge, browser image decoding, workers, downloads and map integration. | 1 |
| `pnpm test` | Runs both groups in order. A unit failure stops the run before the browser starts. | At most 1 |

Node runs the unit test files one at a time so separate image fixtures do not
consume memory concurrently.

For the browser group, install the matching test browser once with
`pnpm exec playwright install chromium`. The suite uses a disposable headless Chromium profile.
Your usual Chrome profile and Wplace account are never used.

On macOS the Chromium tests check system memory before each case and every
second during the session. At warning pressure the current case can release
its pages and canvases, then the runner waits for two consecutive normal
readings before starting another case in the same browser. Critical pressure,
unreadable counters or new swap writes stop the run. The swap counter covers
the entire Mac, so work in another application can also stop the tests.
Existing swap usage alone does not block a run.

For the optional monitored profile, use `MM_MEMORY_MODE=monitored pnpm test:browser`.
At a warning the runner waits two seconds at the test boundary and checks again,
then continues even if the warning remains. Critical pressure, invalid readings
or a cumulative 256 MiB of new swap writes stop this session. This profile uses
the system page size reported by `vm_stat`. It does not change macOS settings.

The extension needs a matching page URL to inject its content script. Playwright supplies
the HTML, tiles and API responses from local fixtures. Unmatched HTTP requests and WebSockets
are blocked. The context also runs offline, with service workers blocked, proxying disabled
and external hostnames mapped to failed lookups. The isolation check probes both network
barriers with a reserved `.invalid` hostname.

Keep pure tests in `tests/unit/*.test.mjs`. Put browser cases in `tests/browser/*.mjs` and call
`extension(t)` once per case. [The browser entry point](../tests/browser.test.mjs) imports
them serially in one Node process. After each case the runner closes all tested tabs, clears
site storage including IndexedDB, cookies, permissions, HTTP cache and extension storage, and
keeps a fresh tab for the next case. A reload inside a test preserves that test's state.
Avoid context-wide mocks such as Playwright's clock. Use the Node timer mocks for time arithmetic.

To run just one file after building, use `node --test tests/browser/tiles.mjs`. For several
files, keep file isolation disabled as in the examples below. The default Node test runner
starts a separate process for each file. Setting concurrency to one alone still launches
one browser per process.

With local reference files, set either or both environment variables to include the optional
checks in the same browser as the main suite.

```bash
MAPLIBRE_DIST=/path/to/maplibre-gl/dist SKIRK_SOURCE=../skirk-reference pnpm test
```

### MapLibre canvas checks

`pnpm test` covers the independent canvas and composited raster paths with a local map fixture.
To check the actual WebGL output, point `MAPLIBRE_DIST` at a local MapLibre GL JS distribution
containing `maplibre-gl.js` and `maplibre-gl.css`. The following commands prepare version 5.21.1
outside the checkout and run the extra tests on macOS or Linux.

```bash
maplibre_dir=$(mktemp -d)
npm pack maplibre-gl@5.21.1 --ignore-scripts --pack-destination "$maplibre_dir"
tar -xzf "$maplibre_dir/maplibre-gl-5.21.1.tgz" -C "$maplibre_dir"
MAPLIBRE_DIST="$maplibre_dir/package/dist" pnpm test:maplibre
```

The tests run Canvas 2D and WebGL 2 on the same local tiles. They read pixels across
a four-tile seam at two pixel ratios, move the camera, replace the style, cover templates
with a hover layer and update diagnostics during a delayed board response. They also
switch renderers in Settings, check that mixed views keep their tile assignments and
verify pause, resume, rejected layers, worker cleanup and WebGL context recovery.

The Node tests exercise the default 12-to-13 tile transition, including repeated pans
and promotion after a slot opens. The browser repeats this sequence with a two-tile
limit so it can verify real pixels and source identity without allocating twelve
3,000 × 3,000 surfaces. The focused tests also cover preferences, color filters,
crosshairs, error markers, overlapping templates, cache reuse, pause, resume and cleanup.

```bash
node --test tests/unit/rendering-options.test.mjs tests/unit/performance-settings.test.mjs tests/unit/tile-routes.test.mjs
node --test --experimental-test-isolation=none tests/browser/rendering-options.mjs tests/browser/preference-writes.mjs tests/browser/canvas.mjs tests/browser/canvas-effects.mjs
```

See the [renderer settings](./RENDERING.md#template-rendering-settings) and the
[offline shader comparison](./WEBGL_COMPARISON.md) for the trade-offs.

### Progress worker checks

For cache handoffs, start with the relevant Node files, running one at a
time. The second command checks real transfers in a single offline browser
after a Chrome build. It uses a 100 × 200 template across four coordinates.

```sh
node --test --test-concurrency=1 tests/unit/sample-cache.test.mjs tests/unit/progress-queue.test.mjs tests/unit/progress-runner.test.mjs tests/unit/sparse-progress.test.mjs
node --test --test-name-pattern="a four-way template uses a helper" tests/browser/progress-worker.mjs
```

For broader rendering changes, run the worker and canvas checks together.

```sh
node --test tests/unit/sample-cache.test.mjs tests/unit/template-dots.test.mjs tests/unit/pixel-progress.test.mjs tests/unit/progress-queue.test.mjs tests/unit/progress-runner.test.mjs tests/unit/sparse-progress.test.mjs
node --test --experimental-test-isolation=none tests/browser/progress-worker.mjs tests/browser/canvas-effects.mjs
```

The unit suite runs the bundled worker with in-memory boards and checks the
readback dimensions, patch offsets, per-color counts and first error coordinates.
It covers equal and uneven four-way splits, lost replies, cache admission and
crosshairs spanning subtiles. Queue tests use a simulated clock.

The browser fixtures hold the first of four replies while three other tiles
finish. They check single-dot updates after the helper transfers its samples
and again when a new helper takes over a warm tile. They also
compare cached Canvas 2D pixels against fresh decodes, check overlapping
templates, change the library, block workers and simulate a timeout. The
optional MapLibre checks inspect WebGL texture updates, including partial
uploads into a shared mask. The Firefox check verifies a reply after reload.

The first matching tile starts one worker bundled into `vue-app.js`. A second
worker can process a different coordinate. After ten idle seconds it returns
visible cache entries to the first worker and stops.
Workers receive compressed PNGs and return counts. For visible tiles with
diagnostics they also transfer transparent Canvas 2D patches or WebGL 2 mask
updates. Both share 4 MiB per active independent tile, capped at 80 MiB and
128 chunks in total. This includes color tables, pixel data, histories and
counters. See [worker sample reuse](RENDERING.md#worker-sample-reuse) for
the policy and measurements. Full-resolution patches use separate temporary
buffers. Reloading templates, pausing or disconnecting the map discards the
samples. If a worker cannot start, fails or takes more than 10 seconds to
reply, the page runs the same pixel checks in short batches.

In Automatic mode, tiles above the configured limit use local raster composition and
count pixels during composition. The extension keeps compressed board responses for
visible tiles even when the view exceeds the ordinary 32-response history.

### Wplace UI checks

After `pnpm build`, run the overlay and native control checks together.

```bash
node --test --experimental-test-isolation=none tests/browser/host-ui.mjs tests/browser/palette.mjs tests/browser/palette-layout.mjs tests/browser/selected-pixel.mjs tests/browser/compact.mjs
```

The overlay runs inside a shadow root on `wplace.live` and its subdomains. The fixtures change page
fonts, spacing and Tailwind properties and check that both the overlay and page controls still work.
They also exercise the palette and coordinate labels attached to Wplace’s own panels. A simulated
`wplace.lol` response supplies pixel data without requiring the extension to run on that domain.

### Firefox extension check

Run `pnpm test:firefox` with a recent Firefox release and Node 22. The command uses the standard
Firefox application path on macOS and `firefox` on the system path elsewhere. Set `FIREFOX_BIN` to
the Firefox executable to override it. The check has been run with Firefox 162.0.2.

This separate command starts Firefox once in a temporary profile. It disables nonlocal
connections, redirects DNS lookups to loopback and uses WebDriver BiDi to install the
unpacked MV2 build. BiDi serves local Wplace fixtures and rejects unmatched HTTP requests.
Each case gets a new Firefox container. The runner clears extension storage and removes
that container before starting the next case.

The checks cover style isolation, extension storage and exact tile pixels across a reload.
They also save a view alongside a legacy favorite and verify the restored center and zoom.
No Firefox account is needed. The default `pnpm test` runs without Firefox.

### Optional Skirk Marble compatibility check

Use a local checkout of [Skirk Marble 1.0.0](https://github.com/Seris0/Wplace-SkirkMarble/tree/2a285e85e6ad76ca22b462c72de7c4e5d7631892).
For a fresh checkout on macOS or Linux, run the following from the extension repository.

```bash
git clone https://github.com/Seris0/Wplace-SkirkMarble.git ../skirk-reference
git -C ../skirk-reference checkout --detach 2a285e85e6ad76ca22b462c72de7c4e5d7631892
SKIRK_SOURCE=../skirk-reference pnpm test:skirk
```

The command runs the reference template manager in an isolated Chromium fixture. It checks that
a six-tile archive survives import, reload and export with identical PNGs. It also renders a
new Marukyu template in Skirk across a tile boundary. The reference checkout is only used by
this optional test.
