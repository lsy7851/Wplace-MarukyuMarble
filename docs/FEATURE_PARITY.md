# Skirk Marble feature review

The reference is [Seris0’s Skirk Marble 1.0.0](https://github.com/Seris0/Wplace-SkirkMarble/tree/2a285e85e6ad76ca22b462c72de7c4e5d7631892) at `2a285e8`.
The comparison covers the active userscript controls and map behavior. The older source in
`old-src/` predates this revision. Use the pinned reference for comparisons.

[Review the port after PR #14](https://github.com/lsy7851/Wplace-MarukyuMarble/compare/bd858cb...5678841) or open a single pull request below.
Each link in the last column opens a repeatable check for that area.

## Reference code

- [Overlay, controls and shortcuts](https://github.com/Seris0/Wplace-SkirkMarble/blob/2a285e85e6ad76ca22b462c72de7c4e5d7631892/src/main.js) and [settings](https://github.com/Seris0/Wplace-SkirkMarble/blob/2a285e85e6ad76ca22b462c72de7c4e5d7631892/src/settingsManager.js)
- [Image chunking](https://github.com/Seris0/Wplace-SkirkMarble/blob/2a285e85e6ad76ca22b462c72de7c4e5d7631892/src/Template.js), [template management, progress and JSON exchange](https://github.com/Seris0/Wplace-SkirkMarble/blob/2a285e85e6ad76ca22b462c72de7c4e5d7631892/src/templateManager.js)
- [Account and pixel responses](https://github.com/Seris0/Wplace-SkirkMarble/blob/2a285e85e6ad76ca22b462c72de7c4e5d7631892/src/apiManager.js), [tile caching](https://github.com/Seris0/Wplace-SkirkMarble/blob/2a285e85e6ad76ca22b462c72de7c4e5d7631892/src/tileManager.js) and [coordinate helpers](https://github.com/Seris0/Wplace-SkirkMarble/blob/2a285e85e6ad76ca22b462c72de7c4e5d7631892/src/utils.js)

## Review by pull request

| PR | What to verify | Tests |
| --- | --- | --- |
| [#15](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/15) | Connect Wplace’s MapLibre raster layer and account events once, including requests before the UI is ready. | [tiles](../tests/browser/tiles.mjs) |
| [#16](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/16) | Count correct, wrong and missing pixels per color. Filter the grid, list and resizable color menu. Apply progress exclusions separately from visibility. | [colors](../tests/browser/colors.mjs) |
| [#17](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/17) | Pin, move and collapse the compact list. Keep search and sorting independent. Focus search with Ctrl/Command+F inside the panel. | [compact](../tests/browser/compact.mjs) |
| [#18](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/18) | Display the error map and count wrong and missing pixels. The current Correction tab outlines connected regions across tile boundaries. | [diagnostics](../tests/browser/diagnostics.mjs) |
| [#19](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/19) | Reuse matching tile data, keep a bounded cache and pause or resume updates. Handle same-size image changes and concurrent requests. | [cache](../tests/browser/cache.mjs) |
| [#20](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/20) | Preview and draw preset or custom RGB crosshairs, opacity, corner borders and enhanced radius. Highlight wrong colors independently. | [crosshairs](../tests/browser/crosshairs.mjs) |
| [#21](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/21) | Hold X and click to highlight a Wplace swatch. Pick a premium color, move the native palette and optionally show remaining counts. | [palette](../tests/browser/palette.mjs) |
| [#22](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/22) | Show top and mini progress trackers independently. Choose whether to hide the mini tracker while minimized. | [trackers](../tests/browser/trackers.mjs) |
| [#23](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/23) | Drag by the handle or the whole panel. Preview visibility, discard edits and opt in to diagnostics. | [preferences](../tests/browser/preferences.mjs) |
| [#24](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/24) | Upgrade local templates, save whole images with metadata, roll back partial writes and reset only Marukyu data. | [storage](../tests/browser/storage.mjs) |
| [#25](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/25) | Create a template from a raster image, split it across map tiles, preview it and handle duplicates. Keep transparent pixels and the #deface guide out of the paint count. | [creation](../tests/browser/creation.mjs) |
| [#26](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/26) | Import JSON using a picker or drop zone. Preserve coordinates, visibility and color flags. Choose **Skirk Marble (full image)** for the BlueMarble wrapper or [Marukyu v2](./TEMPLATE_FORMAT.md) for compact backups. Resolve ordering collisions. | [archives](../tests/browser/archives.mjs) |
| [#27](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/27) | Manage previews, rename, navigate, toggle or delete individual templates. Export, enable, disable or delete the library. | [manager](../tests/browser/manager.mjs) |
| [#28](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/28) | Layer multiple templates in one tile. Preserve each template’s hidden and enhanced colors. | [layers](../tests/browser/layers.mjs) |
| [#29](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/29) | Focus on a single visible template using map bounds or the last observed tile. Share the focus across trackers and diagnostics. | [detection](../tests/browser/detection.mjs) |
| [#30](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/30) | Capture a fresh, unmodified PNG across tile boundaries, even while paused. Reject incomplete captures. | [screenshots](../tests/browser/screenshots.mjs) |
| [#31](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/31) | Detect a selected map pixel, enter coordinates by hand, fly to the location or open a Wplace URL. | [navigation](../tests/browser/navigation.mjs) |
| [#32](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/32) | Create, filter, visit and remove favorites. Accept Wplace links, preserve zero coordinates and optionally copy Skirk favorites. | [favorites](../tests/browser/favorites.mjs) |
| [#33](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/33) | The original port included city search. The current extension saves map views and selected pixels in Favorites instead. | [historical search tests](https://github.com/lsy7851/Wplace-MarukyuMarble/blob/af21eac470ba6f012fcd11a1245f54d36af34a0e/tests/search.test.mjs) · [current favorites tests](../tests/browser/map-favorites.mjs) |
| [#34](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/34) | Show guest or account details, droplets, next-level progress and the full-charge countdown. Handle refresh, zero charges and logout. | [account](../tests/browser/account.mjs) |
| [#35](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/35) | Attach the tile and pixel coordinate label to the selected Wplace pixel. Ignore stale responses. | [selected-pixel](../tests/browser/selected-pixel.mjs) |
| [#36](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/36) | Copy a single or split local Skirk backup after confirmation. Refuse incomplete backups without replacing the current library. | [archives](../tests/browser/archives.mjs) |
| [#37](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/37) | Load styles, storage and templates in Firefox MV2 with a stable extension ID. | [preferences](../tests/browser/preferences.mjs) |
| [#38](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/38) | Run a Firefox extension check using a fresh profile, including a two-tile overlay after reload. | [firefox](../tests/firefox.mjs) |
| [#39](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/39) | Match current floating Wplace swatches by RGB and support older numbered buttons. | [palette](../tests/browser/palette.mjs) |
| [#40](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/40) | Import selected, validated groups of Skirk settings from the Wplace site after confirmation. Preserve the source and allow retry on write failure. | [skirk-preferences](../tests/browser/skirk-preferences.mjs) |
| [#41](https://github.com/lsy7851/Wplace-MarukyuMarble/pull/41) | Exchange real archives in both directions with the reference template manager and check rendered pixels. | [skirk](../tests/skirk.mjs) |

## Behavior to keep in mind

- **Map controls** — Work combines wrong and missing counts with progress. Correction opens the region list and keeps navigation available when minimized. The mini tracker and main color menu start enabled in this fork. The top progress bar is optional.
- **Progress** — Totals come from template pixels inside each active [work area](./RENDERING.md#work-areas-and-crosshairs), or the entire template when no area is enabled. Results about the board come from tiles the map has loaded. Pan over the template before interpreting counts or jumping to errors. A single visible template becomes the focus. With ambiguous visibility, progress combines enabled layers. Correction always covers all active templates. Each template has its own Go button.
- **Color tools** — Hiding a color affects drawing. Excluding it affects the progress calculation after **Apply**, **Save and close** or **Update Stats**. Counting wrong colors as painted leaves their diagnostic status intact. The paint panel belongs to Wplace and can require sign-in. The color converter opens [the same external tool as Skirk](https://pepoafonso.github.io/color_converter_wplace/).
- **Storage** — A template’s chunks and metadata live together in the Wplace origin’s local IndexedDB. The first database upgrade reads the prior extension’s synced metadata once. An old synced record alone cannot recover images from another device. Use **Manage → Export All** for a portable backup, including the original images and saved areas. [Template sync](../README.md#syncing-your-templates) transfers a separate shared copy after review. Creating a duplicate asks before replacing it. Archive imports add copies.
- **Skirk data** — [Migration instructions](../README.md#moving-from-skirk) cover templates, settings and favorites. Copying is opt-in. The extension has no access to Tampermonkey’s private storage. Reset removes Marukyu’s library and extension storage, including synced preferences and favorites. It leaves the Wplace site’s other data and the original Skirk backups in place.
- **Map favorites** — [Save the map center, selected pixel, Wplace link or coordinates](../README.md#working-on-the-map) and return at the saved zoom. Filtering works locally, including on names and addresses saved by earlier versions. Existing favorites keep their original storage keys. Renaming changes only the name.

## Reproduce the review

Follow the [build guide](./BUILDING.md) first. Use a clean browser profile and enable one template overlay at a time.

| Command | Coverage |
| --- | --- |
| `pnpm test` | Runs the Node tests, then builds Chrome MV3. One offline Chromium session uses local fixtures for the Wplace page, tiles, account states, palette controls and map favorites. |
| `pnpm test:firefox` | Builds Firefox MV2 and starts a temporary profile. Checks the extension ID, layout, storage, favorite navigation after reload and actual output pixels. |
| `SKIRK_SOURCE=../skirk-reference pnpm test:skirk` | Builds Chrome MV3 and runs [the pinned Skirk template manager](./BUILDING.md#optional-skirk-marble-compatibility-check) on local fixtures. |
| `pnpm zip` and `pnpm zip:firefox` | Build local Chrome, Firefox and Firefox source archives. |

### Checks performed on the original port through PR #41

- The local checks passed with 62 Chromium cases, one Firefox case and two comparisons with Skirk. A 1011 × 14 image covered six tiles. After a reload and export, all six PNGs matched byte for byte and Skirk read the color flags and placement. Skirk also rendered the black and white pixels of a newly created Marukyu template on opposite sides of a tile boundary.
- A separate layout check examined 205 panel states. The viewport sizes were 1920 × 1080, 1366 × 768, 1280 × 720, 844 × 390, 568 × 320, 390 × 844, 360 × 740 and 320 × 640. Four sizes were repeated with mobile mode enabled. Panels stayed within the viewport and controls stayed within their panels horizontally.
- With a guest session on Wplace, Chromium loaded MapLibre 5.21.1, detected a selected pixel, displayed its coordinate label, moved the map and captured a 3 × 2 PNG from a real board tile. Firefox 162.0.2 displayed a styled panel and processed a live tile.
- **Verification boundary** — Live checks used guest profiles with write requests blocked. Account data, charge timers, logout and signed-in palette behavior were tested with fixtures. No account was used to paint a pixel.

### Manual checks on a signed-in account

These checks can be done without placing paint. Compare the name, droplets, next-level count and full-charge estimate with Wplace. Open the paint panel and check the Move button and remaining-count badges.

Select black, then hold **X** and click white. Only white should be highlighted in the template, and black should remain selected in Wplace. Release **X** and click white again to check that ordinary palette selection works. Repeat with an owned premium color in the expanded palette.

With the overlay open, expand the bottom palette and click the center of the white swatch. The click should reach the swatch without opening a Marukyu dialog. Use **Move** to raise the palette and check that the first row is still clickable with the overlay both open and minimized. Close the paint panel to check that the overlay returns to its previous position. Reopen the paint panel and check that the move button and template eyedropper appear only once with a visible template. Try picking a known color and check that no pixel was added to the draft.
