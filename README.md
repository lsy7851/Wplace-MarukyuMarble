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
2. Select the pixel where the **top left** of the template should go. Click **Detect** or enter the two tile numbers (0–2047) and the two pixel offsets (0–999). Each tile is 1000 × 1000 pixels.
3. Choose **Upload Template**, select a PNG, JPEG, WebP, GIF or BMP image and click **Create**. For an image with the same name and pixel count, you can confirm replacement or cancel to keep the original.
4. Open **Manage** to rename, enable, disable, visit, export or delete a template. **Export All** saves the library as one JSON file.

**Back up your work.** Images and their metadata live in the current browser’s IndexedDB on the Wplace site.
Export them before clearing site data, resetting the extension or moving to a new profile or device.
Settings and favorites use the browser’s extension sync storage.

## Moving from Skirk

- **Templates** — Export JSON from Skirk, then choose **Import Templates** and drop the file or select it. If a site backup exists, **Import local Skirk backup** can copy it directly. Imports add copies, so use one route per library.
- **Settings** — Open **Settings → Skirk Marble settings**, choose the groups to copy and confirm. This replaces the selected saved preferences. Discard or apply any pending edits first.
- **Favorites** — Open **⭐ Favorites** and choose **Import Skirk favorites** when offered. Existing places are matched by coordinates.

Local import options depend on data saved by Skirk on the same Wplace site and browser profile.
The source data stays unchanged. For templates stored only in Tampermonkey, use Skirk’s JSON export.

## Working on the map

| Goal | What to use |
| --- | --- |
| Focus on a few colors | Open **Color Filter**, search or sort the grid or list, and pin **Color Toggle** to keep a compact list on screen. The main color menu can be resized. |
| Highlight a color | Enable **Enhanced** on a color or hold **X** while clicking a Wplace swatch. Adjust the crosshair color, opacity, corner borders and radius in **Settings**. |
| Measure progress | Toggle inclusion in the progress calculation separately from visibility. Save exclusions with **Apply Colors** or **Update Stats**. Choose whether wrong colors count as painted. |
| Find mistakes | **Error Map** marks correct pixels green and wrong pixels red. Open **Wrong Pixels** or **Missing Pixels** to jump to a reported pixel. |
| Follow a template | When one enabled template is in view, smart detection focuses statistics and screenshots on it. Visit its tiles to collect observations. Use the mini tracker or top progress bar. |
| Hold the current view | **Pause** reuses recently processed tiles. **Resume** refreshes the paint layer. **Screenshot** downloads a fresh PNG of the board under the template without the overlay. |
| Choose a renderer | Open **Settings → Template Rendering → Independent renderer**. Choose **Canvas 2D (A)** for a quick first view of simple templates or **WebGL 2 (C)** to reduce memory use and speed up effect updates across many tiles. Select **Apply Settings**. |
| Limit independent tiles | **Automatic** keeps up to 12 visible template tiles separate from the board and draws extra tiles into local copies of the board. Enter a limit from 1 to 20 or choose a fixed mode, then select **Apply Settings**. |
| Save a place | Open **⭐ Favorites**. Choose **Save current view** for the map center or **Selected pixel** for the last pixel you clicked. Both save the zoom level. Give the location a name and choose **Save to Favorites**. |
| Add a shared location | Choose **Link or coordinates**. Paste a Wplace link, or enter latitude, longitude and an optional zoom level. |
| Return to a place | Filter **Saved** by name or address and click a favorite to open it. Use the pencil to rename it. Choose **FlyTo** or **OpenURL** in **Settings → Navigation Method**. |
| Adjust the panel | Click the title icon to minimize or expand. Use Settings to adjust drag mode, mobile layout, information fields, tracker visibility, caching and diagnostics. |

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
