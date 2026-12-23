# FluoForge project format

This document describes what a FluoForge project file contains, how the format is versioned, and the rule that keeps old projects opening: **a project saved by any released version since v0.1.0, or in one of the legacy formats from before the 0.1.0 reset, must open in every later version, look the same and export the same.**

The code is in `js/project.js` (reading and writing), `js/migrations/` (format changes) and `tests/compat/` (the fixtures that prove it).

## Contents

1. [The file](#1-the-file)
2. [manifest.json](#2-manifestjson)
3. [versions/: figure states](#3-versions-figure-states)
4. [Objects and their saved fields](#4-objects-and-their-saved-fields)
5. [sources/: original images](#5-sources-original-images)
6. [Format versions and migrations](#6-format-versions-and-migrations)
7. [Legacy formats](#7-legacy-formats)
8. [Projects from a newer version](#8-projects-from-a-newer-version)
9. [Format history](#9-format-history)
10. [Changing the format](#10-changing-the-format)
11. [The fixture library](#11-the-fixture-library)

## 1. The file

A project is a zip archive, stored without compression (the images inside are already compressed or raw), named `<project>.fluoforge`. Versions up to 0.1.2 named the same file `<project>.mfcproj.zip`.

```
manifest.json                 what the project contains (section 2)
versions/<version id>.json    one editable figure state per saved version (section 3)
sources/src-<sha256>.bin      one copy of every distinct original image, byte for byte (section 5)
```

Opening detects the content from its first bytes (zip, gzip or JSON), not from the file name, so every older name keeps working.

## 2. manifest.json

| Field | Meaning |
|---|---|
| `format` | Always `"FluoForge"`. |
| `version` | The container format: `3` since before 0.1.0. Versions 1 and 2 are the legacy formats (section 7). |
| `projectId` | A random UUID, kept across saves. Recovery drafts are filed under it. |
| `appVersion` | The FluoForge version that wrote the file, for information only (see section 8). |
| `savedAt` | Time of the save, in milliseconds since 1970. |
| `currentVersionId` | The version that opens by default. |
| `versions` | The saved versions, oldest first: `{ id, timestamp, updatedAt, name, parentVersionId, statePath }`. **Save Project** updates the current version; **Save As** adds a version whose `parentVersionId` is the version it started from. |
| `sources` | The original images: `{ id, path, name, type, format }`, where `format` is `"tiff"` or `"raster"` (PNG, JPEG, BMP). |

Any other field is kept unchanged when the project is saved again.

## 3. versions/: figure states

Each `versions/<id>.json` is one figure state. States hold no pixels: images refer to their source by id.

| Field | Meaning |
|---|---|
| `schema` | The state format (section 6). Currently `9`. |
| `documentOpen` | `false` only for an empty workspace. |
| `docProps` | The page: `name`, `width`, `height`, `unit` (`"px"`, `"mm"` (since schema 13), `"cm"` or `"in"`), `dpi` and `pages` (missing in projects from before multi-page figures, which have one page). Optional `checkDismissals` (since 0.1.12): figure check findings dismissed in this project, each `{ key, rule, severity, objects, message, note }`; absent means none. Optional `preferences` (since 0.1.14): the project's own values of preferences (Preferences → This project only), `{ key: value }`, overriding the global ones; absent means none, and keys a version does not know are kept. Optional `letterStyle` (since 0.1.29): the panel letters' style, `{ case: "upper" \| "lower", bold, sizePt, position: "top-left" \| "top-right" \| "bottom-left" \| "bottom-right", placement: "inside" \| "outside", offsetMm, color }`; absent or invalid values mean the defaults (upper, bold, 10 pt, top left, inside, 1 mm, white). Optional `journalPreset` (since 0.1.31): the journal preset the figure was made with in Create figure, a copy of its entry in `presets/journals.json` so the project does not depend on the file: `{ family, name, width, widthMm, minFontPt?, maxFontPt?, minDpi?, maxHeightMm?, heightMm?, formats?, source?, checked? }` (values the journal does not state are absent); the figure check uses its text and resolution limits. Absent means none (the default limits, 5–8 pt and 300 dpi). |
| `nextId` | The counter for new object ids. |
| `objects` | The objects, back to front (section 4). |

The same state is used for undo history and browser recovery drafts.

## 4. Objects and their saved fields

Every object is Fabric.js 5.1 JSON (`Object.toObject`: `type`, `left`, `top`, `width`, `height`, `scaleX`, `scaleY`, `angle`, `skewX`, `skewY`, `flipX`, `flipY`, `originX`, `originY`, `opacity`, `visible`, `fill`, `stroke`, `strokeWidth`, `strokeDashArray`, `strokeUniform` and the rest of Fabric's standard properties) plus FluoForge's own fields, all named `mfc…`. Positions are in page pixels at the document DPI; pages sit one below the other. Every top-level object has an `mfcId` and an `mfcType`.

Fields used by every type:

| Field | Meaning |
|---|---|
| `mfcId` | Unique id; links (insets, scale bars) refer to it. |
| `mfcType` | The kind of object (below). |
| `mfcLocked` | Layer lock: cannot be selected, edited or deleted. |
| `mfcPositionLocked` | Position lock: cannot be moved, resized or rotated. |
| `clipPath` | An object used as a clipping path (crop to shape), saved the same way, with `inverted` and `absolutePositioned`. |

### Image: `type: "image"`, `mfcType: "mfcImage"`

| Field | Meaning |
|---|---|
| `sourceId` | The source in `sources/`. |
| `mfcFileName` | The original file name. |
| `width`, `height`, `cropX`, `cropY` | The visible region, in working pixels. |
| `workingScale` | Working pixels per source pixel (below 1 for images over 2048 px, which are previewed at reduced size). |
| `mfcRawWidth`, `mfcRawHeight` | The source size in pixels. |
| `display.channels[]` | Per channel: `enabled`, `color`, `min`, `max` (display range in raw values), `name`; since schema 2 `gamma` (display gamma, 0.1 to 5, default 1) and `invert` (inverted display, default false); since schema 3 `lut`; since schema 10 `despeckle`. `color` is one of the 8 single colours (`grey`, `red`, `green`, `blue`, `cyan`, `magenta`, `yellow`, `orange`), since schema 3 also `viridis`, `cividis`, `magma`, `inferno`, `fire`, `grey-inverted`, or `file`. `lut` holds the 768 bytes (256 × R, G, B interleaved, base64) of a LUT read from the image file that matches none of the library; it is kept whichever `color` is shown, and used when `color` is `file`. `despeckle: true` (written only when on) shows and exports the channel through ImageJ's Process ▸ Noise ▸ Despeckle (a 3 × 3 median, edge pixels repeated), computed on a copy of the displayed plane; the raw data are never changed, and a channel without it is shown raw. |
| `display.brightness`, `display.contrast` | The tone curve on the composite (0 = none). |
| `display.alphaEnabled` | Keep PNG transparency. |
| `display.voxelSizeUm` | Pixel size in µm (null when unknown). |
| `display.zMode`, `zIndex`, `tIndex` | Stacks only: `"max"`, `"mean"` or `"slice"`, and the slice and frame shown. |
| `display.view3d` | Since schema 11, stacks only: the image is a 3D view of its stack, `{ mode: "max" \| "blend", rotation: [x, y, z, w], zoom, pan: [x, y], frame: [width, height] \| null, opacity, tIndex }`: maximum intensity or blending (front-to-back alpha compositing, `opacity` × the value normalised by the channel's display range, per slice thickness), seen through an orthographic camera. `rotation` is a unit quaternion (w ≥ 0) turning the stack about its centre into the view (x right, y down, depth away from the viewer; the identity is the plane as usual, slice 1 in front). `zoom` is view pixels per source pixel, or `null` to fit the whole stack in the frame. `pan` is in source pixels (positive moves the content right and down). `frame` is the view's size in pixels, `null` for the stack's plane size. `tIndex` is the time frame. Its planes are not saved: they are rendered again from the source's raw planes (each ray sampled where it crosses the planes of voxel centres across its main direction, bilinear in those planes), the depth scaled by the Z step (the image's `mfcZStepUm`, else the file's) over the pixel size (`voxelSizeUm`). Its `width` and `height` (and crop) are in the view's pixels. `zMode` and `zIndex` are kept, so an older version shows the stack's projection instead. Files saved by the first PI-T15 build, never released, hold `axis` and `angle` instead of `rotation`; they are read as the same rotation. `helpers` (since schema 16): `{ box: { show, color, width }, axes: { show, width }, grid: { show, color, width, spacing } }`, lines drawn over the view, never in its pixels (vector lines in SVG and PDF): a wireframe box around the stack, an X/Y/Z axes symbol in the panel's bottom-left corner (X red, Y green, Z blue) and a grid on the stack's bottom face (X by Z). `color` `#rrggbb`, `width` in points on the page (0.05 to 20), `spacing` in µm (`null`: automatic, 1, 2 or 5 × 10ⁿ µm, at most 10 squares; in pixels when the depth is not to scale). All off when absent. |
| `display.ortho` | Since schema 12, stacks only: the image is orthogonal views of its stack, `{ x, y, z, tIndex, thickness, crosshair: { show, color, width }, gap, gapColor, gapTransparent, zoom, center: [cx, cy, cz] }`. XY at slice `z` (top left), XZ at row `y` (below it) and YZ at column `x` (on its right), `gap` pixels apart, the depth `round(sizeZ × Z step ÷ pixel size)` px (1 px per slice when either is not set; at most 8192). `x`, `y` and `cx`, `cy` are source pixels from the top-left; `z`, `tIndex` and `cz` are 0-based slices and frames. `thickness` ≥ 1: the side views show the maximum over that many rows (XZ) or columns (YZ) centred on `y` and `x`. `zoom` ≥ 1 magnifies the three views about `center` (nearest voxel, never interpolated). The crosshair is drawn over the pixels (vector lines in SVG and PDF): `color` `#rrggbb`, `width` in points on the page. `gapColor` (since schema 14) `#rrggbb`: the colour of the gap and the empty bottom-right corner, drawn over the pixels (which stay 0) like the crosshair, vector rectangles in SVG and PDF; black when absent. `gapTransparent` (since schema 15) `true` or `false`: when `true`, nothing is drawn over the gap and the corner and the panel's picture is transparent there (an alpha of 0, in the exported picture too), so what is behind the panel shows; `gapColor` is kept for when it is turned off; `false` when absent. Its planes are not saved: they are cut again from the source's raw planes. Its `width` and `height` (and crop) are in the panel's pixels (`W + gap + D` by `H + gap + D`). `zMode` and `zIndex` are kept, so an older version shows the stack's projection instead. |
| `display.decoder` | Since schema 5, TIFF sources only: the TIFF decoder that made the channels, used again when the project opens. `1`: how every version up to 0.1.9 read a TIFF (no OME-XML; RGB pages give their first sample only; 16-bit samples read as unsigned; other bit depths read as 8- or 16-bit). `2` (0.1.10): OME-XML dimensions, names, colours and pixel size; RGB pages as three channels; float, signed and packed samples. `display.channels` lists the channels that decoder produces, so the two are never mixed. Missing means 1. |
| `filters` | Fabric image filters, when any. |
| `mfcIsInset`, `mfcInsetSourceId`, `mfcInsetContourId` | For an inset: it is a view of image `mfcInsetSourceId`, through outline `mfcInsetContourId`. |
| `mfcCompareGroup` | Since schema 4: the number of the comparison group the image belongs to (absent when none). The images of a group keep the same `min`, `max`, `color`, `lut` and `gamma` on each channel number; an edit to one is applied to all. A group may have diverged (after a paste); opening does not change it. |
| `mfcPreShapeCrop` | After **Crop to shape**: the frame before the crop, restored by **Remove shape crop**. |

### Vector panel: `type: "mfcVector"`, `mfcType: "mfcVector"` (since 0.1.39)

An SVG plot imported as a panel (P3-T10). Its `type` is not a Fabric class, so versions before 0.1.39 keep the object unchanged without drawing it (and say that some content may not display).

| Field | Meaning |
|---|---|
| `sourceId` | The SVG file in `sources/` (format `"svg"`), byte for byte as imported. |
| `mfcVectorSource` | The same source id, on the canvas object. |
| `mfcFileName` | The original file name. |
| `mfcVectorDpi` | Document pixels per inch the panel was drawn at: its whole drawing is the SVG's size on paper at this dpi. |
| `width`, `height`, `cropX`, `cropY` | The visible region of that drawing, in its pixels. |

A PDF page imported as vector (since 0.1.40, P3-T10a) is a vector panel like this one: its source is the page converted to SVG (format `"svg"`, named like the panel), and it also has `mfcConverted`, `{ from: "pdf", file, page, pages }`. Nothing else differs, so 0.1.39 opens it too (and keeps `mfcConverted`, as it keeps every `mfc` field).

An EMF or WMF (since 0.1.41, P3-T10b), or an EPS (since 0.1.42, P3-T10c, `from: "eps"`), is a vector panel the same way: its source is the file converted to SVG, named like the file, and `mfcConverted` is `{ from: "emf" | "wmf", file }`, with `missing` (a list of what could not be reproduced) when it was imported anyway.

A PDF page imported as an image (the fallback) is an ordinary image (above) of a PNG of the page; its `mfcRasterised` is `{ from: "pdf", file, page, pages, dpi }`.

### Inset outline: `type: "rect"`, `mfcType: "insetContour"`

| Field | Meaning |
|---|---|
| `mfcInsetSourceId`, `mfcInsetTargetId` | The image the outline is drawn on, and the inset it feeds. |
| `mfcCropX`, `mfcCropY`, `mfcCropW`, `mfcCropH` | The region, in source pixels. |
| `mfcRelX`, `mfcRelY`, `mfcRelW`, `mfcRelH` | The same region as fractions of the image (older form, still written). |

### Scale bar: `type: "group"`, `mfcType: "scalebar"`

| Field | Meaning |
|---|---|
| `mfcAttachedTo` | The image it measures. |
| `mfcLengthUm` | Length in µm. |
| `mfcCorner`, `mfcMarginPct` | Corner of the image (`"bottom-right"`, …) and margin in % of the image. |
| `objects` | The bar (`rect`) and its label (`text`), in group coordinates. |

### Text: `type: "textbox"`, `mfcType: "text"`

Fabric text fields (`text`, `styles` for per-character styling, `fontFamily`, `fontSize`, `fontWeight`, `fontStyle`, `underline`, `textAlign`, `fill`, `backgroundColor`) and:

| Field | Meaning |
|---|---|
| `mfcBoxHeight` | The box height, independent of the text. |
| `mfcVAlign` | `"top"`, `"middle"` or `"bottom"` inside the box. |
| `mfcBorderWidth`, `mfcBorderColor` | The box border. |

### Shape: `type: "rect" | "ellipse" | "path"`, `mfcType: "shape"`

| Field | Meaning |
|---|---|
| `mfcShapeKind` | `"rect"` (or absent), `"rounded"`, `"ellipse"`, `"line"`, `"block-arrow"`, `"triangle"`, `"star"`, `"stamp"` or `"path"`. A rounded box is a rect with `rx` and `ry`; a block arrow, a triangle and a star (since 1.0.8) are ordinary closed paths, which older versions draw the same. Projects from before editable paths say `"curve"` or `"polyline"`; they are converted to `"path"` when opened (`installPathControls`). |
| `path` | Fabric path commands (lines and paths). |
| `mfcPathNodes` | The editable nodes of a pen path: anchors with optional `handleIn`/`handleOut`. |
| `mfcPathClosed` | Closed path. |
| `mfcArrowStart`, `mfcArrowEnd` | Arrowheads of a pen path and, since schema 17, of a line: `"none"`, `"arrow"` (filled) or `"open"`. A line without heads has neither. |
| `mfcArrowSize` | Since schema 17: the size of the heads in % (50 to 400); absent means 100. |
| `mfcStarPoints`, `mfcStarInner` | A star's number of points and inner radius (% of the outer one), read when either is changed. |

### Calibration bar: `type: "group"`, `mfcType: "calibrationBar"` (schema 3)

| Field | Meaning |
|---|---|
| `mfcCalImageId`, `mfcCalChannel` | The image and the channel (index) it shows. |
| `mfcCalWidth`, `mfcCalHeight`, `mfcCalFontSize`, `mfcCalGap`, `mfcCalColor`, `mfcCalStrokeWidth` | The bar's size, the labels' size and distance, and the colour of the frame and labels. |
| `objects` | The gradient (an `image`, 1 × 256 px, the max at the top), the frame (`rect`) and the max and min labels (`text`). They are rebuilt from the channel whenever its display changes; when the image is gone, the bar keeps its last state. |

### Split-channel montage (Quick figure, schema 6)

A montage is not an object of its own: its panels are images and its column headers are text boxes, linked by these fields.

| Field | On | Meaning |
|---|---|---|
| `mfcMontageGroup` | panels and headers | The montage's id (a string such as `"mtg12"`), shared by every panel of one row and the headers above it. |
| `mfcMontageChannel` | panels and headers | The channel number the panel shows (or the header names); `-1` for the merge. |
| `mfcMontageColumn` | panels and headers | The column, from 0 on the left. Cropping a panel lays the row out again by column. |
| `mfcMontageGrey` | panels | The channel panels show their channel in grey (their `color` is `grey`); a LUT change on another panel does not reach them. |
| `mfcMontageGap` | panels | The gap between panels, in page pixels. |

Every panel is an ordinary image with its own `display` (which channels are on, and their settings). The channel panels use the same source (`sourceId`) as the merge, so the source is stored once. While editing, range, LUT, gamma and invert of a channel, brightness and contrast, and the crop are kept equal on every panel of a montage; this is not checked when a project opens.

### Layout grid: `type: "rect"`, `mfcType: "layoutGrid"` (schema 7)

An invisible rectangle under its panels, as large as the grid. Exports leave it out; the editor draws its cells as dashed guides.

| Field | Meaning |
|---|---|
| `mfcGrid` | The grid, in mm: `rows`, `cols`, `cellW`, `cellH` (one cell), `gutter` (between cells), `margin` (around them), `colBand` (height of the column label band above the cells, 0: none), `rowBand` (width of the row label band on their left, 0: none), `labelGap` (since schema 8: each band is one gutter away from the cells), `rowLabelTurn` (since schema 8: row labels are turned −90°, reading bottom to top, centred in their band) and `areas`. |
| `mfcGrid.areas[]` | `{ row, col, rowSpan, colSpan, panel, mode, base, last }`: the cells an area covers (from 0), the image it holds (`mfcId`, or null for an empty spanned area), `"fit"` or `"fill"`, and for fill the crop it starts from and the crop it last gave (`{ cropX, cropY, width, height }` in the image's preview pixels). Cells no area covers are empty. |

Its panels are ordinary images with `mfcGridId` (the grid's `mfcId`); the grid's `areas` decide which images are in it. Its labels are text boxes with `mfcGridId`, `mfcGridLabel` (`"col"` or `"row"`) and `mfcGridIndex` (the column or row, from 0). The grid's top-left corner is its position; panels and labels are placed from it whenever the grid changes.

### Panel letters (schema 9)

Not an object of their own: a lettered panel is an image with `mfcLetter`, `{ skip, text }` (`skip`: no letter, and it does not count; `text`: its own letter instead of the automatic one, keeping its place). Its letter is a text box with `mfcLetterFor`, the panel's `mfcId`. Letters are numbered A, B, C… (or a, b, c…, from `docProps.letterStyle`) in reading order over the whole figure, and recomputed while editing; a project opens with the letters it was saved with.

### Side labels (0.1.56, no schema change)

Not an object of their own: a side label is a text box with `mfcSideLabel`, made by the Legend panel's **Side labels** (channel names and a condition label against a row or a column of panels). The text box is complete in itself (text, colours, band or fill, border, angle, place), so a version that does not know the field shows it unchanged, as plain text.

| Field | Meaning |
|---|---|
| `kind` | `"name"`: the channel names of one panel; `"condition"`: one label for several panels. |
| `for` | A name: the panel's `mfcId`. A condition label: the `mfcId`s of its panels. |
| `side` | `"top"`, `"bottom"`, `"left"` or `"right"`: the side of the panels it is against, as long as that side (of all its panels together, for a condition label). |
| `turn` | `"up"` (−90°, reading bottom to top) or `"down"` (+90°, top to bottom), for the left and right sides. |
| `gap`, `size` | The space from the panels and the band's thickness, in document px. A condition label on the names' side also leaves room for their band and gap. |
| `band`, `text`, `custom` | Names only: `"black"`, `"white"` or `"none"`; the text last filled in from the channels; `true` once the user has edited the text, which is then kept. |
| `shortNames` | Names only, since 0.1.73: `true` when the label writes legend names ("Ch1-DAPI", 10 characters at most). Absent (labels made before 0.1.73): whole channel names, as they were. |
| `set` | Optional, since 0.1.89: an id shared by the labels of one kind made by the same Add labels. When one of them is made thicker or thinner, the others of its set take the same `size`. Pasted labels get a new id (shared with the labels pasted with them). Absent (labels made before 0.1.89): the label is resized on its own. |

While editing, a label is placed again from its panels whenever they change, and a name is filled again from its panel's channels until `custom`. A label whose panels are all gone is removed; a damaged `mfcSideLabel` is ignored and the text box stays as it is.

### Empty image frame: `type: "rect"`, `mfcType: "imageFrame"` (0.1.33, no schema change)

The place a [template](#templates-fftemplatejson) keeps for an image. A dashed rectangle of the image's place and size, with the image's `mfcId` and links (`mfcGridId`, `mfcLetter`, `mfcCompareGroup`, `mfcMontageGroup`…), but no source, crop, pixels or file name. Exports leave it out; the figure check lists it. When an image is dropped in, it becomes an image with the same `mfcId`.

| Field | Meaning |
|---|---|
| `mfcFrameDisplay` | Optional: the channel settings of the image it stood for, `{ channels: [{ name, enabled, color, lut?, min, max, gamma, invert, despeckle? }], brightness, contrast }`, offered again for channels of the same name. |
| `mfcFrameGroup` | Optional: frames of one group are filled together from one file. |
| `mfcFrameChannel`, `mfcFrameGrey` | Optional: the channel the frame shows (from 0; −1 for all, a merge), in grey. |
| `mfcFrameT`, `mfcFrameZ` | Optional: the frame's position in a time or Z strip (from 0); the group's frames are spread from the file's first plane to its last. |
| `mfcFrameInsetContour` | Optional: an inset frame, filled from this inset outline (`mfcId`) when the outline's image is dropped in. |

A grid label with `mfcFrameSeriesLabel` (`{ frame, word }`) is renamed "Frame 3" or "Slice 3" after the plane that frame shows. Versions before 0.1.33 open a figure with empty frames and show them as dashed rectangles, which they export.

### Group: `type: "group"`, `mfcType: "group"`

`objects` holds the children, saved the same way, in group coordinates. Children of a scale bar or a group may be plain Fabric objects without `mfcType`.

The page frames (`mfcIsPageBounds`), scale bar previews (`mfcIsPreview`) and pen helpers (`mfcIsPathHelper`, `mfcIsPathDraft`) only exist while editing and are not saved; `mfcGrabOffset` belongs to a drag in progress, not to an object.

### Workspaces (`.ffworkspace.json`)

Not a project: a panel layout of the interface, a JSON file with `format: "fluoforge-workspace"`, `version` (1), `name`, `appVersion`, `layout` (`left` and `right`: the ids of the panels kept open on each side, in order; `icons`; `leftWidth` and `rightWidth` in px) and `collapsed` (the ids of the folded panels). Panels and fields a version does not know are ignored when the workspace is used, and kept when it is exported again.

### Templates (`.fftemplate.json`)

Not a project: a JSON file with `format: "fluoforge-template"`, `version` (1), `name`, `appVersion`, `schema`, `docProps`, `nextId` and `objects`. Its objects are those of a figure state, with every image an empty frame. A template holds no image data: no images, sources, display settings or file names (opening one that does fails). It opens as a new, unsaved figure, migrated from its `schema` like a project.

## 5. sources/: original images

Every imported file is stored once, unchanged, as `sources/src-<sha256>.bin`, where `<sha256>` is the SHA-256 of its bytes. Opening a project checks every source against its name and refuses a damaged copy with a message naming the image. Images are never re-encoded: not when importing, saving, migrating, or converting a legacy project (whose embedded or archived image bytes become the source as they are).

## 6. Format versions and migrations

`state.schema` is the format version of a figure state. The container (`manifest.version`, section 2) has been `3` since before 0.1.0.

- **Every change to what a state means** (a new field that changes how something is drawn, a renamed field, a new object type) **bumps the schema and adds one migration** in `js/migrations/`, named `schema-<n>-to-<n+1>.js` and registered in `js/migrations/index.js`.
- **A migration is a pure function** on plain JSON: it takes a state of schema *n* and returns a new state of schema *n + 1*, without changing its input. It never touches Fabric, the page or the images, so it can be tested alone (`tests/migrations-regression.mjs`).
- **Opening runs the chain** from the file's schema up to the current one. So do restoring an older version from **Versions** and recovering a browser draft.
- **The first save of a migrated project keeps the original.** The version that was opened stays in `versions/` exactly as it was read, and the migrated figure is saved as a new version named "Updated by FluoForge x.y.z", whose parent is the original. The user can go back to it from **Versions**.
- **Migrations are never deleted or edited** once released. Deleting one makes `npm test` fail: the chain has a gap, and the fixtures that need it no longer open.

Schemas:

| Schema | Meaning |
|---|---|
| 0 | What the legacy loaders produce from a project in manifest version 1 or 2 (section 7). It is never written to a new file, except as the kept original of a converted legacy project. |
| 1 | The state format written from before 0.1.0 to 0.1.5. |
| 2 | 0.1.6: image channels also store `gamma` and `invert`. `schema-1-to-2.js` adds gamma 1 and invert false, which is how schema-1 figures were always drawn. |
| 3 | 0.1.7: the LUT library's names in `color`, a file's LUT in `lut`, and calibration bars. All additions, so `schema-2-to-3.js` only changes the number. |
| 4 | 0.1.9: images may carry `mfcCompareGroup` (comparison groups). An addition, so `schema-3-to-4.js` only changes the number. |
| 5 | 0.1.10: images record their TIFF decoder in `display.decoder`. `schema-4-to-5.js` sets `decoder: 1` on every image (also inside groups), which is how schema-4 figures were decoded, so they open exactly as before. |
| 6 | 0.1.25: split-channel montages (Quick figure): images and text boxes may carry the `mfcMontage…` fields (section 4). An addition, so `schema-5-to-6.js` only changes the number. |
| 7 | 0.1.26: the layout grid (section 4), a new object type, with `mfcGridId` on its panels and labels. An addition (the former one-shot grid saved no object), so `schema-6-to-7.js` only changes the number. |
| 8 | 0.1.28: a layout grid's `mfcGrid` has `labelGap` and `rowLabelTurn`. New grids have both `true`; `schema-7-to-8.js` writes `false` for both into every existing grid (also inside groups), which is how schema-7 grids were laid out, so they stay as they were. |
| 9 | 0.1.29: panel letters (section 4): `mfcLetter` on images, `mfcLetterFor` on text boxes and `docProps.letterStyle`. An addition, so `schema-8-to-9.js` only changes the number. |
| 10 | 0.1.58: an image channel may carry `despeckle: true` (ImageJ's Despeckle, applied to a copy for display and export). A channel without it is shown raw, which is how every schema-9 figure was drawn, so `schema-9-to-10.js` only changes the number. |
| 11 | 0.1.62: an image of a Z stack may carry `display.view3d`, a 3D view of the stack (PI-T15). A schema-10 figure has none, so `schema-10-to-11.js` only changes the number. |
| 12 | 0.1.80: an image of a Z stack may carry `display.ortho`, orthogonal views of the stack (P5-T11). A schema-11 figure has none, so `schema-11-to-12.js` only changes the number. |
| 13 | 0.1.82: `docProps.unit` may be `"mm"`, a page in millimetres (P5-T12a). Before, any unit other than `"px"`, `"cm"` and `"in"` was drawn as pixels (a figure made by a script with `"mm"`, as the fixture `v0.1.58-despeckle`), so `schema-12-to-13.js` sets such a unit to `"px"`, keeping the numbers: the page opens as it was drawn. |
| 14 | 0.1.90: `display.ortho` may carry `gapColor`, the colour of the gap and the empty corner of orthogonal views (P6-T7). Before, they were always black, so `schema-13-to-14.js` gives every orthogonal views panel `gapColor: "#000000"`: it opens as it was. |
| 15 | 0.1.92: `display.ortho` may carry `gapTransparent`, a transparent gap and corner for orthogonal views (P6-T7b). Before, they were always filled with `gapColor`, so `schema-14-to-15.js` gives every orthogonal views panel `gapTransparent: false`: it opens as it was. |
| 16 | The current state format, since 0.1.94: `display.view3d` may carry `helpers`, a wireframe box, an axes symbol and a floor grid drawn over 3D views (P6-T8). Before, 3D views had none, so `schema-15-to-16.js` gives every 3D view all three off: it opens as it was. |

## 7. Legacy formats

Projects saved by v0.18 and v0.19 (before the 0.1.0 reset) use **manifest version 2**: one JSON document holding `docProps`, `nextId` and `objects`, either as a plain `.mfcproj.json` file, gzip-compressed, or as `manifest.json` in a zip with the images in `images/`. Their objects carry the image data and settings directly: `fileBase64` (a `data:` URL) or `imageArchivePath`, `fileName`, `sourceFormat`, `channels`, `voxelSizeUm`, `brightness`, `contrast`, `alphaEnabled`; scale bars and groups keep their Fabric JSON in `fabricJSON`.

The legacy loader (`migrateLegacy` in `js/project.js`) stays forever. It stores each image as a source, rebuilds the objects as Fabric JSON and returns a schema-0 state; `schema-0-to-1.js` then recovers a v0.18 scale bar's length from its label and converts inset outlines given as fractions to source pixels.

v0.22 already wrote manifest version 3 with schema 1, the format FluoForge 0.1.0 kept.

## 8. Projects from a newer version

A project whose `manifest.version` or `schema` is higher than this version knows opens anyway:

- it loads every object it understands and shows "Saved by FluoForge v*x*; some content may not display";
- an object of a type it cannot draw is left off the canvas, and kept;
- when the project is saved, unknown manifest fields, unknown state and page fields, unknown fields on known objects, the objects it could not draw (in their place) and the higher format numbers are all written back unchanged. Undo, redo and recovery drafts keep them too;
- export refuses with a message naming the object rather than leave it out, because an export must reproduce the figure faithfully.

`appVersion` alone does not make a project "newer": versions from before the 0.1.0 reset were numbered 0.18 to 0.24, higher than today's 0.1.x, and any new kind of content bumps the schema anyway.

## 9. Format history

| Date | Version | Change |
|---|---|---|
| before 2026-11-17 | v0.18, v0.19 | Manifest version 2: JSON, gzip or zip with `images/` (section 7). Exact dates are in the history of the earlier repository, which is not part of this one. |
| before 2026-11-17 | by v0.22 | Manifest version 3 with `versions/`, `sources/` and states of schema 1. |
| 2026-12-22 | 1.0.8 | Schema 17: a line (`mfcShapeKind: "line"`) may carry arrowheads, `mfcArrowStart`, `mfcArrowEnd` and `mfcArrowSize` (`schema-16-to-17.js`: a line of an older state loses such fields, which were never drawn). 0.1.94 to 1.0.7 open such a project with "some content may not display" and draw the line without heads. |
| 2026-12-12 | 0.1.94 | Schema 16: `display.view3d` may carry `helpers` (`schema-15-to-16.js`, all off for older 3D views). 0.1.92 and 0.1.93 open such a project with "some content may not display" and draw the view without helpers. |
| 2026-12-11 | 0.1.92 | Schema 15: `display.ortho` may carry `gapTransparent` (`schema-14-to-15.js`, false for older orthogonal views). 0.1.90 and 0.1.91 open such a project with "some content may not display" and fill the gap and corner with `gapColor`; older versions draw them black. |
| 2026-12-10 | 0.1.90 | Schema 14: `display.ortho` may carry `gapColor` (`schema-13-to-14.js`, black for older orthogonal views). 0.1.5 to 0.1.89 open such a project with "some content may not display" and draw the gap and corner black. |
| 2026-12-10 | 0.1.89 | No schema change: a side label (`mfcSideLabel`) may carry `set`, an id shared by the labels of one kind made together, which share their band thickness when one is resized. Labels without it are resized on their own, so older projects open unchanged. Older versions ignore the field. |
| 2026-12-04 | 0.1.73 | No schema change: a side label of channel names (`mfcSideLabel`) and a channel auto-label (`mfcAutoLabel`, Annotate tool) may carry `shortNames: true`: they write legend names ("Ch1-DAPI", 10 characters at most) when filled again. Labels without it, made before 0.1.73, keep writing whole names, so older projects open unchanged. Older versions ignore the field and fill such a label with whole names. |
| 2026-12-07 | 0.1.82 | Schema 13: `docProps.unit` may be `"mm"` (`schema-12-to-13.js`). 0.1.5 to 0.1.81 open such a project with "some content may not display" and read its size as pixels (a page of 180 × 60 mm becomes 180 × 60 px): open it in 0.1.82 or later. |
| 2026-12-06 | 0.1.80 | Schema 12: an image of a Z stack may carry `display.ortho`, orthogonal views of its stack (`schema-11-to-12.js`). 0.1.5 to 0.1.79 open such a project with "some content may not display" and show the stack's maximum projection in the panel's place, without the crosshair. |
| 2026-12-01 | 0.1.62 | Schema 11: an image of a Z stack may carry `display.view3d`, a 3D view of its stack (`schema-10-to-11.js`). 0.1.5 to 0.1.61 open such a project with "some content may not display" and show the stack's maximum projection in the view's frame instead. |
| 2026-11-30 | 0.1.58 | Schema 10: an image channel may carry `despeckle: true` (`schema-9-to-10.js`). 0.1.5 to 0.1.57 open such a project with "some content may not display" and show the channel raw. |
| 2026-11-25 | 0.1.34 | No schema change: `docProps` may hold `guides` (`[{ axis: "v" \| "h", pos }]`, in document px: a vertical guide at x = pos on every page, a horizontal one at y = pos) and `layoutGuides` (`{ marginMm, columns }`: margin guides, and whether the journal preset's column guides show). Older versions open such a project unchanged and ignore them. |
| 2026-11-25 | 0.1.33 | No schema change: a figure may hold empty image frames (`imageFrame`, from a template), and grid labels may carry `mfcFrameSeriesLabel`. Older versions open such a figure and show the frames as dashed rectangles. Templates (`.fftemplate.json`) are a new, separate file. |
| 2026-11-17 | 0.1.0 | Repository restarted; format 3, schema 1 unchanged. Files named `.mfcproj.zip`. |
| 2026-11-18 | 0.1.3 | New projects are named `.fluoforge`. The content is unchanged. |
| 2026-11-21 | 0.1.14 | No schema change: `docProps` may hold `preferences`, the project's own preference values. Older versions open such a project unchanged and ignore them; their Document properties *Apply* drops them. |
| 2026-11-21 | 0.1.12 | No schema change: `docProps` may hold `checkDismissals`, an optional list of dismissed figure check findings with their notes. Older versions open such a project unchanged; their Document properties *Apply* drops the list. |
| 2026-11-20 | 0.1.10 | Schema 5: images record the TIFF decoder that made their channels (`display.decoder`, `schema-4-to-5.js`); new imports use decoder 2 (OME-TIFF, RGB, float, signed and packed samples). 0.1.5 to 0.1.9 open such a project with "some content may not display" and decode with their own reader: images that decoder 2 reads differently (RGB, OME-TIFF stacks, float, signed or packed samples) show only the settings of the channels that reader finds. |
| 2026-11-20 | 0.1.9 | Schema 4: images may carry `mfcCompareGroup`, the comparison group whose range, LUT and gamma they share (`schema-3-to-4.js`). 0.1.5 to 0.1.8 open such a project with "some content may not display" and show it unchanged, but do not link edits. |
| 2026-11-19 | 0.1.7 | Schema 3: channel colours may name any LUT of the library or `file`, with a file's own LUT kept in `lut`; new object type `calibrationBar` (`schema-2-to-3.js`). 0.1.5 and 0.1.6 open such a project with "some content may not display": a channel in a new LUT is shown in grey, and the bar keeps its last colours and labels. |
| 2026-11-19 | 0.1.6 | Schema 2: each image channel stores a display `gamma` and an `invert` flag (`schema-1-to-2.js`). 0.1.5 opens such a project with "some content may not display"; 0.1.0 to 0.1.4 do not check the schema and open it without a notice. All of them ignore gamma and invert. |
| 2026-11-18 | 0.1.5 | No change to what is written. Schema 0 is defined for the legacy loaders' output and migrated by `schema-0-to-1.js`; sources are checked against their SHA-256 when opened; the first save of a migrated project keeps its original version; projects from a newer format open and keep what they do not understand. |

## 10. Changing the format

A pull request that changes `serializeObject`, `restoreObject` or `captureState` in `js/project.js` must either add a migration or explain in its description why none is needed. `tests/compat/format-lock.json` holds a hash of each of these functions, and `npm test` fails when one changes until the lock is recorded again.

To change the format:

1. Bump `CURRENT_SCHEMA` in `js/migrations/index.js` and `SCHEMA` in `js/project.js`.
2. Add `js/migrations/schema-<n>-to-<n+1>.js`, register it in `js/migrations/index.js`, and test it alone in `tests/migrations-regression.mjs`.
3. Add a row to the history table above.
4. Run `node tests/migrations-regression.mjs --update-lock`.
5. Run `npm test`: every fixture must still open and export the same.

If the functions changed without a format change (a refactor, a bug fix that writes the same JSON), run step 4 only and say why in the pull request.

## 11. The fixture library

`tests/compat/` holds one folder per fixture, listed in `tests/compat/index.json`:

```
tests/compat/<name>/project.fluoforge (or .mfcproj.zip, .mfcproj.json, .mfcproj.json.gz)
tests/compat/<name>/expected.json     object count, types, positions, sizes, channel settings, text…
tests/compat/<name>/export.svg        the SVG export of page 1
```

- **Releases** (`v0.1.0`, `v0.1.1`, …): the reference figure (`tests/reference-figure.js`), built and saved **by that release**, with its `expected.json` and SVG export recorded by that release too. `npm run compat-fixture -- --ref=<tag or commit>` checks the release out into a temporary folder, runs it headless and writes the folder. v0.1.2 to v0.1.4 have no git tag; their fixtures were built from their release commits (`8830445`, `48f86e3`, `e4790e0`). v0.1.0 loaded its libraries from CDNs; its script tags are pointed at the vendored copies, which are byte-identical.
- **Legacy formats**: `legacy-v0.22` (saved by v0.22), `legacy-v0.18-zip` and the three `legacy-format2-*` files (the synthetic old-format projects of `tests/v024-regression.js` and `tests/project-export-regression.js`, written to files). No version of this repository saved them, so their `expected.json` and `export.svg` were recorded by 0.1.5 and checked against 0.1.4, which opened all five identically.
- **Features** (`kind: "feature"`): a project made to keep a newer kind of object opening in every later version, which the reference figure (shared by all releases) cannot hold. `v0.1.39-vector-panel` has a cropped, scaled vector panel (an SVG plot, P3-T10): saved as an object of type `mfcVector` with its `sourceId` (the SVG file, stored in `sources/` like an image), crop and `mfcVectorDpi`; versions before 0.1.39 keep such an object without drawing it. `v0.1.40-pdf-vector-panel` has one converted from a PDF page (P3-T10a): its source is the page as SVG, with a clip, a dash, transparency, Helvetica text and a Symbol glyph drawn as an outline, and the panel carries `mfcConverted`. Built with `node tests/make-compat-fixture.mjs --ref=worktree --open=<project file> --name=<dir>`.
- **Each new release adds its own fixture before it ships**: after `npm run release -- <version>`, run `npm run compat-fixture -- --ref=worktree` and add the folder to `index.json`. `npm test` fails while a release in `CHANGELOG.md`, or the current version, has no fixture.

The `compat-regression` suite opens every fixture and checks that it matches its `expected.json`, that its SVG export matches `export.svg` (structurally, numbers within 0.02 px, embedded images by pixels), that saving copies its sources byte for byte, that a migrated project keeps its original version, and that the saved file reopens identically. It runs in `npm test`, so in CI on every push and pull request.
