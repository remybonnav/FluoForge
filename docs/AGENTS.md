# Driving FluoForge from a coding agent

This guide is for **using** FluoForge from an agent working in a terminal or a browser (Claude Code, Codex, Antigravity and the like): building a figure and exporting it without guessing at the interface. To work **on** FluoForge's code, read [CONTRIBUTING.md](../CONTRIBUTING.md) instead.

There are two ways in:

- **The command line** (`tools/fluoforge-cli.mjs`): write a figure script (JSON), run one command, get SVG, PDF, TIFF or PNG files. The easiest way for an agent with a shell.
- **The automation API** (`window.FluoForge`) in the page, for an agent that drives a browser itself (Playwright, Chrome DevTools tools).

Both do exactly what the interface does, through the same code: a figure made this way is the figure made by hand, and its exports are byte for byte those of the Export dialog.

## Contents

1. [Privacy](#1-privacy)
2. [The command line](#2-the-command-line)
3. [A worked example](#3-a-worked-example)
4. [The figure script](#4-the-figure-script)
5. [The automation API](#5-the-automation-api)
6. [Driving the interface directly](#6-driving-the-interface-directly)

## 1. Privacy

- Nothing leaves the computer. The app is a static page; images are never sent anywhere.
- The app opens no port and accepts no remote control. `window.FluoForge` is an object in the page, reachable only by code already running in that page.
- The command line serves this copy of the app on `127.0.0.1` (a random port) to its own headless browser, only the files the app publishes, and only while it runs. It reads only the figure script and the files its steps name, and writes only inside its output folder.

## 2. The command line

Requirements: Node.js 18 or later and the repository's development dependencies (`npm install` in the FluoForge folder; Playwright and its browsers come with them).

```sh
node tools/fluoforge-cli.mjs figure.json --out out
```

| Option | What it does |
|---|---|
| `--out <dir>` | Where the exports are written (created if needed). Default: the current folder. |
| `--browser chromium` or `firefox` | The headless browser (default Chromium). |
| `--summary` | Adds the figure's summary (every object, its id and box) to the report. |
| `--commands` | Lists the commands `run` takes, as JSON, and exits. |
| `--help` | The usage. |

Paths in the script are relative to the **current folder**. On success the command prints a JSON report and exits with 0:

```json
{ "ok": true, "files": ["out/figure.svg"], "steps": [{ "step": 1, "do": "newFigure", "result": { "name": "…" } }] }
```

On an error it prints the step and the reason on stderr, `{ "ok": false, "error": "…" }` on stdout, and exits with 1. The reason is the one the interface would show, for example `Step 4 (scaleBar): cells.tif has no pixel size, so a scale bar cannot be measured: set it in the Channels panel (Pixel size), or import a file that has it.`

## 3. A worked example

A quick figure of the bundled sample image (three channels and their merge), with a 10 µm scale bar on the merge and panel letters, exported as SVG, PDF and TIFF. Save this as `figure.json` in the FluoForge folder:

```json
{
  "fluoforge": 1,
  "steps": [
    { "do": "newFigure", "name": "Example figure", "width": 18, "height": 5, "unit": "cm", "dpi": 300 },
    { "do": "importFile", "file": "assets/sample/fluoforge-sample-cells.tif", "as": "cells" },
    { "do": "quickFigure", "images": ["@cells"], "gapMm": 1, "as": "row" },
    { "do": "scaleBar", "image": "@row.panels.-1", "lengthUm": 10, "corner": "bottom-right" },
    { "do": "letters", "panels": "@row.panels" },
    { "do": "export", "format": "svg", "to": "example.svg" },
    { "do": "export", "format": "pdf", "to": "example.pdf" },
    { "do": "export", "format": "tiff", "to": "example.tiff" }
  ]
}
```

Then, from the FluoForge folder:

```sh
node tools/fluoforge-cli.mjs figure.json --out out
```

It writes `out/example.svg`, `out/example.pdf` and `out/example.tiff`, the same files as making that figure by hand (File ▸ New figure, Import, Image ▸ Quick figure, the Scale bar tool's Place at corner, Arrange ▸ Panel letters, Export). The test suite runs this example as written (`tests/cli.mjs`).

## 4. The figure script

```json
{ "fluoforge": 1, "steps": [ { "do": "<call>", "…": "its arguments", "as": "<name>" } ] }
```

- `"fluoforge": 1` is the format's version.
- Each step makes one call (below). `"as"` names what it gives, for later steps.
- `"@name"` stands for what step `name` gave; `"@name.panels.0"` for a part of it, `"@name.panels.-1"` for the last.

| `do` | Arguments | Gives |
|---|---|---|
| `newFigure` | `name`, `width`, `height`, `unit` (`mm`, `cm`, `in` or `px`), `dpi`, `pages` | the figure's settings |
| `importFile` | `file` (a path), `name` (optional: the file name the app sees) | the new object's id (a list when several, as for a PDF) |
| `quickFigure` | `images` (ids); optional `channels` and `merges` (channel numbers from 0), `grey`, `mergeFirst`, `gapMm` | `{ montages, panels, headers }`; `panels` left to right, the merge last unless `mergeFirst` |
| `scaleBar` | `image`; optional `lengthUm`, `thicknessPt`, `color`, `label`, `labelSizePt`, `labelGapPt`, `corner` (`top-left`, `top-right`, `bottom-left`, `bottom-right`), `marginPct` | the bar's id |
| `letters` | `panels` (ids, or a grid's id); optional `style`: `case` (`upper`, `lower`), `bold`, `sizePt`, `position`, `placement`, `offsetMm`, `color` | the letters' ids |
| `set` | `id`, then any of `left`, `top` (its top-left corner, document px), `scaleX`, `scaleY`, `angle`, `opacity`; for text `text`, `fontSize`, `fill`, `fontFamily`, `fontWeight`, `fontStyle`, `textAlign` | the id |
| `setChannel` | `id`, `channel` (from 0), then any of `enabled`, `min`, `max`, `gamma`, `invert`, `color` (a LUT name: `red`, `green`, `blue`, `magenta`, `cyan`, `yellow`, `grey`…) | the id |
| `select` | `ids` (an empty list clears it) | the ids |
| `run` | `command`: a command id from `--commands` | `{ id, label, dialog }` |
| `export` | `format` (`svg`, `pdf`, `tiff`, `png`), `to` (a file name in the output folder; leave it out for several pages), optional `pages` (from 0), `dpi`, `transparent`, `compression` (`deflate`, `lzw`, `none`), `includeReport` | the paths written |
| `save` | `to` (optional), `name` | the project file written (`.fluoforge`) |
| `summary` | `to` (optional: also write it as JSON) | the figure's summary |

A setting left out takes the interface's current value or default: the quick figure the dialog's (the channels shown, one merge of all of them), the scale bar the Scale bar panel's (50 µm, white, labelled, bottom right, 5 % margin).

## 5. The automation API

In the page, `window.FluoForge` (`apiVersion: 1`). Every call returns a promise, resolved once the figure is drawn. A call that cannot be done rejects with an `Error` (`name: "FluoForgeError"`) whose message is the reason the interface would show. Each call that changes the figure is one History step (or the steps the interface records for it), so Undo works as after doing it by hand.

| Call | What it does |
|---|---|
| `commands()` | Every command of the menus, the palette and the shortcuts: `[{ id, label, category, keys, title, available }]`. |
| `run(id)` | Runs a command as its menu item does. A command that opens a dialog opens it (`dialog` says which); the calls below need none. |
| `newFigure({ name, width, height, unit, dpi, pages })` | A new figure, as File ▸ New figure. |
| `importFile(bytes, name)` | Imports a file from its bytes (`Uint8Array`, `ArrayBuffer`, `Blob` or base64 text); `name` gives its format. Returns the new objects. |
| `summary()` | The figure as JSON: `figure` (name, unit, size, dpi, pages), `selection`, and `objects`: each one's `id`, `kind` (`image`, `vector`, `text`, `letter`, `scaleBar`, `grid`, `shape`, `path`…), `page` (from 0; −1 off the pages), `box` (document px), and for images the file, size, pixel size, channels (`index`, `name`, `enabled`, `color`, `min`, `max`, `gamma`, `invert`), Z and T. |
| `select(ids)` | Selects these objects. |
| `set(id, props)` | Moves, scales, turns an object or changes a text (the properties of `set` above). |
| `setChannel(id, index, props)` | One channel's settings, through the Channels panel's own fields. |
| `quickFigure(ids, options)` | Image ▸ Quick figure. |
| `scaleBar(options)` | The Scale bar tool's Place at corner. |
| `letters(ids, style)` | Panel letters. |
| `export(options)` | The Export dialog's export: `[{ name, type, size, bytes }]` (`base64` instead of `bytes` with `encoding: "base64"`). |
| `save(options)` | The project file, as Save as writes it. |
| `waitIdle()` | Waits until every image is drawn (after changes made outside the API). |

```js
const F = window.FluoForge;
await F.newFigure({ name: 'Example figure', width: 18, height: 5, unit: 'cm', dpi: 300 });
const [cells] = await F.importFile(await (await fetch('assets/sample/fluoforge-sample-cells.tif')).arrayBuffer(), 'fluoforge-sample-cells.tif');
const row = await F.quickFigure([cells.id], { gapMm: 1 });
await F.scaleBar({ image: row.panels.at(-1), lengthUm: 10, corner: 'bottom-right' });
await F.letters(row.panels);
const [svg] = await F.export({ format: 'svg' });
```

## 6. Driving the interface directly

An agent that clicks through the interface (Playwright, Chrome DevTools tools) can rely on these, which stay the same from one version to the next:

- **Commands** have stable ids (`commands()`, or the `data-action` attribute of every menu item: `file.new`, `file.import`, `image.quick-figure`, `arrange.letters`, `export.dialog`…). **Ctrl+K** opens the command palette, which finds any command by its name.
- **Buttons and fields** have stable `id`s: `btn-new-document`, `btn-import` (then the file input `#file-input`), `btn-quick-figure`, `btn-letters`, `btn-export` and `export-dialog`, the tools `tool-select`, `tool-scalebar`, `tool-text`… (the rail's buttons are `tool-<name>`), the Scale bar panel's `sb-ref-image`, `sb-length`, `sb-corner`, `sb-place-corner`.
- **Accessible names:** every control has a name and a title saying what it does; toolbars, menus, tabs and dialogs have their roles, and the keyboard reaches everything (the manual's [keyboard shortcuts](MANUAL.md#21-keyboard-shortcuts)). Locating controls by role and name (`getByRole('button', { name: 'Export' })`) works.
- **The figure** is a canvas: to read what is on it, use `window.FluoForge.summary()` rather than pixels.
- Open the app with `?test=<anything>` in the address for a session of its own: no offline copy is installed and its recovery storage is kept apart.
