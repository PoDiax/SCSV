# Steam Collection Size Viewer (SCSV)

[![Version](https://img.shields.io/badge/version-v1.3.0-blue.svg)](https://github.com/PoDiax/SCSV/releases)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](https://github.com/PoDiax/SCSV/blob/main/LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/PoDiax/SCSV/ci.yml?branch=main&label=CI)](https://github.com/PoDiax/SCSV/actions/workflows/ci.yml)
[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/cdcfacnigofkflfapbbbpjjipgipnoma?label=Chrome%20Web%20Store&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/cdcfacnigofkflfapbbbpjjipgipnoma)
[![Firefox Add-ons](https://img.shields.io/amo/v/steam-collection-size-viewer?label=Firefox%20Add-ons&logo=firefox&logoColor=white)](https://addons.mozilla.org/en-US/firefox/addon/steam-collection-size-viewer/)
[![Languages](https://img.shields.io/badge/languages-29-brightgreen.svg)](#features-v130)

![SCSV Logo](https://github.com/PoDiax/SCSV/blob/main/icon.png?raw=true)

**Steam Collection Size Viewer** is a browser extension for **Chrome** and **Firefox** that shows the total size of Steam Workshop collections, sorts items by size, and helps you organize addons across your collections without leaving the Workshop.

## Installation

- **Chrome**: [Chrome Web Store](https://chromewebstore.google.com/detail/cdcfacnigofkflfapbbbpjjipgipnoma)
- **Firefox**: [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/steam-collection-size-viewer/)

## Screenshots

### Workshop Highlighting & Collection Manager
![Workshop highlighting and Add to Collection modal](screenshots/pdxfab-workshop-page-1280x800.png)

### Dim Collected Items in Search
![Dimming collected items in Steam Workshop search](screenshots/pdxfab-workshop-page-dim-1280x800.png)

### Extension Popup
![SCSV popup overview, settings, and largest items](screenshots/pdxfab-popup-1280x800.png)

## Features (v1.3.0)

- **Cache-First Collection & Item Sizes**: Totals any Steam Workshop collection using decimal Steam units (`MB` / `GB`). Collection results are cached for 48 hours so repeat visits load immediately, and you can choose between auto-calculating on page load or clicking to calculate.
- **Click-to-Copy Size Badges**: Displays each item's size in either the **Left** or **Inside** position on collection cards. Badges fade cleanly while scrolling and copy the size to your clipboard on click.
- **Size Sorting & My Workshop**: Sort items inside collections by size (`none`, `desc`, `asc`). `MyWorkshopAnalyzer` also brings size display and sorting to your own Steam Workshop item pages.
- **Collection Manager Modal**: Click **+ Add** on any Workshop item card to open a native `<dialog>` modal and add or remove that item across your collections without navigating away.
- **Workshop Highlighting & Search Dimming**: `WorkshopHighlighter` marks items already in your collections in green with an `In Collections:` badge. Optionally dim collected cards in Workshop search results (undimming on hover) so uncollected addons stand out.
- **Background Sync**: Refreshes your collection cache using browser `alarms` with a 24-hour auto-sync throttle, or on demand via **Sync Collections Cache** in the popup.
- **Popup Overview & Largest Items**: Inspect all your collections and their sizes at a glance, browse your **Largest Items** with a **Checked** / **Owned** toggle, clear your liked addons cache, and configure display options (`MB`/`GB`, `Left`/`Inside` badge position, dimming, auto-calculate, animation delays).
- **Like All**: Like every item in a collection in one action.
- **29 Locales**: Translated across 29 languages (`public/_locales`).

## Usage

1. Open any Steam Workshop collection page and click **Calculate Size** (or turn on **Auto-calculate sizes** in the popup).
2. Click any item's size badge to copy its size, or use the size sort controls to find the biggest addons.
3. Browse the Steam Workshop as usual to see which items are already in your collections, dim collected cards, or click **+ Add** to organize items on the spot.
4. Open the SCSV toolbar popup to view your collection sizes, check your largest items, trigger a manual sync, or adjust settings.

## Development & Building from Source

### Prerequisites

- **Node.js** v18.0.0 or higher
- **npm** v8.0.0 or higher

### Setup

```bash
git clone https://github.com/PoDiax/SCSV.git
cd SCSV
npm install
```

### Scripts

```bash
# Run dev builds for both Chrome and Firefox
npm run dev
npm run dev:chrome
npm run dev:firefox

# Build production bundles (dist/chrome and dist/firefox)
npm run build
npm run build:chrome
npm run build:firefox

# Run tests, typechecking, linting, and formatting
npm run test
npm run typecheck
npm run lint
npm run format
```

### Loading the Built Extension

- **Chrome**: Open `chrome://extensions/`, enable **Developer mode**, click **Load unpacked**, and select `dist/chrome`.
- **Firefox**: Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and select `dist/firefox/manifest.json`.

## Contributing & Issues

Pull requests are welcome. If you run into a bug or have a suggestion, please [open an issue](https://github.com/PoDiax/SCSV/issues).

## License

Source code is licensed under the [GNU Affero General Public License v3.0 (AGPL-3.0)](https://github.com/PoDiax/SCSV/blob/main/LICENSE). Logos, icons, and screenshots are **All Rights Reserved** — see the **Assets & Branding Exception** in [LICENSE](https://github.com/PoDiax/SCSV/blob/main/LICENSE) for fork and redistribution requirements.
