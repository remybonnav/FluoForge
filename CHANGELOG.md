# Changelog

Each release lists what changed for users first, then development changes. New notes go under "Unreleased"; `npm run release -- <version>` dates them (see [CONTRIBUTING.md](CONTRIBUTING.md#releasing)).

## Unreleased

## v1.0.12 (2026-12-23)

- **Workspaces: panel layouts saved under a name.** Before, there was only one layout.
  - **The Workspace list in the View menu** switches between them, as does the command palette. **(changed)** shows that panels were moved since; the saved workspace stays as it was.
  - **Save workspace as…** keeps where the panels are, their order, the widths and which are folded; not the theme.
  - **Manage workspaces…** renames, deletes, exports and imports them (`.ffworkspace.json` files).
  - **Default** is built in. **Reset panel layout** now also unfolds the panels, so both always give the same layout.
- Development: new `js/ui/workspaces.js`; new `js/ui/dialog-parts.js`, shared with the template dialogs; `cleanLayout` and `applyPanelLayout` (`js/ui/dock.js`); `unregisterAction` (`js/core/actions.js`); new suite `workspaces-regression`.

## v1.0.11 (2026-12-23)

- **Templates: as files, or in this browser.** Before, **Save as template…** put a file in the Downloads folder without saying where, so it was hard to find again.
  - **Save as a file…** asks where to save it (Chrome and Edge), and the message gives the file's name and place. Other browsers still download it.
  - **Save in this browser** keeps it in **My templates**, the first list of **New from template…**. Each one has a preview, **Save as a file…**, **Rename** and **Delete** (which asks first). Saving a name that is already there asks before replacing it.
  - **Both dialogs warn** that clearing the browser's site data deletes the templates kept in it: save them as files to keep them.
  - The buttons of both dialogs stay in sight while the rest scrolls.
- Development: new `js/ui/template-store.js` (My templates, in an IndexedDB database of its own); `saveTemplateFile` (`js/ui/templates.js`), and `saveAsTemplate` is now asynchronous; new suite `template-store-regression`.

## v1.0.10 (2026-12-23)

- **Draw several shapes in a row.** Before, the Select tool came back after each shape, and an icon chosen then in the Shape panel drew nothing.
  - **The Shape tool stays on:** draw, choose another icon if you want, and draw again. The last shape stays selected, so its size and style can be changed in between.
  - **An object under the mouse is selected instead**, and can be moved in the same drag. Images, plots, empty frames and layout grids are still drawn over. An unfilled shape or path is selected by its outline, so an arrow can be drawn inside a frame. The pointer is a cross where a press draws.
  - **`Esc` or `V`** goes back to the Select tool, for example to select an image. `Esc` while dragging drops the shape.
  - With the Select tool, an icon of the Shape panel brings the Shape tool back.
- Development: new `js/tools/shape-target.js` (what a press with the Shape tool reaches); `chooseShapeKind` and `handleShapeKey` (`js/tools/shape.js`); more checks in `shape-tools-regression`.

## v1.0.9 (2026-12-23)

- **Annotate panel: icons for the marks.** Before, a **Click places** list, which did not show what each mark looks like.
  - **Nine icons** choose what to place: **Filled arrow**, **Open arrow**, **Arrowhead only**, **Asterisk**, **Dot marker**, **Triangle marker**, **Star marker**, **ROI box** and **ROI ellipse**. The tooltip gives the name and says whether to click or drag; ← and → move between the icons.
  - The marks themselves, their colour and their size are unchanged.
- Development: `setAnnotatePlace` (`js/tools/annotate.js`); `#annotate-place` stays as a hidden field in step with the icons, for scripts that set it; `annotate-regression` chooses the marks with the icons.

## v1.0.8 (2026-12-22)

- **Shape panel: icons, arrows and new shapes.** Before, three text buttons: Box, Ellipse and Line.
  - **Nine icons** choose what to draw: **Box**, **Rounded box**, **Ellipse**, **Line**, **Arrow**, **Double arrow**, **Block arrow**, **Triangle** and **Star**. Each draws by dragging, or by a click at a default size; ← and → move between the icons.
  - **Arrowheads** for lines: **Start** and **End** (none, filled or open) and **Size** (50 to 400 %), on the selected lines and the next one drawn. An arrow keeps the two end handles, Length and Angle of a line.
  - **Stars:** the number of **Points** (3 to 12) and the **Inner radius**, also for a star already drawn.
  - **Shift** or **Square** also gives a triangle with equal sides and a regular star. **Crop to shape** also takes a rounded box, a block arrow, a triangle or a star.
- **Project format 17:** lines may have arrowheads. Older projects open unchanged. 1.0.7 and before open a project saved by this version with "some content may not display", and draw its arrows as plain lines.
- **Fixed:** **Copy for other software** cut off arrowheads wider than their line at the edge of the selection; a large arrowhead at the edge of a large group was cut off on screen; the **Rectangle** and **Square** buttons did not show their whole name.
- Development: new `js/tools/shape-kinds.js` (kinds, names and outlines, pure) and `js/tools/shape-options.js` (the Arrowheads and Star sections, `setLineArrows`); `js/tools/path-arrows.js` also reads lines and `mfcArrowSize`; `installArrowsInGroups` (`js/tools/path.js`); rounded boxes are written to SVG and PDF as plain paths; `js/migrations/schema-16-to-17.js`; new suite `shape-tools-regression`.

## v1.0.7 (2026-12-19)

- **Flip horizontal and vertical.** Before, there was no command to mirror an object.
  - **Now:** two mirror buttons next to the quarter turns in the options bar, the same two commands in **Arrange**, the right-click menu and the command palette (Ctrl+K); no shortcut by default.
    - **One object** is mirrored in place; a selection around its centre. Images, plots, shapes, stamps, ROI outlines, paths, lines and groups are mirrored; a line keeps its two end points; a turned object turns the other way (30° becomes −30°).
    - **Texts are never mirrored**, nor scale bars and calibration bars: alone they cannot be flipped (the commands are greyed, with a tooltip saying why); in a selection or a group they keep reading left to right and only their place follows.
    - **What belongs to a flipped image follows it:** its marks and ROIs are mirrored with it, its inset outlines stay on the same pixels, its insets flip in place (a new inset of a flipped panel is flipped like it), its scale bar, letter and labels keep their place on the panel; in a layout grid each panel is mirrored in its cell.
    - **Exports** (SVG, PDF, TIFF, PNG) of a flipped image are mirrored, recomposited from the source at full resolution. One undo step; flipping twice gives back exactly the same object.
  - **Crop and Adjust crop work on a flipped panel.** Before, the Crop tool cropped the wrong side of a flipped panel, and Adjust crop and Uncrop refused or misplaced it; now they keep what the panel shows. A rotated panel still cannot be adjusted.
  - **A layout grid keeps a panel's flip** when it lays the panel out again (before, it took the flip away).
  - A right-click menu customised in an earlier version keeps its items: add **Flip horizontal / Flip vertical** in Preferences ▸ Context menu.
- Development: new `js/layout/flip.js` (`flipSelection`, `flipState`, `isFlippable`, `installFlipButtons`): toggles `flipX`/`flipY` and negates the angle around the object's or the selection's centre; a group turns the other way and its contents are mirrored along its own axis; a text in a turned group gets its page matrix back at the mirrored place; lines go through `setLineEnds`. Buttons `obj-flip-h` and `obj-flip-v` (icons `i-flip-h`, `i-flip-v`), commands `arrange.flip-horizontal` and `arrange.flip-vertical`, right-click action `flip` (default, group `arrange`); the `MFC` API is unchanged. `startCrop`, `showWholeImage` and `applyCrop` (`js/tools/crop.js`) and `uncropImage` read the region through the flip; `relayout` (`js/layout/grid.js`) keeps a panel's flips; `followSourceImage` keeps the outline of a flipped panel upright over the same pixels; `createInsetFromContour` copies the panel's flips. `serializeObject` (`js/project.js`) writes an object of a multi-selection with its own flip, instead of a half turn and the other flip (the same look): the format lock is updated, the project format and schema are unchanged (no migration). New suite `flip-regression`; `context-menu-regression` expects the two Flip items (greyed for a text box) and one more separator; `copy-entry-points-regression` and `histogram-display-regression` expect them in the menus they read.

## v1.0.6 (2026-12-18)

- **Lines are two end points, never boxes.** Before, a line from the Shape tool had a box with side, corner and rotation handles: it could only be stretched and turned, a slanted line could not be made exactly horizontal or vertical, and a side handle gave a flat line a huge hidden scale.
  - **Now:** a selected line shows a handle at each end and no frame, whatever its width.
    - **Dragging an end** moves that end only. **Shift** keeps it at 0°, 45° or 90° from the other end; it snaps like a moved object (**Alt**: freely); one Undo step.
    - **Dragging the line** moves it. A click reaches it on its stroke, not in the empty space beside a slanted line.
  - **Shape panel, Line section:** **Length**, **Angle** (degrees clockwise from the first end), **Horizontal** and **Vertical**, all around the line's middle. The options bar's Angle and quarter turns turn a line around its middle; **W** and **H** stretch it.
  - **Drawing a line with Shift** keeps it at 0°, 45° or 90°.
  - **Resizing a selection or a group** that holds a line moves its ends, never its width: when the mouse is released (or the group is ungrouped) the line is two plain points again.
  - **Lines from older projects** open with the end handles, at the same place and with the same look; a scale they carry is turned into their end points.
  - **Modify points** on a line that still has two plain points at the end gives back a line (before, moving an end made it a path).
- Development: new `js/tools/line.js`: `installLineControls` (two `fabric.Control` end handles, no border, a `containsPoint` on the stroke), `normalizeLine` (bakes scale, skew, flip and rotation into the two points, only when the line is not plain), `lineEnds`, `setLineEnds`, `lineLength`, `lineAngle`, `setLineGeometry`, `straightenLine`, `constrainTo45`, `settleLinesInSelection` and the Line section (`refreshLinePanel`, `installLinePanel`). `installPathControls` hands lines to it, so `restoreObject` (`js/project.js`) gives restored lines their handles; the `MFC` API is unchanged. `object:modified` normalizes a line and rebuilds a resized selection holding lines; `selection:updated`/`selection:cleared` normalize the lines let go; `ungroupSelection` settles them. New `snapPoint` (`js/layout/snap.js`). The selection bar's `objectSize` measures a line between its ends; `setObjectAngle` and `rotateSelected` turn a line around its middle. No change to the project format (the format lock is updated for `restoreObject`, no migration). New suite `line-ends-regression`; `path-points-regression` expects a moved line end to stay a line; `fit-view-regression` gives the flat line its old scale directly (a line has no top handle now) and expects it baked when reopened.

## v1.0.5 (2026-12-18)

- **The work area no longer grows out of reach when a line is stretched.** Dragging the top or bottom handle of a horizontal line (or a side handle of a vertical one) gave it a huge hidden scale. The line looked unchanged, but the work area counted it as thousands of pixels tall: the scroll bars grew with each drag and the page was hard to find again.
  - **Now:** such objects are measured as they are drawn, so the scroll bars stay around the page. Projects saved with a stretched line are measured right when opened.
  - Lines will stop having box handles altogether (two end points instead) in a coming version.
- **Fit page has a button** in the top bar, next to Fit selection (Ctrl+0 as before).
- **View ▸ Fit all** (Shift+1) zooms to see the pages and every object, also one far from the page.
- **Fit page and Fit all** are also in the right-click menu of an empty spot of the page; there, Fit page fits the page you right-clicked.
- Development: `absoluteBox` (`js/core/zoom.js`), which sizes the scroll range, adds the line of a `strokeUniform` object to its scaled outline before the rotation, as Fabric's bounding box does, instead of scaling it. New `zoomToAll`, the `zoom-page` button (the `view.fit-page` command's control, wired by `installView`; the `MFC` API is unchanged), the `view.fit-all` command, the `fit-page` and `fit-all` right-click actions (group `view`, empty page only), icons `i-fit-page` and `i-fit-all`. New suite `fit-view-regression`; `context-menu-regression` and `copy-entry-points-regression` expect the two new items (and Fit page on page 2 fits page 2).

## v1.0.4 (2026-12-18)

- **Choosing a tool opens its panel.** Before, choosing a tool (its button or its key) only highlighted its panel. A panel collapsed to its title, on the Layers or History tab, below the fold of Properties or behind an icon of the left side stayed out of sight.
  - **Now:** the tool's panel is shown on its tab, unfolded and scrolled into view; kept on the left, it is unfolded there, and as an icon it opens beside its icon.
  - **The focus stays** where it was (on the tool button or the canvas), so the next shortcut still works.
  - **A panel you collapsed stays collapsed** for next time: the tool opens it again when you choose it.
  - **Below 1100 px wide** the Inspector drawer stays closed when a tool is chosen, so the canvas stays free; the panel is ready when you open it.
  - Selecting an object with the Select tool still only highlights its panel.
- Development: `setTool` (`js/tools/tool-switch.js`) calls `focusSelection(object, tool, 'tool')` for every tool but Select and Hand; `focusPanel` (`js/main.js`) then shows the panel without remembering it as unfolded, through the new `mfc:show-tool-panel` event, which `js/ui/dock.js` handles as `mfc:show-panel` and the tablet drawer ignores. New suite `tool-panel-regression`; `tests/tablet.mjs` checks that a tool keeps the drawer closed.

## v1.0.3 (2026-12-18)

- **The side handles change only the width or only the height.** The left, right, top and bottom handles changed both sizes at once. Dragged inwards, the right and bottom handles did nothing, and the left and top handles moved the object instead of shrinking it.
  - **Now:** a side handle changes one size, from the opposite edge, which stays in place, both ways.
  - **Corner handles** resize in proportion, keeping the object's current shape; Shift resizes freely, as before.
  - **Images have no side handles**, so their pixels stay square and a scale bar on them stays true; their corners resize them in proportion. The same goes for calibration bars, and for a group or a selection that holds an image or a text.
  - **An inset keeps square pixels** when the shape of its outline changes: its width stays and its height follows. Before, it was stretched.
- Development: `js/core/canvas-events.js` no longer forces the same scale on both axes in `object:scaling`. `keepsProportions` (`js/ui/locks.js`) hides the side controls of images, calibration bars, and groups or selections holding one of them or a text, through `fabric.Control.prototype.getVisibility`. `syncInsetFromContour` (`js/tools/inset.js`) gives the inset one scale and moves its attachments when its height changes. New suite `side-handles-regression`.

## v1.0.2 (2026-12-17)

- **No more lost work when another figure replaces the open one.** **New figure…**, **New from template…**, **Open project…**, **Open sample figure** and a recent project replaced a figure with unsaved changes without asking; only closing the tab asked. They now ask **Save changes?** first:
  - **Save** saves the project, then goes on; if the save does not happen (the file chooser cancelled), the figure stays open;
  - **Don't save** goes on;
  - **Cancel** or Esc keeps the figure.
  - **Open project** asks once the file is chosen. A figure with nothing unsaved is replaced without the question.
- Development: `MFC_PROJECT.replaceFigure(doing, go)` (`js/project.js`) asks when `hasUnsavedChanges()`, then runs `go`. It is used by New figure (`js/main.js`), the file input of Open project, `pickAndLoadProject`, New from template (`js/ui/templates.js`), `openSampleFigure` (`js/ui/first-run.js`), `openRecent` (`js/ui/recent.js`) and files the system opens with FluoForge (`js/ui/app-update.js`). `loadProject`, `createProject` and the automation API's `newFigure` do not ask. New suite `unsaved-replace-regression`.

## v1.0.1 (2026-12-17)

- **Crop works again on panels after Add labels, Undo or Redo.** The Crop tool could show its border far from the image, about half an image down and to the right, and **Apply Crop** then gave a broken panel.
  - **When:** after **Redo** of **Add labels**, after **Undo** of something done after adding labels (also when undoing the labels did not help), after reopening a project saved while several objects were selected, and on a pasted copy of several objects.
  - **The cause:** an object that was part of a selection of several was stored (History step, save, recovered draft, copy) with its centre as its origin. Add labels leaves the panels selected when it records its step. Once such a state came back, the Crop tool read the centre as the image's corner.
  - **Now:** such objects are stored by their top-left corner, as all others. Projects saved by earlier versions with this problem are repaired when opened: every object keeps its place on the page and the crop works; the next save stores it fixed.
- Development: `js/project.js`: `serializeObject` stores an object of a selection with its own origin at its place on the page; the new `restoreTopObject` sets an object stored with another origin back to its top-left origin at the same place (opening, Undo, Redo, paste in `js/core/clipboard.js`). `tests/compat-summary.js` (`compatAtOrigins`) compares a fixture's objects at the origin it recorded, so the place on the page is still checked (fixture `v0.1.86-label-sizes` has three labels stored by their centre). New suite `selection-origin-regression`.
- **README: a Roadmap** with what comes next, as a checklist: opening microscope files (CZI, LIF, ND2, ...) directly, without converting them in Fiji, and video tutorials on YouTube. `release-regression` accepts the new section (and up to 75 lines).
- **The example figure** at the top of the README and the manual has its channel names on black bands, so the yellow "Marker 2" can be read; the merge's " + " is written in white there. The nuclei are shown in cyan instead of blue, which is brighter and reads on the band. Made with the Text panel's **Box background** on the quick figure's headers. It also leaves out channel 2 (green, "Marker 1"), which shows next to nothing in these stacks: three channel panels and their merge per row, and the inset, 3D view and orthogonal views without it. Development: `exampleFigure` (`scripts/doc-media/lib/app.mjs`) takes the channels to show and their colours; `scripts/doc-media/scenes/01-hero.mjs` uses it.

## v1.0.0 (2026-12-16)

- **FluoForge 1.0.** The first stable release, after 102 versions (v0.1.0 to v0.1.101). Nothing in the app changes compared with v0.1.101; what 1.0 adds is the licence below and these promises:
  - **Every project keeps opening.** A `.fluoforge` project saved by any version since v0.1.0, and the older `.mfcproj.zip`, `.mfcproj.json` and `.gz` formats, opens in every later version, looks the same and exports the same. Each release adds its own project to the compatibility tests (`tests/compat/`), and `npm test` fails if one of them no longer opens identically. A project from a newer version opens with what this version understands, and saving keeps the rest.
  - **Exports stay faithful.** SVG, PDF and TIFF are made again from the source images at full resolution, never from the screen; an export that cannot be faithful fails with a message. The reference figure's exports are compared with stored copies at every test run.
  - **Scripts keep working.** The figure script format (`"fluoforge": 1`) and the automation API (`window.FluoForge`, `apiVersion` 1) are stable: a call is only removed or changes meaning with a new format or API version; new calls do not change it (see [docs/AGENTS.md](docs/AGENTS.md)).
  - **Private.** Everything runs in the browser, with no request to any other site, no account and no telemetry.
- **Known limits:**
  - **Browsers:** tested in Chrome (Chromium) and Firefox, which `npm test` runs. Edge uses the same engine as Chrome; Safari is not tested. Installing FluoForge as an app with `.fluoforge` file opening, saving back into the opened file and the Recent projects list need Chrome or Edge.
  - **Files:** FluoForge reads TIFF (including ImageJ hyperstacks and OME-TIFF), PNG, JPEG and the formats listed in the manual. Microscope formats (CZI, LIF, ND2, ...), BigTIFF and 16-bit float images go through the Fiji conversion macro.
  - **PDF fonts:** only the Liberation fonts are embedded in PDF exports.
  - **Memory:** very large images and stacks are limited by what the browser can hold; FluoForge warns before opening one that may not fit.
- **FluoForge is now licensed under the Apache License 2.0**, instead of AGPL-3.0-only with a separate commercial licence. Everyone, companies included, can use, modify and redistribute it freely, as long as the licence and the copyright notice (`NOTICE`) are kept. Versions up to v0.1.101 stay available under AGPL-3.0-only.
  - **No more commercial licence or Contributor License Agreement:** `COMMERCIAL-LICENSE.md` and `CLA.md` are removed. Contributions are accepted under Apache-2.0 (its section 5).
  - **Support FluoForge:** the README's new section and a link in the About dialog (in place of the commercial licence) say how to support it (Ko-fi), fund a feature or an integration, or work with its author. `.github/FUNDING.yml` shows the Ko-fi Sponsor button on GitHub.
  - **Cite it:** `CITATION.cff` gives GitHub's "Cite this repository".
- Development: every `SPDX-License-Identifier` header says `Apache-2.0` (the doc-media scenes now have one too); `package.json` says Apache-2.0; `NOTICE` replaces `COMMERCIAL-LICENSE.md` in the offline cache, the published files and the command-line tool's list. `release-regression` checks the licence files, every header and that nothing links to the removed files; `about-regression` checks the new licence line and the Support link.
- **Manual:** the Text and Grid recordings show the fixed behaviour (B-T1 to B-T3). The text recording no longer selects the word "Text" first: it types into a new box, makes "2+" superscript, then changes Size and Bold for the whole box. The grid recording types only Columns, and the rows follow.
- Development: the manual's picture tool (`scripts/doc-media/lib/app.mjs`, `screenBox`) measures an object's box on screen with the app's `absoluteBox`, so the box is right also for an object inside a selection of several (before, it was relative to the selection, and a click aimed at it landed elsewhere). New suite `doc-media-box-regression`.

## v0.1.101 (2026-12-15)

- **An infinite canvas.** The canvas is now exactly the visible area, at every zoom, and scrolling moves the view over the document. This replaces the pasteboard that grew to the objects in v0.1.100.
  - **Objects anywhere are drawn whole** as soon as they are in view: also while they are dragged (before, an object dragged past the pasteboard's edge was cut until it was dropped), and also when one off the page is selected together with others (before, the pasteboard shrank and cut it again).
  - **Every zoom draws.** The canvas used to be the whole pasteboard at the zoom: 247 million pixels at 800 % for the reference figure, and at 2000 % more than browsers draw (Chromium showed nothing, Firefox stopped with an error). It now never has more pixels than the screen shows.
  - **Scrolling** works as before (scroll bars, wheel, trackpad, the Hand tool, one finger on a tablet). The scroll bars reach one screen beyond the pages and the farthest object; they follow the objects without moving the view.
  - Exports, print, the figure report and the saved project are unchanged: objects off the page are still left out.
- Development: `js/core/zoom.js` sizes the canvas to `#canvas-wrap` and sets the viewport transform from the scroll position; `#canvas-scroll` is an empty block as large as the scroll range, in which the canvas sticks (`position: sticky`). `boardFor`, `fitBoard`, `boardBounds` and `boardOrigin` are gone; new `viewRect`, `viewOrigin`, `scrollRange`, `absoluteBox` (an object's box from its absolute transform, also inside a selection), `contentBounds`, `fitScrollRange` and `installView`. The canvas container clips what is placed over it (badges, the 3D and orthogonal viewers) to the view. On a tablet, one finger on an empty spot of the pasteboard (off the pages, on no object, with the Select tool) scrolls the view, since the canvas now covers it. `pasteboard-regression` is rewritten for the infinite canvas; tests that read the canvas's pixels bring the spot into view first.

## v0.1.100 (2026-12-14)

- **Objects off the page stay in view.** The pasteboard around the pages used to be a fixed 260 px wide, so an image moved farther from the page was cut off at its edge and could not be clicked. It now grows to show every object whole, with the same margin around it, and shrinks back when they come back onto the page or are deleted.
  - It grows when an object is dropped, not during the drag, and the view does not jump when it grows on the left or the top.
  - The canvas stays drawable by the browser: beyond 16000 screen pixels per side, the part farthest from the page is cut, as before; zooming out shows it.
  - Exports, print, the figure report and the saved project are unchanged: objects off the page are still left out.
- Development: `js/core/zoom.js` keeps the pasteboard's box (`boardFor`, `boardBounds`, `boardOrigin`) and fits it after each change that is drawn (`fitBoard`, on the canvas's `after:render`). `PAGE_PAD` is now the margin, not where the page starts: code that turns screen points into document points uses `boardOrigin()` or the canvas's viewport. New suite `pasteboard-regression`.

## v0.1.99 (2026-12-14)

- **A lettered figure reopens exactly as it was saved (B-T5).** A project keeps its numbers to 8 decimals, so a reopened panel can sit a few billionths of a pixel from where it was. Its panel letter was placed again from there and could move by 1e-8 px, so the reopened figure was not, to the last digit, the saved one (invisible, but a check of "reopens identically" failed). A letter already on its place to within a millionth of a pixel now stays where it is. Letters still follow their panels as before.
- Development: `letters-regression` saves and reopens a lettered grid and quick figure and compares their fingerprints with no tolerance.

## v0.1.98 (2026-12-14)

- **Pixel size and Z step shown rounded (B-T4).** The Channels panel's stack line read "4 channels × 38 Z slices (Z step 0.49845486486486495 µm)", and Image info read "Pixel size 0.12036779583695942 µm/px". Both now show 6 significant digits (0.498455 µm, 0.120368 µm/px), as Image info already did for the Z step. The same goes for Image info's other rows that print these values (the file's value when a typed pixel size differs, and the 3D and orthogonal views' depth). The fields, the saved project and the figure report keep the values as before.

## v0.1.97 (2026-12-14)

- **Grid with only Columns or only Rows typed places every image (B-T3).**
  - **Before:** in **Arrange ▸ Grid…**, with only **Columns** typed, the rows stayed as the automatic layout made them. With 4 images and Columns 2, the grid was 1 × 2 and two images were left in place. With only **Rows** 2 typed, the grid was 2 × 4, with an empty row.
  - **Now:** a typed number of columns gives as many rows as the images need (4 images, Columns 2: 2 × 2; Columns 3: 2 × 3 with one empty cell). A typed number of rows does the same for the columns. With both typed, the grid is that size and images that do not fit are left in place with a message, as before. With neither, up to 4 columns, as before.

## v0.1.96 (2026-12-14)

- **Text styles go where you expect (B-T2).**
  - **Before:** a change in the Text panel could reach an old highlighted range that was no longer shown. After highlighting a word and pressing Esc, or after typing over a highlight, a new Size or Bold changed only those characters instead of the whole box. After a superscript, a new Size changed only the superscript.
  - **Now:** the panel changes the highlighted words while they are highlighted, also through several changes in a row (a size changed with the arrows, then typed). Esc, a click on the canvas, typing, selecting something else, undo or redo end it, and the next change is the whole box's (superscripts keep their ratio to it).
  - **The highlight stays visible** between panel changes, so you see what the next change reaches. It is shown on screen only.
  - **Bold, Italic and Underline** show the style of the highlighted words, so a bold word can be made normal again. Clicking the letter on the button (B, I, U) no longer loses track of the button's state: before, after one such click, the next box got the opposite of what the button showed.

## v0.1.95 (2026-12-14)

- **Typing in a new text box replaces the word "Text" (B-T1).** A new text box starts with its placeholder selected, so typing "Control" gives "Control", not "ControlText"; there is no need to select the word first. This holds for a box made by a click and one drawn to size. Leaving the box without typing keeps "Text", and undo is as before. A Size, Bold or colour set in the Text panel after typing still applies to the whole box.
- **A new user manual.** `docs/MANUAL.md` is rewritten for the current interface:
  - **Structure:** six parts, with a ten-minute walk-through for a first figure.
  - **Steps:** numbered steps for each task.
  - **Pictures:** every picture is new. Screenshots mark what the text explains with red frames and numbered markers, and about twenty short recordings (GIF) show actions from start to finish (importing, channels, Z stacks, the 3D and orthogonal views, quick figure, grid, aligning, guides, cropping, scale bars, insets, drawing, annotations, text, panel labels, panels kept open and the command palette).
  - **The README's figure** is the manual's new example figure.
- **A shorter README.** The README now shows what FluoForge is for at a glance: one line on what it does, the example figure, six reasons to use it, four short recordings (quick figure, channels, the 3D view, panel labels) and a four-step quick start that links to the manual's ten-minute walk-through. The detailed feature lists it had are in the manual.
- Development: `npm run doc-media` (`scripts/doc-media/`) makes the manual's pictures from the real app in a headless Chromium. One scene per part of the manual; a drawn pointer, click rings and captions; a small GIF encoder with one palette per recording and only the changed rectangle per frame. The example images stay outside the repository and are opened as cleaned copies, with neutral channel names and no acquisition metadata. See CONTRIBUTING.

## v0.1.94 (2026-12-12)

- **Spatial helpers for the 3D view (P6-T8).** A still 3D view was hard to read: its orientation and depth were not obvious.
  - In the 3D view section of the Channels panel, under **Helpers**, each one on or off on its own: **Box** (a wireframe box around the stack), **Axes** (an X/Y/Z symbol in the bottom-left corner, X red, Y green, Z blue) and **Floor grid** (a grid on the stack's bottom face, every 1, 2 or 5 × 10ⁿ µm automatically, or the spacing you type).
  - Each has its width in points; the box and the grid have a colour. A new 3D view shows the box and the axes. Each change is one undo step and does not draw the view again.
  - They follow every turn, zoom and pan exactly, also while you turn the view. They are drawn over the view, never in its pixels, and exported as vector lines in SVG and PDF (TIFF and PNG show them too).
  - Projects saved before open with their 3D views as they were, without helpers.
- Development: new `js/image/view3d-helpers-model.js` (no DOM): `projector` (the renderer's camera, inverted), `boxEdges`, `gridSpacing` and `niceStep`, `gridEdges`, `clipSegment`, `helperDrawing` (lines in the panel's coordinates, widths in pt) and `helpersSVG` (`<line data-view3d-helper>`). `js/image/volume-model.js`: `normalizeHelpers`, `VIEW3D_HELPERS_NEW`, and `normalizeView3D` returns `helpers`. `js/image/view3d.js`: `helperViewOf`, `helpersOf`, `strokeHelpers` (the panel draws them after its pixels), `setView3DHelpers` and the section's controls. `js/image/view3d-navigate.js` draws them over the viewer from the live camera (an SVG layer, hidden at rest). `js/export.js` writes them next to the image, as for the orthogonal views' crosshair. **Schema 16**: `display.view3d.helpers`, migration `schema-15-to-16.js` (all off for older 3D views), the format lock recorded again. New suites `view3d-helpers-model-regression` (Node: the box against the renderer's own pixels for five cameras, a bright voxel where its centre projects, axes, grid, crop, widths, settings) and `view3d-helpers-regression` (browser); `migrations-regression` covers 15→16; fixtures `v0.1.94` and `v0.1.94-view3d-helpers`. `view3d-regression` turns the new default helpers off before comparing the page's TIFF pixels with an independent render; `ortho-transparent-regression` accepts schema 15 or later; `compat-regression` finds a migrated fixture's original version by the id that was opened (not the file's first version).

## v0.1.93 (2026-12-11)

- **Scale bars can no longer be resized by hand (P5-T9a).** Before, dragging a selected bar's handles (or typing W or H) stretched the bar, its thickness and its label, so a bar not attached to an image no longer measured what its label said.
  - A selected scale bar shows only its rotation handle, and **W**, **H** and the aspect lock in the options bar are greyed out. Change its length, thickness and label in the Scale bar panel's **Selected scale bar** section.
  - It still moves and rotates. So does a selection or a group that holds a bar, which is likewise never resized by hand. Resizing the image alone still updates its bar.
  - Bars stretched by hand in older projects open as they were saved; a change in the panel redraws them at their true size.
- Development: `holdsScaleBar` in `js/ui/locks.js` (a bar, or a group or selection holding one); `fabric.Control.prototype.getVisibility` hides its corner and side handles (drawn and grabbed); `applyLockState` and `applySelectionLock` lock its scaling; `groupSelection` applies the lock state to the new group; W, H and the aspect lock disabled and `applyObjectSizeFromFields` refuses it (`js/ui/selection-bar.js`); no change to the saved format; new browser suite `scalebar-lock-regression`.

## v0.1.92 (2026-12-11)

- **The gap between orthogonal views and their empty corner can be transparent (P6-T7b).** Before, they were always filled with a colour.
  - **Transparent gap and corner** in the Orthogonal views section of the Channels panel, after **Gap and corner colour**. Ticked, nothing is drawn there and the panel is see-through, so the page or what is behind the panel shows. One undo step.
  - The colour field and its palette are greyed out while it is ticked; the colour is kept for when you untick it.
  - SVG and PDF exports embed the views as a picture that is transparent there; TIFF and PNG show the page there, or keep it transparent with a transparent background. The views' pixels are unchanged.
  - Projects saved before open filled, as they were. Versions 0.1.90 and 0.1.91 open a project with a transparent gap filled with its colour.
- Development: schema 15: `display.ortho.gapTransparent`, migration `js/migrations/schema-14-to-15.js` (false for every orthogonal views panel of an older state, also in groups); `gapMask` in `js/image/ortho-model.js` (0 over `gapRects`, 255 over the views); `panelGapFill` returns nothing when transparent; `ensureOrtho` (`js/tiff.js`) keeps the mask in `orthoInfo.mask` (the same array while the layout stays) and `composite()` passes it as the alpha plane (not shown as the Alpha control of images with transparency); `#ch-ortho-gap-transparent` (`index.html`, `js/image/ortho.js`); format lock recorded for schema 15; new browser suite `ortho-transparent-regression`; `ortho-model-regression` and `migrations-regression` extended; `ortho-gap-regression` accepts schema 14 or later.

## v0.1.91 (2026-12-11)

- **Orthogonal views and 3D views take their new size after Undo, Redo, reopening or a paste (P6-T7a).** Before, a panel brought back by Undo, Redo, reopening the project or a paste kept its old size on the page the first time its views changed size: a new gap, a new depth from the Z step, or a 3D view's new Width or Height. Its frame then no longer matched its views. Now it grows or shrinks as on a panel just added: orthogonal views keep their top-left corner, a 3D view its centre. Projects open as before.
- Development: `restoreObject` (`js/project.js`) gives a restored 3D view or orthogonal views panel the size of its picture (`__view3dGeometry`), which `applyComposite` (`js/image/import.js`) compares with the next one; new browser suite `ortho-restore-regression`; `ortho-gap-regression` no longer avoids changing the gap of a panel brought back by Undo.

## v0.1.90 (2026-12-10)

- **The gap between orthogonal views and their empty corner can have any colour (P6-T7).** Before, they were always black.
  - **Gap and corner colour** in the Orthogonal views section of the Channels panel: one colour for both, black by default, with the same palette as the other colour fields. It shows while you pick it; choosing it is one undo step.
  - Like the crosshair, it is drawn over the panel, not in its pixels: the views stay exactly the stack's voxels. SVG and PDF exports have the gap and corner as vector shapes in that colour, under the crosshair; TIFF and PNG show it.
  - Projects saved before open with black.
- Development: schema 14: `display.ortho.gapColor` (`#rrggbb`), migration `js/migrations/schema-13-to-14.js` (black for every orthogonal views panel of an older state, also in groups); `gapRects`, `panelGapFill` and `gapSVG` in `js/image/ortho-model.js`; `gapFillOf` in `js/image/ortho.js` (the panel fills them before its crosshair); `#ch-ortho-gap-color` gets the colour palette (`js/main.js`); `js/export.js` writes them before the crosshair lines, as `<rect data-ortho-gap>`; `compareSVG` (`tests/reference-check.js`) leaves out those rectangles when the stored export has none (exports written before 0.1.90); format lock recorded for schema 14; new browser suite `ortho-gap-regression`; `ortho-model-regression` and `migrations-regression` extended; `mm-unit-regression` accepts schema 13 or later.

## v0.1.89 (2026-12-10)

- **Channel labels and condition labels are no longer linked, and their bands can be resized (P6-T6a).**
  - After **Add labels** the panels stay selected, not the new labels. Before, clicking one of the labels kept them all selected, so a text size typed for a condition label also changed the channel labels. Now a label clicked is selected on its own and its text size is its own. The per-row text fields also stay.
  - A label's band can be made thicker or thinner: its height on top or below, its width on the left or right. Drag the handle across the band or type **H** in the selection bar; it never gets thinner than its text. Before, any resize was undone at once.
  - The labels of the same kind made by the same Add labels take the same thickness: the other rows' (or columns') condition labels, or the other channel labels. Channel and condition labels never change each other's. One undo step.
  - A label shows only the handles across its band; **W** is greyed out for a label (its length follows its panels).
  - Labels saved before keep their sizes and are resized one by one. Older versions open new projects as before (the new `set` of each label is ignored).
- Development: `mfcSideLabel.set` (optional): one id per kind per Add labels, new ids for pasted labels (`js/core/clipboard.js`); `adoptThickness()` in `refreshSideLabels` (before every History step) takes a label's changed box height as its band's thickness and gives it to its set; `fabric.Control.prototype.getVisibility` hides (drawn and grabbed) the length, corner and rotation handles of side labels; `matchTextSize` sets the box height with the thickness; `addSideLabels` selects the panels; W disabled for side labels in `js/ui/selection-bar.js`; release fixture `v0.1.89` and feature fixture `v0.1.89-label-sets` (both condition labels widened to 120 px, with their sets); new browser suite `label-resize-regression`; `side-labels-regression`, `per-row-labels-regression` and `panel-label-regression` expect the panels selected after Add labels.

## v0.1.88 (2026-12-10)

- **A condition label for each row (P6-T6).** To compare conditions (control and KO), each row of panels can now have its own condition label, while the channel labels appear only once, above the top row.
  - A new layout, first in the Panel label panel: **Rows: channel labels above the top row, a condition label on the left of each row**. It chooses **Only the top row** for the channel labels and **One per row** for the condition labels.
  - The Condition label part asks **How many, when several rows are selected**: **One for all the selected panels** (as before) or **One per row: each row its own text**. With one per row, the **Text** field gives way to one field per row of the selected panels, from top to bottom (**Row 1 (top)**, **Row 2**…). With the condition label on top or below, it is per column (**Column 1 (left)**…). With one row selected the choice is greyed out.
  - One **Add labels** makes it all in one undo step; the condition labels made together share one text size. Rows are found from where the panels are, so rows placed by hand work, and so do quick figures of several images and grids.
  - Each per-row label is an ordinary condition label of its row's panels: it follows them, saves and reopens, and exports as text in SVG and PDF and in TIFF. No change to the project format.
- Development: `labelPer` ('all' or 'line') and `labelTexts` in the side label options, the `rows-top-left` preset (the other presets set `labelPer: 'all'`), `conditionLines`, `perWords` and `lineText` in `js/layout/side-labels-model.js`; `addSideLabels` makes one condition label per row (column) with one size; `setLineText` and the row fields in `js/tools/side-labels.js`; new browser suite `per-row-labels-regression`; `side-labels-regression` and `side-labels-model-regression` know the fifth layout.

## v0.1.87 (2026-12-09)

- **Labels and headers made together have the same text size (P6-T5).** Each label and each quick figure header used to get the default size, made smaller only when its own text did not fit, so a short name was larger than a long one beside it.
  - The headers of one quick figure share one size: the size the longest header fits (also when the row is cropped and laid out again).
  - The channel labels added in one click share one size, the largest that fits all of them; the condition label has its own size, found the same way, so a long condition no longer makes the channel labels smaller.
  - Labels added later, on other panels, keep their own size. **Match size** in the Text panel gives the selected text boxes and labels the smallest of their sizes, in one undo step (a label's band follows its new size); typing a **Size** still works.
  - Projects saved before keep their sizes: the new rule applies to labels and headers made from now on. No change to the project format.
- Development: `headerFontSize(headers, w)` in `js/image/montage.js`, used by `layoutRow`; `addSideLabels` sizes the channel labels and the condition label separately (each band from its own size); `matchTextSize()`, `matchSizeTarget()` and `installMatchSize()` in `js/tools/text.js` for the `#text-match-size` button (the `MFC` API is unchanged); new compat fixture `v0.1.86-label-sizes` (headers of 24, 19 and 10 px and labels of 9 px saved by 0.1.86); new browser suite `label-size-regression`.

## v0.1.86 (2026-12-08)

- **The Channel legend tool is now the Panel label tool (P6-T4).** Its key is still L. The word "legend" is gone from the interface: the tool, its panel, the command palette and the manual speak of **channel labels** (each panel's channels in their colours) and **condition labels** (one name for a group of panels).
  - One **Add labels** button at the top of the panel replaces "Add legend to selected image" and "Add side labels to selected panels". The panel has two parts, **Channel label** and **Condition label**, each under a line with its tick box: tick one or both, and Add labels adds exactly that to the selected panels, in one undo step. The settings of a part not ticked are greyed out.
  - **Which panels get channel labels:** with several rows selected (or columns, for labels on the left or right), every row gets its own, or only the outer one on the labels' side: the top row, the bottom row, the first or the last column. Rows are found from where the panels are, so panels placed by hand work. A note says the labels then name that row's channels, and a warning says when a panel of another row shows other channels.
  - The one text box listing all of an image's channels can no longer be added. Such boxes already in figures are ordinary text boxes: they open and are edited as before. Existing side labels open, follow their panels and are edited as before. No change to the project format.
- Development: `js/tools/legend.js` keeps the channel colours and names and shows the panel (`addChannelLegend`, its options and controls are removed); `addSideLabels` takes `nameOn`, `labelOn` and `nameScope` ('every' or 'outer'); `linesOf`, `outerLine` and `scopeWords` in `js/layout/side-labels-model.js`; new browser suite `panel-label-regression` in place of `legend-regression`; `side-labels-regression`, `long-names-regression` and `side-labels-model-regression` follow the new panel.

## v0.1.85 (2026-12-08)

- **A file dropped on an image asks first (P6-T3).** Dropping a file onto an image used to replace it at once, which was easy to do by accident. It now asks "Replace *cells.tif* with *new.tif*?", with **Replace** (Enter), **Add as a new image** and **Cancel** (Esc). **Replace image…** in the options bar, a deliberate choice, does not ask, and a file dropped on an empty frame of a template still fills it at once.
- Development: `askReplaceDrop(image, file)` in `js/image/replace.js` (resolves to 'replace', 'add' or 'cancel'), used by the canvas drop handler for images only; new browser suite `replace-drop-regression`; `templates-regression` answers Replace for its drop on a panel.

## v0.1.84 (2026-12-07)

- **A "please wait" message for slow actions (P6-T2).** Opening a large image file or a project, adding a 3D view and drawing it after turning it gave no sign that something was happening. When one of them takes more than half a second, a box with a spinner now says what is happening, with the file's name ("Opening liver3D.tif…", "Opening figure.fluoforge…", "Making the 3D view of …", "Drawing the 3D view…"), until it is done. Quick actions show nothing, and opening a project no longer flashes "Loading project…".
- Development: `MFC_UI.whileWaiting(label, work)` (`js/main.js`): the Saving dialog's look in its own box, shown after 500 ms, the label as text, closed when the work ends (also on an error: `hideSavingDialog`, called by error reports, closes it); used by `importFiles` (`js/image/import.js`), `decodeImageFile` (`js/image/replace.js`), `loadProject` (`js/project.js`) and the 3D view (`js/image/view3d.js`: adding, a committed change, the render after turning); new browser suite `waiting-regression`.

## v0.1.83 (2026-12-07)

- **Messages in the middle of the window (P6-T1).** Messages were small, at the bottom, and gone after 2.6 s, so they were easy to miss. They now appear in the middle of the window, in larger text, in the colours of the theme. Information closes after 5 seconds, or at once with a click, its **×** or **Esc**. **Warnings** (headed "Warning"), such as an image without a pixel size for a scale bar, browser storage full, no graphics card for the 3D viewer, a project saved by a newer version, or a 3D or orthogonal view whose depth is not to scale, stay until you close them, even when another message comes after them. **Errors** are shown in the same place, larger, and stay until **Dismiss**. Messages never take the keyboard focus from the figure.
- Development: `MFC_UI.toast(message, { kind: 'warning' })` (`js/main.js`): information for 5 s, warnings until closed and kept above newer messages; `#message-stack` in `index.html` holds them and the error box (`js/errors.js`); `#toast` is still the latest message's text; `style.css` (`--warning` in each theme); warnings marked in `js/autosave.js`, `js/project.js`, `js/tools/scalebar.js`, `js/image/replace.js`, `js/image/view3d.js`, `js/image/view3d-navigate.js` and `js/image/ortho.js`; new browser suite `messages-regression`.

## v0.1.82 (2026-12-07)

- **Millimetres as a document unit (P5-T12a).** The New figure dialog and **Document settings** now offer **mm** beside cm, inches and pixels. Changing the unit converts the size already typed (18 × 12 cm become 180 × 120 mm), and a journal width chosen in mm fills the size in mm. Rulers and guides count in mm; the SVG export writes the page size in mm, as before for pages in pixels. The automation API and the command line (`docs/AGENTS.md`) accept `unit: "mm"`. Figures in mm are saved in format 13: an older FluoForge opening one says it comes from a newer version. Older projects open as before.
- Development: `convertLength` (`js/ui/page-units.js`), `docPropsToPixels` (`js/core/pages.js`), `pxPerUnit` and the ruler steps (`js/layout/guides-model.js`), templates' page size (`js/layout/template-model.js`), journal presets in the dialog (`js/ui/journal-choice.js`) and `newFigure` (`js/core/automation.js`) know mm; schema 13 (`js/migrations/schema-12-to-13.js`, `docs/PROJECT-FORMAT.md`), fixtures `v0.1.82` and `v0.1.82-mm`; new Node suite `units-mm-model-regression`, new browser suite `mm-unit-regression`; `guides-model-regression` checks mm rulers, `page-units-regression` the new unit list.

## v0.1.81 (2026-12-06)

- **Driving FluoForge from a coding agent (P5-T12).** An agent working in a terminal or a browser (Claude Code, Codex, Antigravity…) can now build a figure and export it without guessing at the interface, as explained in the new guide **[docs/AGENTS.md](docs/AGENTS.md)**:
  - **one command**, `node tools/fluoforge-cli.mjs figure.json --out out`, runs a short JSON figure script (new figure, import, quick figure, scale bar, panel letters, channel settings, moving objects, any command, export, save) in a headless browser and writes SVG, PDF, TIFF or PNG files, with a JSON report and clear errors naming the step;
  - **in the page**, `window.FluoForge` (version 1) offers the same calls, the list of commands and a JSON summary of the figure, for agents that drive a browser themselves;
  - both do what the interface does, through the same code: the files are those of the same figure made by hand. Nothing is sent anywhere: the app opens no port and accepts no remote control; the command serves the app to its own headless browser on 127.0.0.1 and reads only the files its script names.
- Development: new `js/core/automation.js` (the API, on the action registry, the dialogs' functions, the Scale bar and Letters panels, the Channels panel's fields and `MFC_EXPORT.exportWith`; the interface's messages caught and thrown as `FluoForgeError`), `tools/fluoforge-cli.mjs` (Playwright, already a development dependency) and `docs/AGENTS.md`; `window.FluoForge` is a new global (`module-api-regression`), `MFC` is unchanged; new browser suite `automation-api-regression` and headless step `cli` (Chromium and Firefox: the guide's example against the same figure made by hand); `release-regression` checks the guide's links. No new saved field.

## v0.1.80 (2026-12-06)

- **Orthogonal views of a Z stack (P5-T11).** **Add orthogonal views**, in the Channels panel next to **Add 3D view**, puts a new panel next to a Z stack, as in Fiji: XY at a slice (top left), XZ below it and YZ on its right, the depth to scale (Z step ÷ pixel size), the views separated by a black gap. Every pixel is one voxel of the raw stack, never interpolated. A crosshair marks X and Y, and the slice on the side views; it is drawn over the pixels, as vector lines in SVG and PDF, its width in points. Click the panel's crosshair badge (or **Explore**) to move through the stack: drag in a view to move the crosshair, the wheel or PageUp/PageDown for the slice, arrows for X and Y, Ctrl+wheel to zoom, Space+drag to pan; Esc, Enter, **Done** or a click outside keeps the position, as one undo step. The **Orthogonal views** section sets X, Y and Z by number, the side views' thickness (one plane, or the maximum over several), the crosshair (on or off, colour, width), the gap, the zoom and the time frame. The panel is linked to the stack panel's display and is otherwise an ordinary panel (move, resize, scale bars, letters, legends). Its views are cut again from the raw planes at full resolution for every preview and export; the figure report and Image info list X, Y, Z and the thickness. Projects with orthogonal views are saved in format 12; older projects open as before.
- Development: new `js/image/ortho-model.js` (layout, exact cutting with only the moved views cut again, thickness, zoom and pan windows, crosshair segments, the voxel under a point; pure, tested in Node by `tests/ortho-model-regression.mjs`), `js/image/ortho.js` (adding the panel, the section, the crosshair drawn after the image and its lines for the exports) and `js/image/ortho-explore.js` (the badge and exploring); `MFC_TIFF.ensureOrtho` cuts the planes on the main thread from the frame the stack keeps (P4-T5), one channel at a time; `js/export.js` writes the crosshair as `<line>`s in the panel's SVG group; schema 12 with `display.ortho` (`js/migrations/schema-11-to-12.js`, `docs/PROJECT-FORMAT.md`), fixtures `v0.1.80` and `v0.1.80-ortho`; orthogonal views treated like 3D views in `channels.js`, `import.js`, `calibration.js`, `calibration-panel.js`, `inset.js`, `replace.js`, `series.js`, `figure-report.js` and `image-info.js`; new browser suite `ortho-regression` and headless step `ortho` (Chromium and Firefox, real mouse and keyboard).

## v0.1.79 (2026-12-05)

- **Freehand drawing with smoothing (P5-T10).** A new **Freehand** tool (B), on the rail after the Pen: drag with the mouse, a pen or one finger to draw a line. When you release it, it is smoothed into a few curves within the **Smoothing** set in the Pen / Path panel, in screen pixels, so it acts the same at every zoom (0 keeps every point). To close a line, come back to its start, as with the Pen: the start is highlighted and the line snaps onto it; releasing there closes it, joining the start smoothly. **Close the path** closes every line. The result is an ordinary path, the kind the Pen makes: its colour, width, dashes and arrowheads, **Modify points**, undo, saving and the vector SVG and PDF exports work as for any path. **Smooth path** smooths a selected path again from its points. Drawing a line is one step in History. Projects are saved as before.
- Development: new `js/tools/smooth-path.js` (Ramer–Douglas–Peucker, then cubic Béziers with Catmull-Rom tangents scaled by side length, and drawn points added back until every one is within the tolerance; pure, tested in Node by `tests/smooth-path-model-regression.mjs`) and `js/tools/freehand.js` (the tool, the panel's Smoothing, Close the path and Smooth path); `makeEditablePath` makes the path, so nothing new is saved; `index.html` (the rail button and its `i-freehand` icon, the panel's controls), `js/tools/tool-switch.js`, `js/core/canvas-events.js`, `js/ui/commands.js` (B), `js/tools/path.js` (the panel for both tools); new headless step `freehand` (Chromium and Firefox: real mouse and keyboard, pen pointer events, a real pen and a real finger in Chromium); `interface-regression` and `rail-commands` count the new tool.

## v0.1.78 (2026-12-05)

- **Editing scale bars already placed (P5-T9).** The Scale bar panel now has two sections. **Selected scale bar** has its own fields and edits the selected bars: length in µm (the bar is recalibrated against its image's pixel size and its label follows), thickness, colour, a label added later or removed, the label's **size** and **gap**, corner and margin. Each change applies to every selected bar as one undo step, and a bar in a corner stays there. **Next bar** (reference image, settings, placement buttons) is shown with the Scale bar tool; selecting or editing a bar no longer changes it. The label's size used to be fixed at 16 px (about 3.8 pt at 300 dpi), too small in print; it can now be set in pt for new and existing bars. A gap of 0 keeps the usual spacing, a quarter of the label's size, so the label never touches its bar. Bars in existing projects look and save exactly as before (16 px, gap 0).
- Development: `js/tools/scalebar.js`: `buildScaleBarGroup` takes `{ labelSize, labelGap }` (the label's top at 1.25 × size + gap above the bar; 16 and 0 by default, as before), `scaleBarProps` reads them back from the label (no new saved field, schema unchanged), `readScaleBarFormValues(prefix)` reads either section, `refreshScaleBarPanel` fills only the `sbs-*` fields, `onScaleBarFieldChanged(field, committed, section)` (the public API's names are unchanged); `index.html` (the two sections), `js/main.js` (wiring, palette), `js/ui/size-units.js` (thickness, label size and gap of both sections in pt); new browser suite `scalebar-edit-regression`; `v024-regression` uses the new field ids.

## v0.1.77 (2026-12-05)

- **Telling linked groups apart (P5-T8).** Every link outline and badge was amber, so with two images from two different groups selected nothing showed which images went with which group. Each group shown now has its own colour, for its dashed outlines and its badges' ring: amber, green, pink, then vermilion, colour-blind-safe and unlike the selection's blue. With two or more groups shown, each badge also carries its group's number, and its tooltip names the group with its colour; the Layers panel shows the same number in the same colour. An image in two groups (a comparison group and a quick figure, for example) shows two badges and two outlines. A group keeps its colour while it is shown, whatever the order of selection. One group alone looks exactly as before. Nothing reaches the figure or an export.
- Development: `js/ui/linked-panels.js`: `LINK_COLOURS`, `groupStyles()` (a slot per shown group, kept while shown, new groups by kind then id), one badge per image and group (`data-group`) with a `.link-tag` number, one outline per group; `js/ui/layers.js` adds the tag after a shown group's chain; `style.css` (`.link-tag`); `linked-panels-regression` checks the palette (contrast on white and black, CIELAB distance with simulated deuteranopia, protanopia and tritanopia), colours and numbers per group, order of selection, a group kept while shown, one group as before, the Layers tags, an image in two groups, the four themes and the SVG export.

## v0.1.76 (2026-12-05)

- **Copy and Paste in the right-click menu (P5-T7).** For those who use the mouse only: **Copy** (with a selection) and **Paste** (also in the empty page's menu) do what Ctrl+C and Ctrl+V do. Right-clicked, **Paste** centres the copy on the point you clicked, on any page; from the keyboard (Menu key or Shift+F10) it puts it where Ctrl+V does. One paste is one undo step. When nothing was copied in FluoForge, **Paste** reads a picture or plot copied in another application from the browser's clipboard, as Ctrl+V does; if the browser does not allow it, a message says to press Ctrl+V. **Paste** is greyed out, with a tooltip saying why, when there is nothing it can paste. Both are in the default menu and can be removed in **Preferences ▸ Context menu**; a menu you customised before keeps its items. **Copy for other software…** is unchanged.
- Development: two actions `copy` and `paste` in `js/ui/context-actions.js` (default menu, before `copy-external`); `pasteSelection({ at })` (`js/core/clipboard.js`) centres the paste on a page point, the empty page's menu now keeps the point right-clicked (`js/image/display-settings.js`); `markCopied` and `pasteFromSystemClipboard` (`js/core/paste-external.js`: the copy marker written with `navigator.clipboard.writeText`, the paste read with `navigator.clipboard.read`); new headless step `context-copy-paste` (Chromium and Firefox, real mouse and keyboard); `context-menu-regression`, `copy-entry-points-regression` and `histogram-display-regression` expect the two new items.

## v0.1.75 (2026-12-05)

- **Clearer tool icons (P5-T5).** The **Scale bar** icon now shows "10 µm" above its bar, the **Shape** icon a rectangle with a filled circle, and the **Annotate** icon an arrow, an arrowhead alone and its "z=2 t=5" labels, so each says what the tool makes. Their names, titles and keys are unchanged. Chosen from a mock-up, like the three new icons below.
- **Grid, Quick figure and Series montage on the tool rail (P5-T6).** Three buttons at the bottom of the tool rail, after a line, with icons drawn for microscopy figures: **Grid** (panels in rows and columns, with column and row labels), **Quick figure** (a green, a magenta and a merged panel) and **Series montage** (a stack becoming a strip). Each does what its menu item does (**Arrange ▸ Grid…**, **Image ▸ Quick figure…**, **Image ▸ Series montage…**); they do not change the tool in use. Without a figure they are greyed out, and their title says why. The rail's arrow keys reach them, and Enter or Space runs them. The menus are unchanged.
- Development: new module `js/ui/rail-commands.js` (each `.rail-cmd` button runs its `data-action` through the action registry), installed at start-up; three icons in the sprite (`i-rail-grid`, `i-rail-quick-figure`, `i-rail-series`) and new `i-scalebar`, `i-shape` and `i-arrow` (their text at a fixed width, `textLength`, so every browser draws it alike); `.rail-cmd` shares the tool buttons' style; new headless step `rail-commands` (Chromium and Firefox, real mouse and keyboard).

## v0.1.74 (2026-12-04)

- **Legend panel: clearer border options (P5-T4).** The **Border** check box was at the far end of its line, away from its word, and ran into **Background** above it. Now the word **Border** comes first with its check box right after it, **Border color** is on the same line, and a thin line separates them from **Background**. The colour swatches stay below. Nothing else changes: the options and the keyboard order are the same.
- Development: `index.html` (the Legend panel's border options in a `.legend-border-row` after a `.panel-rule`), `style.css` (rules scoped to `#panel-legend`); `legend-regression` checks the word before its box (at most 8 px), one line with Border color, the divider in the theme's line colour and the swatches below, in all four themes.

## v0.1.73 (2026-12-04)

- **Shorter channel names in legends (P5-T3).** A long channel name made a long legend that did not fit its panel. In a Channel legend, side labels and the Annotate tool's channel label, each channel is now written "Ch", its number, "-" and its name, in 10 characters at most: **Ch2-DAPI**, **Ch1-Membr.** (cut, ending in "."). A channel without a name (or named only "Ch 1") is **Ch1**. The whole name stays in the Channels panel, Image info and the figure report. Legends and labels already in a project keep their names, also when they are filled again. Quick figure headers are unchanged (a name over 10 characters is **Ch1**, **Ch2**…).
- Development: new pure module `js/tools/channel-name.js` (`legendName`), used by `legendEntries` (`js/tools/legend.js`, `{ full }` for the whole name); new side labels and channel auto-labels store `shortNames: true` and only those are filled with legend names (no schema change, `docs/PROJECT-FORMAT.md`); new Node suite `channel-name-regression`, new browser suite `long-names-regression` with a project saved by 0.1.72 (`tests/fixtures/long-names-v0.1.72.fluoforge`); `legend-regression`, `side-labels-regression` and `annotate-regression` expect the new names.

## v0.1.72 (2026-12-04)

- **Quick figure headers keep the channel's colour (P5-T2).** A channel shown in yellow had its header written in black (or a merge header's part), because on the white page a pale colour was replaced; the Channel legend showed it in yellow. Headers now take the channel's own colour, as the Channel legend does: yellow stays yellow. Only white or nearly white (Grays, for example) is written in black, so it still shows. Quick figures already in a project keep the colours they were made with.
- Development: new `headerColor` in `js/tools/legend.js` (`legendColor` unchanged), used by `js/image/montage.js`; `montage-merges-regression` checks a yellow first channel, the legend's colours and a project saved by 0.1.71 (new fixture `tests/fixtures/quick-figure-yellow-v0.1.71.fluoforge`).

## v0.1.71 (2026-12-04)

- **The 3D viewer follows the channel settings (P5-T1).**
  - **Same brightness:** while you turn a large 3D view (a stack over the viewer's memory), the live viewer was much darker than the panel (31 % on a 900 × 900 × 316 stack), because its smaller copy averaged 4 × 4 pixels. It now keeps every pixel and groups slices instead, keeping each pixel's brightest slice for a maximum-intensity view: seen from the front it is exact; turned, it can be a little brighter (about 15 to 20 % on that stack). The viewer's memory is now 512 MB (it was 256 MB).
  - **Nothing changes on entering:** until you move the view, the viewer stays hidden and the panel's own picture shows.
  - **Live changes:** display range (fields, sliders, Auto, Full range, Reset to file), LUT, gamma, invert and channels shown, changed in the Channels panel while you turn a view, now show in the viewer at once. Before, they waited until the panel was rebuilt, and choosing a LUT ended navigation.
  - **The cube badge selects its view,** so the Channels panel edits the view being turned (turning a channel on or off on the stack panel did not reach the view).
- Development:
  - `js/image/volume-gl.js`: `viewerSize` groups slices first (up to 8) before reducing X and Y; `GL_VIEWER.budget` (512 MB, replaceable by tests) replaces `VOLUME_BUDGET`; `js/image/volume-model.js`: new `groupPlane`, and `reduceVolume` takes `pool: 'mean' | 'max'`; `js/image/view3d-navigate.js` passes `max` for maximum intensity, `mean` for blending; `js/image/channels.js` calls `refreshNavigationDisplay` after every channel edit.
  - new browser suite `view3d-channels-regression` (a 3-channel, 20-slice 12-bit stack made too large for the viewer, with the WebGL viewer and the processor's); `volume-render-regression` checks the grouping and the sizing rule.

## v0.1.70 (2026-12-04)

- **Tablets (P4-T8).**
  - **Two fingers** zoom (pinch) and scroll the view, around the point between them. They never select, move or change anything. Before, the second finger was ignored and the first one moved what it touched.
  - **A pen or one finger** works as the mouse. A finger waits a very short moment before it acts, so that a pinch does not start by moving an object. One finger on the pasteboard around the page scrolls the view, and with the Hand tool a finger no longer draws a selection rectangle while it scrolls.
  - **Below 1100 px wide** the Inspector is a drawer over the right of the canvas, opened and closed with the new **Inspector** button at the right of the top bar (or its × and Esc), and opened by a command that needs one of its panels.
  - **Phones:** a large warning at start says FluoForge does not work properly on a smartphone (**Continue anyway** closes it).
- Development:
  - new module `js/ui/tablet.js` (fingers followed with pointer events; the first finger's touchstart is handed to Fabric's `_onTouchStart` once it is a single finger), installed at start-up; `js/tools/hand.js` follows only the pointer that started a pan and exports `stopPan()`;
  - new headless step `tablet` (Chromium and Firefox, touch screen emulated; real two-finger touches and a pen in Chromium).

## v0.1.69 (2026-12-03)

- **Accessibility (P4-T7).**
  - **Dialogs:** every dialog keeps the keyboard while it is open: Tab and Shift+Tab go round its controls, and when it closes the keyboard goes back to where it was. Screen readers announce each dialog with its title, including the Versions, recovery and Saving dialogs, which had none.
  - **Toolbars:** the tool rail, the bar above the canvas and the selection bar are named toolbars. The arrow keys, Home and End move between their buttons (Tab still reaches each one), and no longer nudge the selected object while a toolbar button has the focus.
  - **Layers list:** a list for screen readers, with each name a button: Tab to it and press Enter to select the layer, ↑ and ↓ to go to the next name. Each button names its layer and whether it is hidden or locked, and the keyboard stays on it when the list is redrawn.
  - **System settings:** until you choose a theme, FluoForge follows the computer's light or dark setting, also when it changes; before, the first theme was stored as if you had chosen it. With the computer set to reduce motion, nothing in the interface slides, turns, fades or spins.
- Development:
  - new module `js/ui/a11y.js` (dialog roles, names and focus; arrow keys in every `[role=toolbar]`), installed at start-up;
  - new browser suite `accessibility-regression` and new headless step `system-preferences` (Chromium and Firefox, with the system's colour scheme and reduced motion emulated).

## v0.1.68 (2026-12-03)

- **Installable and offline (P4-T6).**
  - **Starts with the network off:** after one visit, the browser keeps every file FluoForge needs, and FluoForge starts and works with no network.
  - **Install as an app** (Chrome and Edge): FluoForge gets its own window, its icon and an entry among the computer's applications. Installed, it opens `.fluoforge` files from the file manager (double-click or Open with), each in a new window, offline too.
  - **Updates:** when a new version is published, FluoForge downloads it in the background and shows **Update available, reload** next to its version; the current version keeps working until you press it. With unsaved changes it asks first and keeps a recovery copy.
  - Offline start and installation need `https://` or the local computer (`127.0.0.1`, `localhost`); elsewhere FluoForge works online as before.
- **3D view without WebGL2:** while the processor draws the viewer (browsers without WebGL2), the 3D view section's angles now follow each turn at once. Before, on a slow computer they waited for the picture being drawn to finish.
- Development:
  - new `manifest.webmanifest` and service worker `sw.js`: every file listed in its `ASSETS` is kept in the cache `fluoforge-<version>` and served cache-first; other requests go to the network. A new version waits until the page asks it to take over, then deletes the older caches;
  - `npm run release` writes `VERSION` and `ASSETS` in `sw.js` (every file of `index.html`, `style.css`, the manifest, the licence files and `js/`, `assets/`, `presets/`, `tools/`); `npm run release -- --check` fails when the list no longer matches the files. After adding a file the app loads, run `npm run release`;
  - new module `js/ui/app-update.js` (registration, the update button, files from `window.launchQueue`); test pages (`?test=…`) do not register the worker;
  - the Pages workflow also publishes `sw.js` and the manifest;
  - new headless step `offline-install` (Chromium and Firefox) and new checks in `release-regression`;
  - `view3d-regression` holds the processor's picture back and checks that the section follows a turn meanwhile. This timing made the suite fail in Firefox on GitHub Actions, where the first picture was still being drawn during the drag check.

## v0.1.67 (2026-12-03)

- **Memory and large files (P4-T5).**
  - **Stacks decode what they show:** a Z stack or time series no longer decodes every plane when it opens. Only the planes shown are decoded (every slice of the frame shown for a projection, one page for a single slice), read from the file when needed, and kept in a cache of 256 MB, or one frame of every channel if larger; projections are kept for the last few frames of each channel. A long time series no longer needs memory for every frame, and the memory warning at import counts at most the cache.
  - **Memory use:** the menu bar shows the memory the figure's images use (next to the save state; point at it for the details), and **Image info** shows each image's, with how many pages of its file are decoded now.
  - **Faster drawing of large figures:** the canvas draws only what is in view (and half a screen around it), so pages scrolled out of view are not drawn on every change; zoomed out, an image shown at half its preview's size or less is drawn from a smaller copy made with `createImageBitmap`, which is quicker and smoother. Exports and Copy out are not affected.
- Development:
  - a stack is `{ sizeC, sizeZ, sizeT, planesAt(c, t), planeAt(c, z, t), float, store, cache, … }`: `stack.planes` is gone; `planesAt` and `planeAt` return promises and decode pages from the source file (`MFC_TIFF.planeCacheBytes`, default 256 MB, sets the cache);
  - `MFC_TIFF.memoryOf(raw, element)`, `MFC_TIFF.memoryUse(items)` and `MFC_TIFF.onMemoryChange`; new modules `js/core/view-render.js` (visible part, smaller copies) and `js/ui/memory-status.js`;
  - new browser suite `memory-regression`; `file-formats-regression` and `view3d-regression` read stack planes with `planesAt`.

## v0.1.66 (2026-12-03)

- **Faster undo and redo (P4-T4).** Undo, redo and a click in the History panel now change only what differs between the two steps: a panel that was moved, resized, rotated or flipped goes back to its place without being drawn again, a panel whose channels, crop or content changed is rebuilt, and every other object stays as it is. On a figure of 60 image panels, undo and redo take about 15 ms in Chrome and 30 ms in Firefox, instead of about a second. Recording a step is cheaper too, and the 200 steps kept take less memory, because steps share the objects they did not change.
- Development:
  - `MFC_PROJECT.restoreState(state, { resetHistory: false, reuse: true })` restores by difference with the canvas; opening a project, a version or a recovered draft still rebuilds every object;
  - `MFC_PROJECT.fingerprint()` is built from a per-object hash (`MFC_PROJECT.objectKey`, cached per object) instead of writing out the whole state, and `MFC_PROJECT.shareObjects()` lets a History step reuse the unchanged objects of the one before it;
  - restored objects get their own copies of `mfc*` values, so editing an object never changes a History step;
  - new browser suite `history-scale-regression`.

## v0.1.65 (2026-12-02)

- **First run (P4-T3).**
  - **Drop to start:** image files dropped on the empty workspace now make a figure whose page fits them: the images keep their size, in a row (up to three) or a grid, with a 0.5 cm margin, at 300 dpi. **File ▸ Import images and plots…** does the same when no figure is open; before, import needed a figure first. A file that cannot be read leaves the workspace empty, with its error.
  - **Open sample figure** (empty screen and File menu): a ready-made quick figure (three channels and the merge, with a scale bar and a caption) from a small bundled sample image, to try FluoForge without your own data. The image is synthetic, made by `scripts/make-sample.mjs`; it is part of FluoForge.
  - **Recent projects:** in Chrome and Edge, the empty screen lists the last eight projects opened or saved, to reopen with one click (the browser may ask for permission once) or remove from the list. The list stays in this browser. Firefox and Safari cannot reopen a file without the file picker, so they do not show it.
  - **Tour:** five short steps (import, channels, quick figure, scale bar, export), each beside its control; with no figure open, it opens the sample figure first. The empty screen offers it until you finish it, skip it or click No thanks; **View ▸ Take the tour** starts it again.
- Development:
  - new modules `js/ui/first-run.js`, `js/ui/recent.js` and `js/ui/tour.js`;
  - `js/project.js` announces project files opened or saved with a handle (page event `mfc:project-file`), and `js/main.js` hands files that arrive with no figure open to `first-run.js` (`mfc:files-without-document`);
  - the sample image `assets/sample/fluoforge-sample-cells.tif` and its generator `npm run make-sample`;
  - new browser suite `first-run-regression`.

## v0.1.64 (2026-12-02)

- **Keyboard, command palette and right-click menu (P4-T2).**
  - **Command palette (Ctrl+K, or View ▸ Command palette…):** lists every command with its menu and shortcut. Type part of a name (or a menu, or a shortcut) to find one, then ↑ ↓ and Enter to run it; commands that cannot run now are greyed out.
  - **Shortcut sheet (?, or View ▸ Keyboard shortcuts…):** lists every shortcut and mouse gesture, by menu.
  - **One list of actions:** the palette, the sheet, the menus (each item's name, shortcut, tooltip and whether it is available) and the right-click menu, which now shows shortcuts too, all come from the same list, so they always agree.
  - **New shortcuts:**
    - Ctrl+Shift+S (Save as), Ctrl+E (Export…), Ctrl+A (every object of the page in view);
    - Ctrl+] and Ctrl+[ (bring forward, send backward), with Shift to bring to front or send to back;
    - Ctrl+0 (fit the page) and Ctrl+1 (100 %; `0` still works).
  - **Panning:** Space-drag and a middle-button drag scroll the page with any tool, and nothing is drawn meanwhile.
  - **Moving through objects:** click the canvas, then Tab and Shift+Tab select the next and previous object, in the Layers order. After the last object, Tab moves on, so the keyboard is never trapped.
  - **New menu items:**
    - Edit: Copy, Paste, Delete, Select all on the page;
    - View: Fit page, Command palette…, Keyboard shortcuts…;
    - Arrange: the four stacking-order commands.
- Development:
  - new modules `js/ui/commands.js` (every command and its shortcut), `js/ui/keyboard.js` (the one shortcut listener, replacing the list in `main.js`) and `js/ui/palette.js`;
  - `js/core/actions.js` gains shortcut keys, categories, availability and running;
  - menu items in index.html name their action with `data-action`;
  - new browser suite `shortcuts-regression`.

## v0.1.63 (2026-12-02)

- **A new interface (P4-T1).**
  - **Menu bar:** File, Edit, View, Arrange, Image and Export replace the top bar's rows of buttons. Every former button is still there, under the same name, as a menu item. The figure's name and save state are in the middle. Undo, redo, zoom, the page menu and Add page, Copy out and Preferences stay in view on the right. The menus work from the keyboard (Tab to the menu bar, then ← → ↓ Enter Esc), show their shortcuts, and grey out items that do not apply to the selection.
  - **Tool rail:** the tools are icons in a rail on the left, each showing its key. Its name appears when you point at it or reach it with Tab.
  - **Hand tool (H):** a new tool; dragging with it scrolls the page.
  - **Options bar:** the selection bar becomes the options bar. Align and Display are now two small menus in it. With nothing selected, it names the active tool and says how to use it.
  - **Inspector:** it has three tabs, Properties, Layers and History. Document Properties is now a dialog, **File ▸ Document settings…**.
  - **Panels kept open:** any panel can be kept open on the left of the canvas, which widens to fit it, or at the top of Properties. Drag its title bar (or a tool from the rail, or the Layers or History tab) there, use the buttons on its title bar, press Alt+← or Alt+→ on its title, or choose it in **View ▸ Panels kept open**. The left side can be resized, its panels reduced to their titles, or shown as a column of icons that open their panel beside it. The layout is remembered in this browser; **View ▸ Reset panel layout** puts every panel back.
  - **Colour-vision preview:** it moves to an eye button next to the page controls (showing the preview's short name while one is on), and to **View ▸ Colour-vision preview**. **Shift+V** switches to the next one. The theme moves to **View ▸ Theme**.
  - **Icons:** they come from one SVG sprite drawn for FluoForge; no symbol characters are used as icons.
  - **Slate theme:** its highlight colour is slightly darker, so dim text and warnings on it read at 4.5:1. All four themes pass a contrast check.
- Development:
  - spacing, radius and type sizes are CSS variables next to the colour tokens;
  - index.html and the New figure dialog have no inline styles;
  - new modules `js/ui/menubar.js`, `js/ui/dock.js`, `js/ui/icons.js` and `js/tools/hand.js`;
  - the new browser suite `interface-regression` replaces `docprops-collapse-regression`.

## v0.1.62 (2026-12-01)

- **A 3D view of a Z stack (PI-T15).** Select a Z stack and click **Add 3D view** (Channels panel): a new panel shows the whole stack in 3D in a black frame. Click its cube badge (or **Turn, zoom and pan**) to move it as in a 3D program: drag to turn it freely, the wheel or a pinch to zoom, right-drag to pan, arrows and + − too, and a toolbar with Reset, Front, Top and Side views. Only the view moves, never the panel or the page; Esc or a click outside keeps the view as one undo step. The section also takes the view as numbers (turn, tilt, roll, zoom) and the frame's size. Rendering is **maximum intensity** (seen from the front, exactly the maximum projection) or **blending** (front-to-back alpha compositing, values below a channel's min transparent, an opacity per slice thickness). The depth is to scale: slices are drawn Z step ÷ pixel size pixels apart; when either is missing the panel says the depth is not to scale and the figure check warns. While you move it, the view is drawn by the graphics card (WebGL2), or by the processor where there is none (a virtual machine, a remote desktop, WebGL turned off), coarser while it moves; the panel and every export use an exact render computed on the processor from the stack's raw planes, so the same view gives the same pixels on every computer. Scale bars follow the view's zoom. It is a view of the same file, linked to the stack panel in a comparison group. The figure report and Image info say how each 3D view was made. The project format moves to schema 11: versions 0.1.5 to 0.1.61 open such a figure with "some content may not display".
- Fixed: an export of an image shown on screen at reduced size (images larger than 2048 px) could be shifted by one pixel when its size in source pixels came out a hair below a whole number.

## v0.1.61 (2026-11-30)

- **Pasting images and plots from other software (PI-T16).** Ctrl+V now also pastes what another application copied, as one undo step: a screenshot or a copied picture (PNG, JPEG…) becomes an image panel; SVG copied from a text editor or Inkscape, or a plot copied from a web page, becomes a vector panel, with the same checks as an imported SVG; files copied in a file manager (TIFF, PDF, EPS, EMF, WMF…) are imported as Import Image imports them. A link to a picture on the web is not downloaded: a message says to copy the picture itself. Objects copied in FluoForge still paste as before: Ctrl+V pastes whatever was copied last, in FluoForge or elsewhere. Browsers do not give web pages a PDF page or an EMF picture copied inside another program (only as a file), so those are imported from a file.

## v0.1.60 (2026-11-30)

- Fixed (PI-T10b): with several linked images selected together, their chain badges were drawn toward the top-left of the canvas instead of in each image's top-right corner. They now stay on their images.

## v0.1.59 (2026-11-30)

- Fixed (PI-T10a): on screens whose pixel ratio is not 1, such as a Windows laptop with its display scaled to 125 % or 150 %, or with browser zoom, the dashed outlines around linked images were drawn too small and shifted toward the top-left, away from their images. Guides and snap guides were shifted the same way. They now land on what they mark at any display scaling and browser zoom.

## v0.1.58 (2026-11-30)

- **Despeckle that can be undone at any time (PI-T14).** Each channel in the **Channels** panel has a **despeckle (ImageJ)** box, and **Despeckle all channels (ImageJ)** does it for every channel of the selected images. It is ImageJ's own *Process ▸ Noise ▸ Despeckle* (a 3 × 3 median, edge pixels repeated), giving the same pixels as ImageJ 1.54p, also for 32-bit images with NaN. It is a display setting applied to a copy: the raw data stay as read from the file, and turning it off, also after saving and reopening, gives back the exact raw pixels. Exports (SVG, PDF, TIFF, PNG and the panel PNGs) use it. **Image info** and the **Figure report** (JSON, Markdown, CSV and the Methods paragraph) say it was applied, and to which channels. Copy and paste of display settings, **Replace image…**, templates and quick-figure rows keep it. The project format moves to schema 10: versions 0.1.5 to 0.1.57 open such a figure with "some content may not display" and show the channels raw.

## v0.1.57 (2026-11-29)

- **Side labels, clearer (PI-T11a).** The two kinds of side labels are now called **channel name** and **condition name** everywhere in the Legend panel (they were "Names" and "Label"). The **Layout** menu is now four buttons with their full names. Pointing at one (or moving to it with Tab) shows a small example of that layout: 3 channels and 2 conditions, with empty placeholder panels, the channel names Ch 1 to Ch 3 and the conditions Control and Treated. A line says when the options are **Custom**.
- Fixed: with several images selected, **Add legend to selected image** put the legends far outside the page. Each legend now goes right above its own image.

## v0.1.56 (2026-11-29)

- **Legends with side labels (PI-T11).** The **Legend** panel has a new **Side labels** section. Select a row or a column of panels and click **Add side labels to selected panels**. Each panel gets its channel names, in their colours, against one side and as long as that side. The panels together get a condition label as long as all of them. Four layouts are ready: a row with the names above on black bands and the label on the left; a row with the names below on the page and the label on the right; a column with the names on the left and the label on top; and a column with the names on the right and the label below. On the left or right the text is turned 90°, reading from bottom to top or from top to bottom. The options set the sides, the band (black, white or none), the label's text, fill and border, the reading direction and the gap. The labels follow their panels when they are moved, resized, cropped or swapped in a grid. Names follow renamed channels and new colours until you edit their text. Deleting a panel deletes its name. The labels are kept in SVG, PDF and TIFF exports and in saved projects and templates. Older versions open these figures with the labels as plain text boxes.

## v0.1.55 (2026-11-28)

- **Templates that explain themselves (PI-T13).** The **From template** dialog says what a template is and keeps (the layout, styles and labels, with an empty frame for each image; no image data) and gives the three steps to make and reuse one: build a figure, **Save as template**, then **From template ▸ Open a template file…** and drop an image on each empty frame. Each template has a small preview of its page. A template file opened from the dialog is added to the list with its own preview, to check before **Create** opens it. **Save as template** now opens a dialog with the same explanation, a preview of the template and its **Name** (which also names the file). The manual has a new section, "Making and reusing a template", with an example.

## v0.1.54 (2026-11-28)

- **Quick figure: more merges (PI-T12).** The merge is now a panel whose channels you choose (all of them by default), and **Add merge** makes more, each with its own channels: for example, from a 4-channel image, the four channels plus C1 + C2 and C1 + C3 + C4, in one step. Merges can also be removed, to keep only the channel panels. Headers follow a new rule: a channel is named by its name when it is 10 characters or fewer, otherwise Ch1, Ch2, Ch3…; a merge is named by its channels joined with " + " (for example "Ch1 + Ch2 + Ch3"), each part in its channel's colour, instead of "Merge". The merges are linked views of the one source, like the other panels: edits, crop and uncrop reach them, and **Replace image…** keeps each merge's channels (matched by name, else by number). The saved format is unchanged: a merge's channels are its panel's own channel settings.

## v0.1.53 (2026-11-28)

- **A right-click menu for every object, customisable (PI-T9).** Right-clicking any object (or pressing the Menu key or Shift+F10) opens a menu with what applies to it: **Image info…** or **Plot info…**, **Modify points**, **Adjust crop**, **Copy** and **Paste display settings**, **Replace image…**, **Lock position**, **Bring forward**, **Send backward**, **Bring to front**, **Send to back**, **Group** or **Ungroup**, **Crop to shape**, and **Copy for other software…**. **Customise this menu…** opens the new **Preferences ▸ Context menu** section, where items can be removed and others added (Crop, Uncrop, Draw an inset, Link, Unlink, Lock, Duplicate, Delete, Zoom to selection, Remove shape crop). The choice is kept in this browser, for every project, with **Reset to default**. The menu is built on one list of actions, which the command palette and shortcut sheet will reuse. Fixed: the menu of a shape or text no longer closes when the selection bar refreshes.

## v0.1.52 (2026-11-27)

- **Seeing which images are linked (PI-T10).** Selecting an image of a comparison group, a quick figure, a series montage, or an image with insets (or an inset) highlights its whole group: an amber dashed outline and a chain badge on each image, whose tooltip names the group. The Layers panel names every group (quick figures, series and insets too, not only comparison groups). **Link** and **Unlink** now say in their tooltips what they will do before you click: which images join or leave which group, whose settings they take, and which stay linked.

## v0.1.51 (2026-11-27)

- **Image info and Plot info for every panel (PI-T8).** Right-click an image ▸ **Image info…** opens its Image info. A vector panel (SVG, PDF, EPS, EMF, WMF) now shows in the Inspector when clicked, in a new **Plot** section: its file, format and page, size on paper, whether it was converted, the message shown when it was imported and what was left out; **Plot info** (button or right-click) shows the same in a dialog. The import message is now saved with the panel (and with a PDF page imported as an image, whose Image info says where it came from), so it can be read again after reopening the project.

## v0.1.50 (2026-11-27)

- **Adjusting a crop without uncropping (PI-T7).** Select a cropped panel and click **Adjust crop** in the selection bar (or choose the Crop tool with it selected): the whole image is shown, dimmed outside the crop border, and the border can be moved or resized. **Apply Crop** re-crops it in one History step; the panel keeps its place and scale on the page, insets stay on their pixels, and quick-figure rows are re-cropped together. Fixed: a crop border overhanging the image's edge now keeps exactly the part on the image (it used to take the border's full width).

## v0.1.49 (2026-11-27)

- **Editing the points of paths and lines (PI-T5).** Right-click a path, polyline or line and choose **Modify points** to drag its points and handles; while editing, the menu adds **Add point here**, **Delete point** and **Done modifying points**. Escape, Done or a click outside ends it, and the whole edit is one History step (one Undo takes it back; undo during an edit keeps nothing half done). A line whose points you change becomes a two-point path with the same look. While drawing with the Pen tool, the first point is highlighted and the line snaps onto it when the pointer comes near; a click there closes the path. Fixed: undoing a point edit restores the path's points (History steps used to share them with the live path).

## v0.1.48 (2026-11-27)

- **Text boxes drawn to size, and text that snaps (PI-T6).** With the Text tool, drag a rectangle to make a text box of that size; its text wraps inside it and it keeps its size when you type. A click still inserts a text box as before. Resizing a text box (its width, its height, or its text with a corner handle) now snaps the moving edge to guides, page edges and other objects, as moving it does; the Text panel's new **Snap when resizing** option (on by default, also in Preferences ▸ Text) turns it off, and Alt resizes freely. A selected object's handle lying on a guide is now grabbed instead of the guide.

## v0.1.47 (2026-11-27)

- **Selecting only what is fully inside (PI-T4).** With the Select tool, hold **Ctrl** (**Cmd** on a Mac) while dragging a selection rectangle to select only the objects entirely inside it; the rectangle turns dashed while the key is held. A plain drag still selects every object it touches.

## v0.1.46 (2026-11-27)

- **Document Properties takes less room (PI-T3).** It folds to one line, its title and the page size (for example *1200×800 px · 300 dpi*), as soon as another Inspector panel is opened, receives the keyboard focus, or becomes active by selecting an object or choosing a tool. Its header or the **Document** button opens it again; its state is remembered like the other panels'.

## v0.1.45 (2026-11-27)

- **The Legend tool button only opens its panel (PI-T17).** Choosing **Legend** (`L`) no longer adds a legend to the selected image at once: it opens the Channel legend panel, and **Add legend to selected image** adds it (greyed out until an image is selected). No tool button adds anything by itself.

## v0.1.44 (2026-11-27)

- **The Channels panel fits its frame (PI-T2).** The min and max fields no longer run past the panel's right edge (they were 120 px wide, from a general panel rule), the sliders shrink to make room, the fields show values up to 8 characters (65535, -32768, -1234567) whole, Auto / Full range / Reset to file keep their labels on one line (the buttons go onto two rows in a narrow Inspector), and the histogram stays behind the sliders.

## v0.1.43 (2026-11-27)

- **The Inspector follows the selection (PI-T1).** Clicking straight from one object to another (an image, then another image, a vector panel or a text box) now shows the new object's name in the Inspector title at once; before, it kept the first image's name until the canvas was clicked to deselect.

## v0.1.42 (2026-11-27)

- **EPS plots as vector panels (P3-T10c).**
  - **Import Image** takes EPS files (`.eps`, `.epsf`, `.epsi`), as R, GraphPad Prism, matplotlib, gnuplot and cairo write them. FluoForge runs them with its own PostScript reader and they become vector panels, like SVG, PDF, EMF and WMF plots: vector in SVG and PDF export.
  - Lines, dashes, fills, clipping, curves, colours (grey, RGB, CMYK, indexed, spot), images and shadings are kept. Text in Helvetica, Times or Courier stays text in the Liberation face with the same widths, each word where the program places it; text in fonts the file embeds (Type 1, Type 3, TrueType) is drawn with their own outlines.
  - A file that uses something FluoForge cannot reproduce (composite fonts, unknown PostScript…) is not imported silently: a dialog lists it, to import anyway or cancel.
  - Repeating pattern fills, such as matplotlib's hatching, are now drawn as patterns in PDF and EPS plots (before, a PDF page with them was offered only as an image).
  - No new library: the PostScript and TrueType readers are FluoForge's own code.

## v0.1.41 (2026-11-27)

- **EMF and WMF plots as vector panels (P3-T10b).**
  - **Import Image** takes Windows metafiles: `.emf` and `.wmf` (and gzipped `.emz`, `.wmz`), as GraphPad Prism, Office and R's devEMF write them. They are converted to SVG and become vector panels, like SVG and PDF plots: vector in SVG and PDF export.
  - Lines, dashes, fills (solid and hatched), shapes, arcs, curves, clipping, transforms, bitmaps and text are kept; text stays text, each word where the file places it, and Symbol-font Greek becomes real Greek letters. EMF+ (GDI+) drawing is read too, so devEMF's default files work.
  - A file that uses something FluoForge cannot reproduce (colour-combining drawing modes, bitmap pattern fills…) is not imported silently: a dialog lists it, to import anyway or cancel.
  - No new library: the reader is FluoForge's own code.

## v0.1.40 (2026-11-27)

- **PDF pages as vector panels (P3-T10a).**
  - A PDF imported with **Import Image** is converted to SVG and becomes a vector panel, like an SVG plot: it stays vector in SVG and PDF export. Plots saved as PDF by R, Python or Prism no longer need to be exported again as SVG.
  - Lines, dashes, fills, transparency, clipping, curves, gradients, images inside the page (kept pixel for pixel) and rotated pages are kept. Text in Arial/Helvetica, Times or Courier stays text, in the Liberation font with the same widths; text in other fonts is drawn with the PDF's own glyph outlines, so it looks exactly the same.
  - The page dialog (for a PDF of several pages) asks how to import the page: **Vector** (the default) or **Image**, rasterised at the document's dpi as before.
  - A page that uses something a vector panel cannot reproduce faithfully (blend modes, soft masks, pattern fills, mesh gradients…) is not converted silently: a dialog lists what it uses and offers the labelled rasterised import instead.

## v0.1.39 (2026-11-26)

- **Vector panels from other tools (P3-T10).**
  - **Import Image** takes SVG plots from R, Python, Prism and other tools. A plot becomes a vector panel at its size on paper and stays vector in SVG and PDF export: its own paths and text, not a picture. It moves, resizes, rotates, crops, takes a panel letter and is saved in the project once, like an image.
  - Its text is set in the embedded Liberation fonts (Arial and other sans-serif fonts become Liberation Sans, Times Liberation Serif, Courier Liberation Mono), so the canvas and every export look the same; a message names the fonts replaced.
  - SVG files with scripts, event handlers, HTML content, animation or links to files outside them are refused with a message.
  - A PDF page can be imported as a fallback: it is rasterised at the document's dpi (a dialog asks which page) and labelled as rasterised in its name, a message and the figure check.
  - pdf.js 6.5.438 (Apache-2.0) is bundled for reading PDF pages; it is loaded only when a PDF is imported.

## v0.1.38 (2026-11-26)

- **Specific frames or slices in a series montage (P3-T9b).** The Series dialog's **Show** choice adds **Specific frames** (or **Specific slices**): type the planes as `1, 2, 5, 10` or `1, 5, 12-20`, and the panels follow your order. Mistakes are named ("Frame 130 is outside the series…") and turn **Create** off.

## v0.1.37 (2026-11-26)

- **Calibration fields with warnings (P3-T9a).**
  - The Channels panel has **Z step (µm)** for Z stacks and **Frame interval (s)** for time series, next to **Pixel size**. They start with the file's values; a typed value changes the Z and time labels, is saved with the project, and reaches every panel of a quick figure or series montage.
  - When the pixel size, Z step or frame interval is not the one in the file, a warning under the field gives the file's value, with **Use file value** to put it back.
  - The Annotate panel's **Frame interval** field is gone: the interval is set in the Channels panel only. Projects with an interval typed there keep it.
  - Image info lists the frame interval and where a typed Z step or interval came from; the figure report gives the Z step in use.

## v0.1.36 (2026-11-26)

- **Series montages (P3-T9).**
  - **Series** in the top bar turns a Z stack or time series into a strip or grid of linked panels: choose Z slices or time frames, the first and last plane and a step, a strip or a number of columns, and the gap. The dialog says how many panels and which planes before you create them.
  - Each panel is labelled with its time ("t = 1:30 min") or Z position ("z = 3.5 µm"), with the labels linked to the panel from P3-T8; they follow the panel and change with its plane.
  - The panels are views of one source, stored once. Crop, display range, LUT, gamma, invert, channel on/off, brightness and contrast are edited once for all of them, and so is the other axis (the Z display of a time series, the frame of a Z series). The montage fits the page and is one History step.
  - Replace image keeps each panel's plane; Save as template keeps each panel's place in the series.

## v0.1.35 (2026-11-26)

- **Microscopy annotations (P3-T8).**
  - Pen paths have **Open arrow** ends (a stroked chevron) besides filled ones.
  - The **Annotate** tool (`A`) works on the selected image: a click places a filled or open arrow pointing at the point, an arrowhead alone, an asterisk, or a dot, triangle or star marker, in the panel's colour (yellow by default) and size. A drag draws a dashed ROI box or ellipse with a numbered label ("ROI 1") that follows it. Marks and ROIs are linked to the image: they move with it and keep their place on it when it is resized.
  - Labels linked to an image: channel names in their colours, Z position in µm (or the projection's depth), time stamp (the frame interval read from ImageJ `finterval` or OME `TimeIncrement`, or typed once) and the magnification of an inset. They follow the image, update when the slice, frame, channel names or inset size change, keep an edited text, and go with their image.
  - The Text panel has **Superscript** and **Subscript** toggles and a **Special characters** palette (µ, °, ±, Greek letters, arrows…); every palette character is embedded in PDF in all twelve Liberation faces.
  - SVG, PDF and TIFF exports put a superscript or subscript at the same height: the SVG no longer carries a second, `baseline-shift` copy of the shift, which Chromium added to the first.
  - Changing a text box's font size keeps its superscripts and subscripts in proportion instead of resetting their size.

## v0.1.34 (2026-11-25)

- **Rulers, guides and smart snapping (P3-T7).**
  - Rulers along the canvas, in the document unit (cm, in or px), counting from each page's corner and shading the selection. The **Rulers** button shows or hides them.
  - Drag from a ruler to make a guide, drag a guide to move it, drag it onto a ruler to delete it. **Guides…** does the same by typing positions (the keyboard path).
  - Margin guides (mm), and column guides at the journal preset's column widths.
  - Objects snap to guides and to equal spacing (the same gap as two other objects, or centred between neighbours), with markers on the equal gaps. The **Snap** button turns snapping on and off.
  - Guides are saved with the project (`docProps.guides`, `docProps.layoutGuides`), follow undo, and are never exported.

### Development
- The P3-T6 test that empty frames are not exported now checks the SVG text: `buildSVG` returns an object, so the old check could not fail.

## v0.1.33 (2026-11-25)

- **Templates and image replacement (P3-T6).**
  - **Replace image…** in the selection bar, or dropping a file onto an image, swaps the image and keeps the panel: its place and size, letter, labels, grid cell, scale bar and insets. The new file is cropped from its centre to fill the frame. Inset outlines stay where they are and their insets show the new image. Scale bars are recalibrated, with a warning when the new file has no pixel size. A quick-figure row is replaced as a whole.
  - When the new file's channels have the same names as the old ones, a dialog offers to keep their settings.
  - **Save as template** saves a figure's layout, styles and labels as a `.fftemplate.json` file, every image an empty frame and no image data. **From template** opens one, or one of five built-in templates (single image with inset, split channels, 2 × 3 comparison, time series strip, Z series strip), with empty frames to drop files into.
  - Frames of a split-channel or series template fill together from one file, each with its channel, time point or Z slice. An inset frame fills from its outline.
  - Empty frames are not exported, and the figure check lists them.

## v0.1.32 (2026-11-24)

- **The page size follows the unit.** In **Create figure** and **Document Properties**, choosing another unit converts the width and height: 21 × 29.7 cm become 8.27 × 11.69 inches, or 2480 × 3508 pixels at 300 DPI. Before, the numbers stayed the same and the page changed size. The fields show two decimals but keep the exact size, so switching back gives the same numbers and applying keeps the page's pixels.

### Development
- **Pages workflow in two jobs.** `.github/workflows/pages.yml` now has a `build` job that uploads the site and a `deploy` job that publishes it. When only the deployment fails, **Re-run failed jobs** reruns just `deploy` with the artifact already uploaded, so a run no longer collects several `github-pages` artifacts. `release-regression` checks the split.

## v0.1.31 (2026-11-24)

- **Journal presets and print sizes (P3-T4).** **Create figure** offers a journal and one of its figure widths (single column, 1.5 column, double column, full page; or generic 85, 114 and 174 mm) and fills the page size in. The journals are Nature, Science, the Cell Press journals (Cell, Cancer Cell, Molecular Cell, Cell Metabolism and the others, which share one set of figure guidelines), PNAS, the Journal of Clinical Investigation, PLOS ONE and the Journal of Cell Biology, with only the values their current author guidelines state, each with its source and the date it was read. The figure check then uses the journal's text limits, and says which limits it uses. Size fields now show print units: positions and sizes in mm in the selection bar; stroke and outline widths, scale bar thickness, text border and font sizes in pt. **Preferences → Units → Size units** keeps document px. The bundled fonts are named by what they replace, for example "Liberation Sans (Arial metrics)".

### Development

- New `presets/journals.json` (format 1: families with widths in mm, optional height, text and dpi limits, formats, `source` and `checked`), `js/core/journal-presets.js` (checks, preset, page, limits; pure) and `js/ui/journal-choice.js` (the dialog's choices, loaded by `js/main.js` on demand); `docProps.journalPreset` (optional, no schema change); `activePreset()` in `js/ui/figure-check.js` reads it. New `js/core/units.js` (pure px ↔ mm/pt) and `js/ui/size-units.js` (each size field's `value` converts between the px the code uses and the unit shown; refreshed on a dpi change from `applyDocProps`); the `units.size` preference. The text panel keeps font sizes to 0.01 px instead of whole px. `fontLabel` in `js/core/preferences.js`. The Pages workflow publishes `presets/`. New `journal-presets-regression` (Node) and `print-size-regression` (browser) suites; `preferences-regression` expects the Units section.

## v0.1.30 (2026-11-24)

- **A handle to select the grid.** Clicking on a layout grid usually picked one of its panels or labels. Each grid now has a small blue **Grid** tab above its top-left corner: a click selects the grid itself, even when something lies over the tab, and a drag moves it with its panels and labels. The tab keeps its size at any zoom and is never exported. With a panel or label of a grid selected, **Select grid** in the Grid panel selects the grid too (also from the keyboard).

### Development

- `js/layout/grid.js`: the handle is drawn with the grid's guides (`gridHandleBox`, `gridAtHandle`); the canvas's `findTarget` is wrapped once so a handle finds its grid with the Select tool, after the selected object's controls. `grid-select` button in the Grid panel. Tests in `grid-regression` (real clicks and drags on the tab, zoom, other tools, Select grid, SVG export). No format change. New MANUAL screenshot of the grid, with its tab.

## v0.1.29 (2026-11-24)

- **Panel letters (P3-T3).** Select panels (or a grid) and click **Letters**: they are lettered A, B, C in reading order. The style is set once for the whole document in the Panel letters panel: upper or lower case, bold, size in pt, corner, inside or outside the panel, offset in mm and colour. Letters stay on their panel when it moves, and renumber themselves when panels are reordered, added, pasted or deleted. A panel can be skipped or given its own letter (in the panel, or by editing the letter).

### Development

- New `js/layout/letters-model.js` (pure: letter sequence, reading order by vertical overlap, skip and own text, placement), `js/layout/letters.js` (letters as text boxes with `mfcLetterFor`, panels with `mfcLetter`, style in `docProps.letterStyle`; renumbered before every History step through the new `onBeforeHistoryStep` hook in `js/core/history.js`; follow their panel through `syncAttachments`) and `js/layout/letters-panel.js`. Hooks in `canvas-events.js`, `clipboard.js` (pasted letters re-linked or unlinked). Schema 9 (`schema-8-to-9.js`, number only); format lock recorded again (format functions unchanged). New `letters-model-regression` (Node) and `letters-regression` (browser) suites; `migrations-regression` checks 8→9.

## v0.1.28 (2026-11-24)

- **Grid labels: row labels turned 90°, and a gutter between the labels and the panels.** Row labels of a layout grid now read from bottom to top along their row, centred in a band one line wide. The column and row label bands are one gutter away from the panels, so a label with a border or a background no longer touches the images. The Grid panel can switch both off or on for the selected grid. Grids made with 0.1.26 or 0.1.27 keep their layout (labels flat, no gap) until you tick the options.

### Development

- `js/layout/grid-model.js`: `labelGap` and `rowLabelTurn` in the grid (`colBandGap`, `rowBandGap`, `setLabels`; sizes, cells and resizing count the gap). `js/layout/grid.js`: turned row labels (−90°, centred), `setGridLabels`; `MFC.arrangeGrid` keeps the former layout. Grid panel checkboxes. Schema 8 (`schema-7-to-8.js` writes `labelGap: false` and `rowLabelTurn: false` into existing grids); format lock recorded again (format functions unchanged). Tests in `grid-model-regression`, `grid-regression` and `migrations-regression`. New MANUAL screenshot.

## v0.1.27 (2026-11-24)

- **Pasted Quick-figure panels are a separate montage.** Copying and pasting panels of a quick figure (also with Duplicate, or with a grid holding them) left the copies linked to the original panels: a crop or a display change on one changed both. The copies now form a montage of their own, linked to each other only.

### Development

- `js/core/clipboard.js`: `pasteSelection` gives pasted objects one new `mfcMontageGroup` per original montage (panels and headers). `montage-regression` checks it (copy of a whole montage, range and crop edits both ways, a single pasted panel).

## v0.1.26 (2026-11-24)

- **The Grid is now a real layout grid (P3-T2).** **Make grid** puts the selected images in a grid that stays on the page: rows, columns, gutters and margins in mm, and optional bands for column and row labels that belong to the grid. Drag a panel onto another cell to swap them (onto an empty cell to move it, out of the grid to take it out); drag the grid to move everything. Insert or delete rows and columns, let a cell span the empty cell next to it, and choose per panel whether it fits its cell or fills it (cropped around its centre). Typing a width in mm (or dragging the grid's side handle) rescales the panels and keeps the gutters. The grid survives saving, undo, copy and paste; exports show its panels and labels, not the grid. The previous one-shot arrangement and its placeholder "Label" boxes are gone; projects arranged with it open as before.

### Development

- New `js/layout/grid-model.js` (pure: sizes in mm, cells, labels, place/drop/swap, insert/delete rows and columns, spans, fit/fill, resize to a width), `js/layout/grid.js` (the `layoutGrid` object: layout, drag handling, guides, labels, copy and paste) and `js/layout/grid-panel.js` (the Grid panel). Wired in `canvas-events.js` (modified, moving, scaling, added, removed), `crop.js` and `selection-bar.js` (a cropped panel stays in its cell), `clipboard.js` (a grid is copied with its members; pasted links are remapped), `export.js` (the grid object is not exported), `figure-check.js`, `layers.js`, `history.js`. `MFC.arrangeGrid` keeps its signature and placement and now makes a grid.
- Project format: schema 7 (`schema-6-to-7.js`, number only) for the `layoutGrid` object and the `mfcGrid…` fields; format lock recorded again (the format functions are unchanged). New `grid-model-regression` (Node) and `grid-regression` (browser) suites; `migrations-regression` checks 6→7.

## v0.1.25 (2026-11-23)

- **Quick figure: split-channel montages in one click (P3-T1).** Select one or more images and click **Quick figure**: each image becomes a row of panels, one per channel plus the merge, with column headers naming each channel in its colour. Options: channels in colour or grey, merge first or last, the gap in mm, and which channels to include. The panels are linked views of one image, stored once in the project: a change to a channel's range, LUT, gamma or invert, to brightness or contrast, or to the crop on one panel applies to the whole row.

### Development

- New `js/image/montage.js` (`quickFigure`, `cropMontageLike`) and `js/ui/quick-figure-dialog.js`. Channel panels are built like insets (own registry entry, shared pixel arrays and `sourceId`). `js/image/comparison.js` links montage panels (`montageOf`, `montageMembers`, `withMontageMembers`; `propagate` and `withGroupMembers` reach them, a grey panel keeps grey; comparison groups still link only range, LUT and gamma). `js/image/channels.js` passes invert and brightness/contrast to the montage; `applyCrop` and `uncropImage` crop the whole row.
- Project format: schema 6 (`schema-5-to-6.js`, number only) for the `mfcMontage…` fields; format lock recorded again (the format functions are unchanged). New `montage-regression` suite; `migrations-regression` checks 5→6; `file-formats-regression` accepts schema 5 or later for the decoder check.

## v0.1.24 (2026-11-23)

- **Square crops stay square.** In the Crop tool's Square mode, resizing the region on a non-square image made it spring back to the image's rectangle. It now stays square: a side handle sets both sides, a corner resizes from the opposite corner. Square now starts from the image's shorter side, so the square fits inside the image, and a square that reaches past the image's edge is applied as a square of the part that fits instead of being cut to a rectangle.
- The crop region's Width and Height no longer count its 1 px outline (a 480 px wide image showed 481, and Apply cropped one pixel more than asked).

### Development

- `js/tools/crop.js`: `setCropSquare` and `keepCropSquare` size the square by the region's box (a different scale per axis, since the region's own width and height are the image's), keeping the side opposite the dragged handle in place; used by the `object:scaling` handler in `js/core/canvas-events.js`. The region is measured as `width × scaleX` (no outline). `applyCrop` keeps a square in Square mode. New `crop-regression` suite with real mouse drags of the handles.

## v0.1.23 (2026-11-23)

- **Channel legend tool.** Select an image and choose **Legend** (`L`): a text box lists its shown channels, each name in its channel's colour ("FLAG" in green, "WGA" in red). It is as wide as the image is displayed, right above it, or as long as it is tall, turned 90° on its left side. The Channel legend panel sets up the next legend: background (black, white or transparent), border (on by default, black) and which side of the image sizes the box. The result is an ordinary text box, not linked to the image: rename channels or change its look with the Text panel, and the legend options never overwrite those edits.

### Development

- New `js/tools/legend.js` (`addChannelLegend`, `setLegendOption`, `legendColor`, `legendEntries`; the tool interface `activate`, `deactivate`, `refreshPanel`), wired in `tool-switch.js`, `locks.js` (images stay selectable with the tool), `selection-bar.js`, `app.js` and `main.js` (panel, `L`). A legend is a plain text box (`mfcType: "text"`, no extra fields), so the saved format is unchanged. New `legend-regression` suite; `module-api-regression` checks the new tool's interface.

## v0.1.22 (2026-11-23)

- **SVG exports open at the right size in Inkscape and Illustrator.** The SVG gave its page size in pixels without a unit, which these programs read as 96 pixels per inch. A figure at 300 dpi opened about 3 times too large, and one at 600 dpi 6.25 times too large, so a PDF saved from Inkscape had a huge page with low-resolution images. The SVG now states the page's real size (for example 210 mm × 297 mm for A4); everything inside is unchanged. TIFF, PNG and PDF exports are unchanged.

### Development

- `js/export.js`: new `svgWithPhysicalSize` (exported on `MFC_EXPORT`) writes the root `width` and `height` in mm (or the document's cm or in) and keeps the `viewBox` in document pixels; `exportWith` applies it to SVG files only. `buildSVG`, rasterising, the PDF, Copy out and the stored reference SVGs are unchanged. `export-upgrades-regression` checks the exported file's size, that nothing else in it changes, how a browser sizes it, the units, and the refusal of an SVG without a viewBox.

## v0.1.21 (2026-11-23)

- **Export resolution in dpi, ppi, dpc or ppc.** The Export… dialog has a unit list next to the resolution: dots or pixels per inch, or per centimetre. Changing the unit converts the value (300 dpi is 118.11 ppc), and the limits and messages use the chosen unit. A TIFF exported per centimetre stores its resolution in pixels per centimetre; a PNG stores pixels per metre as before. The dialog remembers the unit.

### Development

- `js/ui/export-dialog.js`: `RESOLUTION_UNITS`, `dpiInUnit`; `readExportOptions` returns `dpi` (still pixels per inch) and `resolutionUnit` (`'inch'` or `'cm'`). `MFC_EXPORT.exportWith` and `buildTIFF` take `resolutionUnit`; `encodeTIFF` takes `unit: 'inch' | 'cm'` (ResolutionUnit 2 or 3). `export-upgrades-regression` checks the units, conversion, limits, the TIFF tags per centimetre, the PNG pHYs and the remembered unit.

## v0.1.20 (2026-11-23)

- **Arrowheads on curves follow the line.** On a curved arrow the head used to follow the direction of the curve at the very tip. On small or tightly bent arrows it then pointed away from the line, and could even look detached from it. The head now follows the line drawn under it: the middle of its base sits on the curve. Straight arrows are unchanged. Arrows drawn with earlier versions are fixed too, without changing the saved project.

### Development

- New `js/tools/path-arrows.js` holds the arrowhead geometry (`pathArrowGeometry`, `pathStrokeCommands`, re-exported by `js/tools/path.js`, which had grown past 600 lines). The head is aimed from the point of the path one head length (straight distance) before the tip; the line is cut where it comes within 3/4 of the head length of the tip (straight distance), at most half the path from each end. `arrowhead-regression` checks four curve shapes at three sizes and widths 6 and 10: the head's base on the curve, the line's end inside the head.

## v0.1.19 (2026-11-23)

- **Arrow lines no longer run through their arrowhead.** The line now stops inside the arrowhead, near its base, instead of running up to the tip. Before, the line showed through the head, and a round or square line cap bulged out of the narrow tip. This applies on screen and in every export, for all line caps. Arrows drawn with earlier versions are fixed too, without changing the saved project.
- **Finishing a path with a double-click no longer adds a node.** The double-click also inserted a node just before the end of the new path and opened node editing. That hidden node kept the line running into the tip of the arrowhead.

### Development

- `js/tools/path.js`: `pathStrokeCommands` shortens the line along the path by 3/4 of the arrowhead length (at most half the path), for all caps, dropping or splitting short end segments, instead of moving the end node back by half a line width for round and square caps. The double-click that finishes a path is no longer handled again as a node-inserting double-click (`takePathFinishDoubleClick`, used by `js/core/canvas-events.js`). `arrowhead-regression` checks the new ends, nodes next to a tip, the double-click finish, and that no pixel shows outside the head near the tip at widths 6 and 10.

## v0.1.18 (2026-11-21)

- **Arrowheads fixed when a path is resized.** Arrowheads shrank or grew with the path while its line kept its width, so a smaller arrow got a head thinner than its line, which seemed to grow out of the tip. They now keep their size on the page (4 × the line width, at least 10 px) at any size, when stretched unevenly and inside resized groups, on screen and in exports. With round or square caps, the line no longer sticks out past the tip. Arrows at their original size are unchanged.

### Development

- `js/tools/path.js`: `pathArrowGeometry` sizes arrowheads in page units for `strokeUniform` paths; new `pathStrokeCommands` pulls capped arrow ends back by half the line width (used when drawing, in the path's SVG, and by `js/export.js` for baked uniform strokes). New `arrowhead-regression` suite.

## v0.1.17 (2026-11-21)

- **Copy out button and right-click menu.** Copy for other software has its own button in the top bar (next to Export) and an item in the right-click menu: on an image after its display settings, on any other object (it is selected and copied), and on an empty part of a page (that page is copied). The menu also opens with the Menu key or Shift+F10. The pasteboard keeps the browser's own menu.

### Development

- `openImageMenu(x, y, copy)` builds the canvas menu for images, other objects and the page; `showCopyDialog({ scope, page })` takes what to start with. New `copy-entry-points-regression` suite; `histogram-display-regression` expects the new menu item.

## v0.1.16 (2026-11-21)

- **Copy for other software** (Export ▸ Copy for other software…, Ctrl+Shift+C): copies the page or the selection (cropped to it) to the clipboard as an SVG picture, a PNG at the chosen resolution, both, or SVG code, to paste into PowerPoint, Word, Keynote, Inkscape, Illustrator or Figma. Rendered from the source data like an export. Browsers without SVG on the clipboard (Firefox) copy the SVG code or the PNG instead and say so.

### Development

- `js/ui/copy-external.js` (`copyFigure`, `showCopyDialog`); `MFC_EXPORT.buildSVG` and `buildPNG` take `bounds` and `only` to draw a selection cropped to its box (page exports unchanged). New `copy-external-regression` suite (the clipboard is replaced by a recorder); the export menu assertion of `export-upgrades-regression` includes the new item.

## v0.1.15 (2026-11-21)

- **Export dialog** (Export ▸ Export…): format, pages (all, current or a range such as `1-3, 5`), resolution for TIFF and PNG, transparent background, TIFF compression and the figure report, with the figure check summary.
- **PNG export**, with its DPI in the file.
- **Compressed TIFF.** TIFF exports are now losslessly compressed (Deflate by default, or LZW), several times smaller, with the same pixels and resolution tags.
- **Export panels (zip)**: each image panel at source resolution as displayed, and each shown channel in grey, named from the panel letter and channel name, with the figure report and a README.

### Development

- `js/image/raster-encoders.js`: `encodeTIFF` (Deflate with pako, or LZW; horizontal predictor; RGB or RGBA), `pngWithPhys`, `readPhys`. `MFC_EXPORT` gains `buildPNG`, `parsePageRange`, `exportWith`, and `scale` and `transparent` options (the default SVG is unchanged). New `export-upgrades-regression` suite; the figure check's menu assertion follows the new menu.

## v0.1.14 (2026-11-21)

- **Snapping fixed.** A dragged object now lands exactly on the edges and centre lines of the page and of the other objects. It used to measure the object where the drag started, so it stopped a few pixels off or did not snap at all. A dashed guide shows the edge it snapped to (on screen only); Alt still moves freely; hidden objects are no longer targets.
- **Preferences** (top bar, or Ctrl+,): a window above the canvas and the panels. Snapping: on or off, to the page, to other objects, which edges (left, centre, right, top, middle, bottom), distance and guides. Text: default font, size and colour of new text boxes. Each preference is global (saved in this browser) unless *This project only* is ticked, which gives the open project its own value, saved with it and undoable.

### Development

- `js/core/preferences.js`: a registry of preferences (one entry each: key, section, label, type, default, limits, help), checked values, project value > global value > default, change events, unknown keys kept. The dialog (`js/ui/preferences-dialog.js`) builds its rows from it. Project values are an optional `docProps.preferences` (no schema change). `js/layout/snap.js`: pure `computeSnap`, live bounding boxes, guides drawn in `after:render`. New suites `snapping-regression` and `preferences-regression`.

## v0.1.13 (2026-11-21)

- **Colour-vision and grey-scale preview.** **Vision** in the top bar shows the canvas as seen with deuteranopia, protanopia or tritanopia, or in grey-scale. It is view only: the figure, the project, undo and exports do not change, and a badge over the canvas says when a preview is on.

### Development

- `js/ui/vision-preview.js` puts an SVG `feColorMatrix` filter (in `index.html`: Machado et al. 2009 at full severity, Rec. 709 luminance for grey-scale, in linear RGB) on `#canvas-scroll`. The new `vision-preview-regression` suite checks the filters by rendering colours through them, and that state, history, canvas pixels and the SVG export are unchanged.

## v0.1.12 (2026-11-21)

- **Check figure.** A new Inspector panel reviews the figure: missing scale bars and pixel sizes, red and green in one panel, panels without a label, comparison groups that diverged (error), channels with more than 1 % of pixels clipped, gamma, brightness or contrast to report, panels enlarged or below 300 dpi, text outside 5–8 pt at print size, inset outlines hidden or deleted, and objects on the pasteboard. The Export menu shows the same summary with a Review button, without blocking anything. Click a finding to select its object; dismiss one with a note, which is saved with the project and listed in the figure report.

### Development

- Each rule is a pure function in `js/image/figure-check-rules.js` over a plain context built by `js/ui/figure-check.js`. Dismissals are an optional `docProps.checkDismissals` (no schema change). `figure-report.js` exports `panelGeometry` (shared with the check) and adds `checkDismissals` to the report when there are any. The new `figure-check-regression` suite tests every rule and the panel.

## v0.1.11 (2026-11-20)

- **Figure report (Methods and adjustments).** *Export ▸ Figure report…* lists every image panel: source file name and SHA-256, dimensions, bit depth and pixel size; crop in source pixels and shape mask; Z projection, slice and frame; each channel's LUT, display range, gamma and invert; brightness and contrast; printed size and effective resolution at the document DPI. Copy the ready-made Methods paragraph, or download the report as Markdown, CSV or JSON. SVG exports embed the report of their page in `<metadata>`, PDF exports the whole report in their *Subject* property.
- The download link to the Fiji macro in import errors now works on the published site: the Pages workflow did not publish `tools/`.

### Development

- `js/ui/figure-report.js` (`window.MFC_REPORT`: `buildReport`, `toJSON`, `toMarkdown`, `toCSV`, `methodsParagraph`, `toEmbeddedJSON`). The new `figure-report-regression` suite compares the reference project's report with `tests/fixtures/reference-report.json`, `.md` and `.csv`; `node tests/run-headless.mjs --make-report` rewrites them. The reference and compat SVG comparisons leave the embedded report out (stored exports predate it).
- `release-regression` checks that the Pages workflow publishes the files the app links to.

## v0.1.10 (2026-11-20)

- **More TIFF types.** 32-bit float and signed 16-bit images open with their exact values (negative ones included), and the compositor maps them through min, max and gamma as other images. Packed 12-bit (and 1- to 15-bit) files are unpacked and report their real bit depth. RGB TIFFs (8- or 16-bit, interleaved or planar) give three channels, Red, Green and Blue, instead of only the first sample.
- **OME-TIFF.** The OME-XML of a `.ome.tif` file gives the channels, Z slices and time frames (in any dimension order), the pixel size with its unit, the Z step, channel names and colours, and the bit depth it states. Image info says where the dimensions came from.
- **Fiji macro for microscope formats.** `tools/Export_for_FluoForge.ijm` converts a folder of CZI, LIF, ND2 (or any Bio-Formats) files to OME-TIFF with their metadata. Importing a CZI, LIF or ND2 file, a BigTIFF or an unsupported sample type now says so and links to the macro.
- ImageJ hyperstacks take a channel's name from its slice labels when they are all the same.
- **Project format 5.** Each image records which TIFF reader made its channels. Projects saved by earlier versions keep the previous reader, so they open exactly as before (an RGB TIFF in an old project stays one channel).

### Development

- `js/tiff.js`: `parseOmeXml`, `pageLayout` (OME-XML, then the ImageJ header, then one channel per page), `pageSamples` (sample formats, packed bits, RGB), `decodePage` (planar files, which UTIF lays out wrongly). Only the pages an image uses are decoded. `composite-core.js`: `floatLevels` for float planes; float averages and mean projections are no longer rounded. `MFC_ERRORS.report` takes an optional `link`.
- Schema 5 with `schema-4-to-5.js` (marks every existing image `display.decoder: 1`); `MFC_TIFF.decodeFile(file, { decoder: 1 })` reproduces the reader of 0.1.9 for old projects. Format lock recorded again for schema 5 (`serializeObject` and `restoreObject` changed).
- **geotiff.js evaluated, not adopted**: see [docs/GEOTIFF-EVALUATION.md](docs/GEOTIFF-EVALUATION.md). UTIF stays for reading and writing.
- **Tests:** the new `file-formats-regression` suite and the fixtures in `tests/fixtures/formats/`, with the scripts that made them; `migrations-regression` tests `schema-4-to-5.js`; the comparison suite's schema check accepts schema 4 or later.

## v0.1.9 (2026-11-20)

- **Comparison groups.** Select images (control and treated, for example) and click **Link** in the selection bar: their channel range, LUT and gamma become linked, channel by number, so changing one image changes all of them, in one undo step. The Layers panel shows a chain icon on each member, and a ⚠ badge when the settings have diverged (after pasting display settings onto one of them); clicking it matches the group again. **Unlink** takes images out. Groups are saved with the project.
- **Project format 4.** Projects store which comparison group each image belongs to; older projects open unchanged.

### Development

- `js/image/comparison.js`: groups (`mfcCompareGroup` on images), linked edits (`propagate`), divergence and matching. Schema 4 with `schema-3-to-4.js` (number only); format lock recorded again for schema 4 (the locked functions did not change).
- **Tests:** the new `comparison-regression` suite; `migrations-regression` tests `schema-3-to-4.js`.

## v0.1.8 (2026-11-19)

- **Histogram behind the min and max sliders.** Each channel shows the histogram of the plane on screen, on a log scale, with the display range shaded. It is computed in the background.
- **Auto, Full range and Reset to file.** Three buttons under each channel's sliders. **Auto** sets the range as ImageJ's Auto and Enhance Contrast (saturated 0.35 %) do, and gives the same values. **Full range** shows the whole range of the data. **Reset to file** goes back to the range stored in the file. Each is one undo step and works on several selected images.
- **Sliders follow the data.** For 16-bit files they cover the bits the data uses (0 to 4095 for 12-bit camera images, instead of 0 to 65535); float images will use their data range.
- **Copy and paste display settings.** **Copy display** and **Paste display** in the selection bar, and a new right-click menu on images (also Menu key or Shift+F10), copy every channel's LUT, range, gamma, invert and on/off, plus brightness and contrast, from one image to others, channel by number, in one undo step.

### Development

- `js/image/composite-core.js`: `planeHistogram`, `autoRange`, `sliderLimits`, `logBins`; the worker answers `histogram` messages; `MFC_TIFF.histogram(plane)` caches one per displayed plane; the channel panel asks with `{ background: true }`, which waits until pending composites are done. `js/image/display-settings.js`: copy, paste and the image context menu.
- Channels remember the range found on import (`fileMin`, `fileMax`). It is not saved: a project decodes its source again on opening, so the project format is unchanged.
- **Tests:** the new `histogram-display-regression` suite, with Auto checked against values from ImageJ 1.54p.

## v0.1.7 (2026-11-19)

- **LUT library.** Besides the 8 single colours, channels can use viridis, cividis, magma and inferno (perceptually uniform and colour-blind safe), Fire (as in ImageJ) and inverted grey. All are generated in code.
- **LUT picker.** The colour menu is now a popover of gradient swatches grouped as "Colour-blind safe", "Classic" and "Intensity". It works with the keyboard (arrows, Enter, Escape) and applies to every selected image.
- **LUTs from ImageJ files.** A LUT in an ImageJ TIFF is now compared in full with the library, so Fire or viridis are recognised (Fire used to open as grey). A LUT that matches nothing is kept with the project and offered as "From file"; Image info says so.
- **Calibration bar.** A new ▮ button on each channel adds a bar showing that channel's colour table from its min to its max, with both values as labels. It follows the channel's range, LUT, gamma and invert, and is saved, undone and exported like any object (frame and labels as vectors, the gradient as a small image).
- **Project format 3.** Projects store the new LUT names, a file's own LUT and calibration bars; older projects open unchanged.

### Development

- `js/image/luts.js`: the LUT library (matplotlib 3.9.2 tables for viridis, magma, inferno and cividis; ImageJ's Fire control points); the compositor reads every table from it. `js/tools/calibration-bar.js`: the calibration bar.
- Licences: `assets/vendor/LICENSE-mpl-colormaps.txt` (CC0) and `LICENSE-matplotlib.txt`, listed in THIRD-PARTY-NOTICES.md.
- **Tests:** the new `lut-calibration-regression` suite; `migrations-regression` tests `schema-2-to-3.js`; the colour checks in `v024-regression` and `ui-fixes-regression` now use the popover.

## v0.1.6 (2026-11-19)

- **Gamma and invert per channel.** Each channel in the Channels panel has a **gamma** field (0.1 to 5, default 1) and an **invert** box. Like *min* and *max* they change only the display, never the data; they apply to every selected image, appear in the History panel and are saved with the project.
- **Smoother, faster colours.** The colours of an image are now computed in background workers, so dragging a slider stays smooth: a 4096 px, 4-channel image updates in about 55 ms (Chromium) and the page never freezes. A slider drag redraws at most once per screen frame.
- **No moiré when shrinking.** An image shown or exported smaller than its pixels is now averaged down (each pixel is the mean of the source pixels it covers) instead of sampled, so fine regular detail no longer turns into false patterns. Images shown at their size or larger are unchanged: every source pixel stays a sharp square.
- **Colours computed the Fiji and QuPath way.** Each channel's value is mapped to one of 256 levels of its colour (a 256-entry LUT), and the channels are added as whole numbers. Compared with 0.1.5, at 1:1 a 16-bit image can differ by 1 level out of 255 in a few pixels: where two channels add up at an exact rounding tie (0.05 % of the values in the reference figure), and in the green half of orange. 8-bit images and single grey, red, green, blue, cyan, magenta and yellow channels are identical.
- **Project format 2.** Projects store each channel's gamma and invert flag; older projects are converted on opening (`schema-1-to-2.js`) and keep their original version on the first save.

### Development

- `js/image/composite-core.js` holds the compositor as pure functions (LUTs, level tables, area averaging, Z projection), run in a pool of up to 4 module workers (`js/image/composite-worker.js`), each compositing a band of rows, or on the main thread when workers are unavailable. Pixel data is copied to the workers once; they keep the resampled preview planes, so a display change sends no pixels.
- `MFC_TIFF.composite()` and `MFC_TIFF.selectPlane()` are asynchronous; `MFC_TIFF.whenIdle()` waits for pending composites.
- The reference exports (`tests/fixtures/reference.svg`, `.tif`, `.pdf`) were re-exported from the unchanged reference project: 191 of 393,660 colour values in its three 16-bit TIFF panels changed by 1 level (above).
- The import memory estimate now includes the copy of the shown planes sent to the workers.
- **Tests:** the new `compositor-regression` suite; `migrations-regression` tests `schema-1-to-2.js`.

## v0.1.5 (2026-11-18)

- **Old projects open in every new version, and this is now tested.** Every project saved by FluoForge 0.1.0 or later, and the older `.mfcproj.json`, gzip and `.mfcproj.zip` formats, must open, look the same and export the same in every later version.
- **Your original is kept.** The first time you save a project that had to be converted from an older format, the version you opened stays in the file unchanged, and the converted figure is saved as a new version next to it (**Versions** lists both).
- **Projects from a newer FluoForge open.** This version loads what it understands and says "Saved by FluoForge v…; some content may not display". When you save, what it did not understand is kept unchanged. Export refuses with a clear message rather than leave anything out.
- **Damaged images inside a project are detected.** Each image in a project is named after its SHA-256 checksum; a copy whose bytes no longer match is refused with a message naming the image.
- **Recovery drafts no longer miss a change.** When a draft was requested while the background draft save was still running (every 15 s), the request was skipped. Creating a new figure or restoring a version could then replace the figure without a draft of your latest changes. Draft saves now wait for each other, and the latest state is always saved. This also caused an occasional test failure on GitHub.

### Development

- **Project format documented:** `docs/PROJECT-FORMAT.md` describes `manifest.json`, `versions/` and `sources/`, every object type and its saved fields, and every format change with its date and version.
- **Migrations:** `state.schema` is the format version. Each format change adds one pure migration in `js/migrations/` (`schema-<n>-to-<n+1>.js`), and opening, restoring a version and recovering a draft run the chain up to the current schema. The legacy loaders now produce schema 0, and their two remaining fixes (a v0.18 scale bar's length from its label, inset outlines in source pixels) are `schema-0-to-1.js`.
- **Fixture library:** `tests/compat/` holds the reference figure saved by every release from v0.1.0 (built by that release with `npm run compat-fixture`), and the legacy formats, each with an `expected.json` and its SVG export. The rewritten `compat-regression` suite checks all of them.
- **Format lock:** `tests/compat/format-lock.json` records `serializeObject`, `restoreObject` and `captureState`. Changing one fails `npm test` until a migration is added or the lock is updated with an explanation.

- **One version number.** The version is written only in `js/core/state.js` (`MFC_VERSION`). The new `npm run release` script (`scripts/release.mjs`) copies it into the `?v=` cache-busting strings of `index.html`, `package.json` and `package-lock.json`, and dates this changelog's "Unreleased" notes. `npm test` fails if any copy differs, and names the file and line.
- **Documentation split.**
  - The README now keeps only the pitch, a screenshot, the live link and a quick start.
  - The test instructions moved to `CONTRIBUTING.md`, with a table of every test suite and the release steps.
  - The feature details that were only in the README moved to `docs/MANUAL.md`.
- **Tests:** the new `tests/release-regression.mjs` (run by `npm test`) checks the release script on a copy of the repository and checks that every link in the README, CONTRIBUTING, CHANGELOG and the manual leads to an existing file and heading.

## v0.1.4 (2026-11-18)

- **Unexpected errors are shown.** A script error or an unhandled promise rejection now shows a message that stays until dismissed.
  - **Copy details** copies a report: message, place, version, browser and stack.
  - The figure stays editable, and a stuck "Saving…" overlay is closed. Nothing is printed to the console unless `?debug=1` is on.
- **Damaged files are refused clearly.** Instead of a decoder error, a bad TIFF gives a message saying why, and nothing is added to the figure:
  - "*name* is not a TIFF file";
  - "*name* is empty";
  - "*name* is damaged or incomplete: page 2 of 3 has 1234 of its 9437184 bytes of pixel data…".
  - Import errors use the same message with **Copy details**.
- **Memory warning.** Before decoding, FluoForge estimates the memory an image needs (width × height × planes × bytes per sample, plus one RGBA composite). If that is more than the browser seems to have left, it asks first. Declining imports nothing.
- **Browser storage.**
  - The project panel shows the storage used and available, next to the recovery status.
  - After the first recovery draft, FluoForge asks the browser to keep its data (`navigator.storage.persist()`).
  - A full IndexedDB gives a clear message and a one-time notice. Editing and saving to a file keep working, and drafts resume when space is back.
- **Tests:** the new `errors-storage-regression` suite covers the error handlers, five kinds of damaged TIFF, the memory warning, a full IndexedDB and the storage line.

## v0.1.3 (2026-11-18)

- **Projects are saved as `.fluoforge`.** It is the same zip format as before (`manifest.format` is `"FluoForge"`); only the file name changes. Older projects keep opening: `.mfcproj.zip`, `.mfcproj.json` and `.gz`.
- **Open project** in Chrome and Edge now also offers the older `.json` and `.gz` project files, not only `.mfcproj.zip`.
- **Tests:**
  - New fixture `tests/compat/v0.1.0-project.mfcproj.zip`, saved by FluoForge 0.1.0.
  - The new `compat-regression` suite opens it and the legacy `main-v0.22` project, saves each as `.fluoforge` (through the file picker and through the download fallback) and checks that they reopen identically.

## v0.1.2 (2026-11-18)

- **Image info.** A new **Image info** button in the Channels panel shows what was read from the selected image's file: format, dimensions, bit depth, channels with their display range and its source, Z slices, time frames and Z step, pixel size and its source, and the raw ImageJ header. It also explains when an ImageJ header does not match the number of pages.
- **Quiet import.** Importing an image no longer prints the TIFF metadata to the browser console. The detailed log is still available: open the app with `?debug=1`, or set `localStorage.fluoforgeDebug` to `1` (new `js/debug.js` logger).
- **Tests:** the new `image-info-regression` suite checks the quiet import, the debug switch and the dialog's content and keyboard behaviour.

### Development

- **Headless tests:** `npm test` runs every regression suite in Chromium and Firefox with Playwright. It also compares the SVG, TIFF and PDF exports of a reference figure (`tests/fixtures/reference.mfcproj.zip`) with stored references.
- **Test images:** they are generated in Node (`tests/generate-fixtures.mjs`), so the tests no longer need Python.
- **GitHub Actions:** the tests run on every push and pull request, and `main` deploys to GitHub Pages.
- **ES modules (P1-T3):**
  - The editor now loads from one module entry, `js/app.js`, which publishes the same `window.MFC` API as before.
  - `canvas-app.js` (3,375 lines) is split into 21 modules: `js/core/` (state, canvas events, history, pages, zoom, clipboard), `js/image/` (import, channels), `js/tools/` (crop, text, shape, path, inset, scale bar, tool switching), `js/layout/` (align, grid, snap) and `js/ui/` (layers, selection bar, locks). None is longer than 600 lines.
  - Each tool exports `activate`, `deactivate` and `refreshPanel`, which tool switching calls in the same order as before.
  - The app must be served over HTTP, as the README already says. Opening `index.html` directly from disk (`file://`) no longer works, because browsers do not load modules from `file://`.
- **New tests:**
  - `module-api-regression` checks that `MFC` keeps exactly its 121 names, that no global name appears or disappears, that no module is longer than 600 lines, and that every tool exports `activate`, `deactivate` and `refreshPanel`.
  - The reference check now also requires the SVG export to be byte-identical to `reference.svg`, after renumbering Fabric's clip-path ids.
- **No change to the app.**

## v0.1.1 (2026-11-18)

- **Works offline.**
  - Fabric.js, UTIF.js, jsPDF and JSZip now live in `assets/vendor/` with their licence files, instead of loading from cdnjs and jsDelivr.
  - `assets/vendor/VERSIONS.md` pins every vendored library by version, source URL and SHA-256.
- **No third-party requests.** A strict Content-Security-Policy `<meta>` tag lets the page load only its own files.
- **Legacy projects under the new policy.** Projects with images embedded as `data:` URLs (the v0.18-era format) are decoded directly instead of through `fetch()`, which the policy blocks. They open as before.
- **Fabric version corrected.** The copy loaded from cdnjs under the 5.3.0 path is Fabric 5.1.0, so the vendored file and the notices now say 5.1.0. The code itself is unchanged.

## v0.1.0 (2026-11-17)

### Licence

- FluoForge is now licensed under the **GNU Affero General Public License v3.0 only** (AGPL-3.0-only), replacing the MIT licence. `LICENSE` holds the official AGPL-3.0 text.
- A separate commercial licence is available from the copyright holder for organisations; see `COMMERCIAL-LICENSE.md` (draft).
- Every source file now starts with an `SPDX-License-Identifier: AGPL-3.0-only` header and a copyright line.
- `THIRD-PARTY-NOTICES.md` lists the bundled and CDN-loaded libraries and fonts, with their versions, licences and sources.
- Outside contributions need a signed Contributor License Agreement. See `CONTRIBUTING.md`, `CLA.md` (draft) and the pull request template.

### App

- Clicking the FluoForge name in the top bar opens an **About** dialog. It shows:
  - the version and copyright;
  - the licence;
  - a link to the source code of the running version;
  - links to the commercial licence and the third-party notices.
- The version restarts at 0.1.0 for the new repository.

## Before v0.1.0

FluoForge was developed in an earlier repository (versions up to v0.24) before the history was restarted at 0.1.0 on 2026-11-17; that history is not part of this repository. Projects saved by those versions keep opening:

- `.mfcproj.zip` projects (the v0.22 format), covered by `tests/compat/main-v0.22-project.mfcproj.zip`;
- `.mfcproj.json` and gzip projects from v0.18–v0.19, covered by the synthetic projects in `tests/v024-regression.js` and `tests/project-export-regression.js`.
