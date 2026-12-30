<a id="top"></a>

# ⑨ Marukyu Marble

[![License](https://img.shields.io/github/license/lsy7851/Wplace-MarukyuMarble)](./LICENSE.txt)

Marukyu Marble is a Chrome and Firefox extension for [Wplace](https://wplace.live/).
Place a reference image on the map, track which pixels match it, and jump to the next area to work on.
You choose where to paint using Wplace’s own controls.

This is a fork of [Skirk Marble](https://github.com/Seris0/Wplace-SkirkMarble) by Seris0,
based on [Blue Marble](https://github.com/SwingTheVine/Wplace-BlueMarble) by SwingTheVine.
The extension uses WXT, Vue 3 and Tailwind CSS.

[Build and install](./docs/BUILDING.md) · [Moving from Skirk](#moving-from-skirk) · [Feature review and verification](./docs/FEATURE_PARITY.md) · [Credits](./CREDITS.md)

## Getting started

1. [Build the extension and load it in your browser](./docs/BUILDING.md). Disable any other template overlay on the same page, then reload Wplace.
2. Open **Templates → Upload image** and choose a PNG, JPEG, WebP, GIF or BMP file. If some pixels use colors outside the Wplace palette, [choose how to save them](#image-colors).
3. Select the top-left pixel on the map and choose **Use selected pixel**, or enter the tile numbers (0–2047) and pixel offsets (0–999). Select **Create**. If the name and pixel count match an existing template, you can confirm replacement or keep the original.
4. Use the checkboxes in **Templates** to turn on one or more images. **Go** visits an image without changing its checkbox. Search and sort above the list. Scroll through four rows or choose **Show all templates** to expand the list. **Capture map** extracts a reference from recently viewed tiles.
5. Choose **Templates → Manage** to rename, export or delete templates. **Export All** saves the library as one JSON file.

The panel starts in Korean for browsers set to Korean and in English otherwise.
Change it under **Settings → Language → Apply** or **설정 → 언어 → 적용**.
Color search accepts both names, for example **Black** and **검정**, in either language.
Template names and saved places keep the spelling you chose.

### Image colors

When an image contains unsupported colors, the panel shows how many pixels are affected and previews all three options. Select a preview and choose **Create**. The original file stays on your device unchanged.

- **Closest color** (default) matches each unsupported color to the nearest free or paid Wplace color in OKLab. Converted pixels become opaque.
- **Transparent** removes only the unsupported pixels from the template and its progress total. A warning appears if no paintable pixels would remain.
- **Keep original** retains the colors as imported. Wplace cannot match those pixels, so progress may stay below 100%.

The check skips transparent pixels (alpha below 64) and Skirk’s `#deface` guide. Existing templates and JSON imports keep their colors. For manual adjustments, open **Color converter** and use **Change image** to select the converted file. The extension opens the external tool only on request and sends it no image.

### Backups

**Back up your work.** Images and their metadata live in the current browser’s IndexedDB on the Wplace site.
Export them before clearing site data, resetting the extension or moving to a new profile or device.
Settings and favorites use the browser’s extension sync storage.

**Templates → Manage → JSON format** applies to both single-template exports and **Export All**.

- **Marukyu Marble v2** keeps the full template, saved work area, visibility and color filters. Most tiles store one 8-bit color index per source pixel before compression. Special tiles keep their original PNG layout. Previews are regenerated locally.
- **Skirk Marble (full image)** writes an unversioned BlueMarble-compatible file with 3× PNG dots. It includes the full image and omits the Marukyu work area. Use this option when moving to Skirk or an older reader.

You can import previous Blue Marble, Skirk Marble and Marukyu files directly. An absent `formatVersion` means version 1, even when a legacy `schemaVersion` exists. Early version 2 files with PNG tiles still work. Unknown versions are rejected before saving. Export leaves existing local tiles untouched. See the [format and offline measurements](./docs/TEMPLATE_FORMAT.md).

## Syncing your templates

**Templates → Sync** compares this device with one shared copy. Choose the same method on both devices. Review the proposed changes and choose **Apply sync**. Wait for the browser or folder to finish syncing before repeating on the other device. The extension does not run a background uploader.

- **Browser sync** uses your browser account's extension storage. The library must fit in 8 MiB of JSON and 60,000 characters after compression and Base64 encoding. This leaves room for settings and favorites. If sync is disabled in your browser the snapshot stays on this device. A quota error leaves the local library intact.
- **Shared file** works in browsers with a writable file picker. Create a new file in a private synced folder, then open that file on the other device. Keep it separate from ordinary JSON exports. The extension only uses the file you choose during that review.

The shared copy contains images, names, coordinates, activation, filters and saved areas.
Use a trusted account or private folder. Local progress observations stay on each device.
If both devices edited a template differently since their last sync, both copies are kept.
Templates deleted on one side are restored by default. To propagate deletions, uncheck
**Restore deleted templates on both sides**, review the list and confirm. Avoid simultaneous
writes from two devices. Keep an independent JSON backup.

## Moving from Skirk

- **Templates** — Export JSON from Skirk, then choose **Templates → Import JSON** and drop the file or select it. If a site backup exists, **Import local Skirk backup** can copy it directly. Imports add copies, so use one route per library.
- **Settings** — Open **Settings → Skirk Marble settings**, choose the groups to copy and confirm. This replaces the selected saved preferences. Discard or apply any pending edits first.
- **Favorites** — Open **Places** and choose **Import Skirk favorites** when offered. Existing places are matched by coordinates.

Local import options depend on data saved by Skirk on the same Wplace site and browser profile.
The source data stays unchanged. For templates stored only in Tampermonkey, use Skirk’s JSON export.

## Working on the map

| Goal | What to use |
| --- | --- |
| Focus on a few colors | **Work → Manage colors** opens a list with one row per color unless you previously selected the grid. Filter by **All**, **Used** or **Marked**. Search by English or Korean name or a hex code such as `#ed1c24`. Expand **Batch** beside the sort order to show or hide the results together. **More → Pin color list** keeps a separate list available across tabs. Expand **Used colors** for a resizable list. |
| Highlight a color | Choose **Mark** in a color row to highlight its empty pixels and reveal the color if hidden. In the grid, use **Enhance**. **Show crosshairs on wrong pixels** also marks incorrectly painted pixels. Choose **Only** or hold **X** while clicking a Wplace swatch to highlight just one color. In **Settings → Crosshairs**, choose **Cross**, **X shape** or **Circle**, then adjust the color, opacity and corner borders. Turn on **Extend crosshair arms** to set a radius of 12–96 overlay pixels (4–32 map pixels). Extended arms continue beyond the template and across tile seams, using only boards already loaded by the map. Enable **Show crosshairs over painted pixels** to keep the lines visible across existing artwork. Template dots and progress stay unchanged. |
| See remaining pixels | In Wplace's Pixel or Legacy paint panel, check the counter on each swatch. Hover or focus a shortened count for the exact value. Use **Settings → Work → Show remaining pixels on the Wplace palette** to toggle counts. The arrow beside the palette title moves the panel between the top and bottom of the map. |
| Pick a template color | In the paint panel, select the eyedropper next to the arrow, then click a visible template pixel. The corresponding available swatch is selected once. Press **Esc** to cancel. |
| Measure progress | Open **Work → Manage colors**. Expand **Progress and crosshairs** at the top for totals and settings. Use **Count** in each row to include or exclude a color independently of **Show**. The footer reports pending changes. In Settings and Manage colors, **Apply** saves and keeps the dialog open. **Save and close** also dismisses it. **Close** drops pending edits. Visibility and highlights update immediately. **Update Stats** saves exclusions and refreshes the board. Choose whether wrong colors count as painted. |
| Check progress on the logo | The ring around the ⑨ shows the same progress whether the panel is open or minimized. Hover over it for the percentage and remaining count. To keep both numbers visible when minimized, turn off **Settings → Work → Hide progress numbers when minimized**. |
| Find mistakes | **Work** shows wrong and missing pixel counts with progress. **Error map** marks correct pixels green and wrong pixels red. Open **Correction → Wrong** or **Missing**, then **Region list** to browse connected areas. |
| Focus on a work area | In **Templates**, choose the frame beside an image. **Current view** captures the part of the template clear of the panel and palette. Move the image under the frame, choose **1:1** or **3:2**, then **Refine edges** for single-pixel adjustments. Scroll or pinch to zoom. |
| Select scattered parts | Use **Blocks** to paint or erase cells in a single named area. **One screen** uses the same cell size as Correction. You can also combine rectangles, polygons and lassos. Mark cutouts with **Subtract**, preview with the eye button and choose **Use area**. **Show full template** keeps the selection for reuse. **Forget area** removes it. |
| Correct a region | A correction region connects neighboring pixels with the same target color and status across active templates and tile boundaries. Select a region or choose **Show region** to see its outline. Use **Work by screen** to step through larger regions. Minimize to keep the controls on the map. Switch tabs to stop. |
| Check before painting | **Correction → Pre-submit check** compares readable, opaque Wplace preview pixels with the template. It skips erasures. Run it again after edits. It never paints or submits. **Pixel information** compares the selected pixel with the target. |
| Share your work | In **Templates** use the options beside an image to move it, set a folder, tag it or share a PNG. Use **Search and sort → Share matching images** for ZIP export. [작업 영역과 교정 안내](./docs/WORK_AREAS.ko.md) |
| Follow a template | When one enabled template is in view, smart detection focuses statistics and screenshots on it. Combined progress counts identical targets once and skips disagreements until resolved. Unvisited pixels count toward the total. The eye button temporarily hides all active templates without clearing the selection. |
| Hold the current view | **Work → More → Pause tile updates** reuses recently processed tiles. **Resume** refreshes the paint layer. **More → Screenshot** downloads a fresh PNG of the board under the template without the overlay. |
| Choose a renderer | Open **Settings → Template Rendering → Independent renderer**. Choose **Canvas 2D (A)** for a quick first view of simple templates or **WebGL 2 (C)** to reduce memory use and speed up effect updates across many tiles. Select **Apply**. |
| Limit independent tiles | **Automatic** keeps up to 12 visible template tiles separate from the board and draws extra tiles into local copies of the board. Enter a limit from 1 to 20 or choose a fixed mode, then select **Apply**. |
| Save a place | Open **Places**. Choose **Save view** for the map center or **Save pixel** for the last pixel you clicked. Both save the zoom level. Give the location a name and choose **Save to Favorites**. |
| Add a shared location | Choose **Link or coordinates**. Paste a Wplace link, or enter latitude, longitude and an optional zoom level. |
| Go to a pixel | Use **Places → Go to coordinates**. The destination fields are independent of any image you are placing. |
| Return to a place | Filter **Saved** by name or address and click a favorite to open it. Use the pencil to rename it. Choose **FlyTo** or **OpenURL** in **Settings → Navigation Method**. |
| Adjust the panel | Use the minus button to minimize and the ⑨ logo to expand. Use **Settings → Layout** to show or hide account details under **Work → More**, show used colors, choose drag mode or enable mobile mode. A field hidden in an earlier version stays hidden when you show account details. |

Existing favorites stay in the same list. Entries without a saved zoom still open at 16 with
**FlyTo** or 13.62 with **OpenURL**. The filter runs locally over your saved places.
Saving a view uses the Wplace map and requires no device location permission or place lookup service.

**Canvas 2D (A)** is the default. **WebGL 2 (C)** uses Canvas 2D for unsupported maps or tiles.
**Independent tiles only** ignores the saved limit and can use substantial memory when zoomed out.
**Composite only** disables the renderer selector and remembers your choice. Both fixed modes
preserve the limit for **Automatic**. Changes made during **Pause** take effect on **Resume**.
See [how tiles switch modes](./docs/RENDERING.md#template-rendering-settings).

### Project lineage

```
Blue Marble (SwingTheVine)
    ├─→ Wplace-BM (Hao-1337, Error Map)
    ├─→ Wplace-Red-planet (pixelkat5, Search)
    └─→ Skirk Marble (Seris0, Tampermonkey)
        └─→ Marukyu Marble (this extension)
```

## 🤝 Contributing

Contributions are welcome! Please read our [Contributing Guidelines](./docs/CONTRIBUTING.md) first.

---

## 🙏 Credits

- **SwingTheVine** - [Blue Marble](https://github.com/SwingTheVine/Wplace-BlueMarble) (Original)
- **Hao-1337** - [Wplace-BM](https://github.com/Hao-1337/Wplace-BM) (Error Map)
- **pixelkat5** - [Wplace-Red-planet](https://github.com/pixelkat5/Wplace-Red-planet) (Search)
- **Seris0** - [Skirk Marble](https://github.com/Seris0/Wplace-SkirkMarble) (UI/Performance)

See [CREDITS.md](./CREDITS.md) for details.

---

## 📜 License

[Mozilla Public License 2.0](./LICENSE.txt) - See [NOTICE](./NOTICE) for copyright details.

---

## 📞 Support

- 🐛 [Report a Bug](https://github.com/lsy7851/Wplace-MarukyuMarble/issues/new?template=bug-report.md)
- 💡 [Request a Feature](https://github.com/lsy7851/Wplace-MarukyuMarble/issues/new?template=feature-request.md)

---

<div align="center">

**Made with ❤️ for the Wplace community**

[⬆ Back to Top](#top)

</div>
