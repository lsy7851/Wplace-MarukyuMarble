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

## Browser regression tests

Use Node 22 and install the development dependencies with `pnpm install --frozen-lockfile`.
Install the matching test browser once with `pnpm exec playwright install chromium`.
Run `pnpm test` to build the Chrome extension and test it in disposable Chromium profiles.

Tests serve local HTML and PNG fixtures, block external requests and exercise the extension through
its actual UI and intercepted tile responses. They require no Wplace account. For a focused rerun
after building, use `node --test tests/tiles.test.mjs`.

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

The tests read rendered pixels across a four-tile seam at two pixel ratios, move the camera,
replace the style, cover templates with a hover layer and update diagnostics while a board
response is delayed. They also check mixed rendering, per-coordinate requests and the
transition to independent canvases when one board response is delayed. They use local tiles.
The extension uses the map already running on Wplace.

After building Chrome, run the focused tests for preferences, tile assignment, crossing
the 12-tile boundary, color filters, crosshairs, error markers, overlapping templates,
cache reuse, pause, resume and cleanup.

```bash
node --test --test-concurrency=1 tests/rendering-options.test.mjs tests/tile-routes.test.mjs tests/canvas.test.mjs tests/canvas-effects.test.mjs
```

See the [rendering decision](./RENDERING.md) for the comparison
of one, two and separate per-feature canvases.

### Progress worker checks

After building Chrome, run `node --test tests/progress-worker.test.mjs`. The tests inspect
actual replies from the `marukyu-progress` worker, including per-color counts and first error
coordinates. They also delay replies, change the board and template library, block workers with
a page policy and simulate a timeout. The Firefox check verifies a worker reply after reload.

The first matching tile starts one worker bundled into `vue-app.js`. It receives compressed
PNGs and returns counts. For visible tiles with crosshairs or an error map, it also transfers
transparent patches to the template canvas. Smart Cache allows up to 4 MiB per active
independent canvas, capped at 80 MiB and 128 template chunks across the worker. This
budget includes the color tables, pixel data and optional change history. See
[worker sample reuse](RENDERING.md#worker-sample-reuse) for the policy and measurements.
Full-resolution patches use separate temporary buffers. Reloading templates, pausing or
disconnecting the map discards the samples. If the worker cannot start, fails or takes
more than 10 seconds to reply, the page runs the same pixel checks in short batches.

In Automatic mode, tiles above the configured limit use local raster composition and
count pixels during composition. The extension keeps compressed board responses for
visible tiles even when the view exceeds the ordinary 32-response history.

### Wplace UI checks

After `pnpm build`, run the overlay and native control checks together.

```bash
node --test --test-concurrency=1 tests/host-ui.test.mjs tests/palette.test.mjs tests/palette-layout.test.mjs tests/selected-pixel.test.mjs tests/compact.test.mjs
```

The overlay runs inside a shadow root on `wplace.live` and its subdomains. The fixtures change page
fonts, spacing and Tailwind properties and check that both the overlay and page controls still work.
They also exercise the palette and coordinate labels attached to Wplace’s own panels. A simulated
`wplace.lol` response supplies pixel data without requiring the extension to run on that domain.

### Firefox extension check

Run `pnpm test:firefox` with a recent Firefox release and Node 22. The command uses the standard
Firefox application path on macOS and `firefox` on the system path elsewhere. Set `FIREFOX_BIN` to
the Firefox executable to override it. The check has been run with Firefox 162.0.2.

The test launches a headless browser in a temporary profile, uses WebDriver BiDi to install the
unpacked MV2 build for that session and serves local Wplace fixtures. It checks style isolation,
extension storage and exact tile pixels across a reload. It also saves a view alongside a legacy
favorite and checks that navigation restores the saved center and zoom. No Firefox account is needed.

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
