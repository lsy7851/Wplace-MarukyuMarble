# Building from Source

## Prerequisites

- [Node.js](https://nodejs.org/)
- [pnpm](https://pnpm.io/)

## Development Build

1. **Clone the repository**
   ```bash
   git clone https://github.com/lsy7851/Wplace-MarukyuMarble.git
   cd Wplace-MarukyuMarble
   ```

2. **Install dependencies**
   ```bash
   pnpm install
   ```

3. **Run development build**
   ```bash
   pnpm dev
   ```

4. **Load in Chrome**
   - Open `chrome://extensions/`
   - Enable "Developer mode"
   - Click "Load unpacked"
   - Select `.output/chrome-mv3/` directory

## Production Build

```bash
pnpm build
```

Output will be in `.output/chrome-mv3/`.

## Firefox

```bash
pnpm dev:firefox      # Development
pnpm build:firefox    # Production
```

## Browser regression tests

Use Node 22 and install the development dependencies with `pnpm install --frozen-lockfile`.
Install the matching test browser once with `pnpm exec playwright install chromium`.
Run `pnpm test` to build the Chrome extension and test it in disposable Chromium profiles.

Tests serve local HTML and PNG fixtures, block external requests and exercise the extension through
its actual UI and intercepted tile responses. They require no Wplace account. For a focused rerun
after building, use `node --test tests/tiles.test.mjs`.
