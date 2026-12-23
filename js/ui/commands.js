/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The editor's commands (P4-T2), in the action registry (js/core/actions.js) beside the right-click menu's
   actions (js/ui/context-actions.js). The menu bar takes each item's label, shortcut, title and availability
   from here (its items name an action with data-action); the keyboard shortcuts, the command palette (Ctrl+K)
   and the shortcut sheet (?) are built from the same entries.

   A command that stands for a control (control: its id) runs by clicking it, so it does exactly what the
   control does; the others run a function. */

import { actionById, registerAction } from '../core/actions.js';
import { copySelection, pasteSelection } from '../core/clipboard.js';
import { pageIndexForBox } from '../core/pages.js';
import { canvas, currentTool } from '../core/state.js';
import { currentPageIndex, scrollToAnchor, zoomToAll } from '../core/zoom.js';
import { flipState } from '../layout/flip.js';
import { setTool } from '../tools/tool-switch.js';
import { layerObjects, selectLayer } from './layers.js';
import { cycleVisionPreview, setVisionPreview } from './vision-preview.js';
import { movePanel, panelName, panelPlace, PANEL_IDS } from './dock.js';
import { openPalette, openShortcutSheet } from './palette.js';
import { openSampleFigure, startTourOnFigure } from './first-run.js';

let rank = 0; // the order of the palette and the sheet within a menu: the menu's order
const command = (category, id, label, more = {}) => registerAction({ id, label, category, menu: false, rank: rank++, ...more });

// ---------------- File ----------------
command('File', 'file.new', 'New figure…', { control: 'btn-new-document', global: true, title: 'A new figure: its name, journal, size, resolution and pages' });
command('File', 'file.new-from-template', 'New from template…', { control: 'btn-new-from-template', global: true,
  title: 'New figure from a template: yours, five built-in layouts or a template file, with empty frames to drop images into' });
command('File', 'file.open', 'Open project…', { control: 'btn-load-project', global: true, title: 'Open a FluoForge project' });
command('File', 'file.open-sample', 'Open sample figure', { global: true, run: () => openSampleFigure(),
  title: 'A ready-made figure from a bundled three-channel sample image, to try things out (a new, unsaved figure)' });
command('File', 'file.save', 'Save project', { control: 'btn-save-project', keys: ['Ctrl+S'], title: 'Save project (overwrites the file you picked, if supported)' });
command('File', 'file.save-as', 'Save as…', { control: 'btn-save-project-as', keys: ['Ctrl+Shift+S'], title: 'Save to a new file or location, as a new version' });
command('File', 'file.versions', 'Versions…', { control: 'btn-versions', title: 'Versions of this project kept in this browser' });
command('File', 'file.save-template', 'Save as template…', { control: 'btn-save-template',
  title: 'Save this figure\'s layout, styles and labels as a template, in a file or in this browser, without any image data' });
command('File', 'file.import', 'Import images and plots…', { control: 'btn-import', global: true,
  title: 'Import TIFF, JPEG, PNG or BMP images, SVG, PDF, EPS, EMF or WMF plots (they stay vector)' });
command('File', 'file.document', 'Document settings…', { control: 'btn-docprops',
  title: 'Document settings: name, page size, unit, resolution and pages, and the save state' });
command('File', 'file.preferences', 'Preferences…', { control: 'btn-preferences', keys: ['Ctrl+,'], global: true, anywhere: true,
  title: 'Preferences: snapping, default text and more, globally or for this project only' });

// ---------------- Edit ----------------
command('Edit', 'edit.undo', 'Undo', { control: 'btn-undo', keys: ['Ctrl+Z'], title: 'Undo the last change' });
command('Edit', 'edit.redo', 'Redo', { control: 'btn-redo', keys: ['Ctrl+Y', 'Ctrl+Shift+Z'], title: 'Redo the change undone last' });
command('Edit', 'edit.copy', 'Copy', { keys: ['Ctrl+C'], keepDefault: true, enabled: ctx => ctx.objects.length > 0,
  title: 'Copy the selection, to paste it in this figure or another', run: () => copySelection() });
command('Edit', 'edit.paste', 'Paste', { keys: ['Ctrl+V'], dispatch: false,
  title: 'Paste what was copied: objects copied in FluoForge, or a picture or plot copied in another application', run: () => pasteSelection() });
command('Edit', 'edit.duplicate', 'Duplicate', { control: 'btn-duplicate', keys: ['Ctrl+D'], title: 'Duplicate the selected objects, a little offset' });
command('Edit', 'edit.select-all', 'Select all on the page', { keys: ['Ctrl+A'],
  title: 'Select every object of the page in view (locked and hidden ones stay out)', run: selectAllOnPage });
command('Edit', 'edit.next-object', 'Select the next object', { keys: ['Tab'], scope: 'canvas',
  title: 'Select the next object, in the Layers panel\'s order (Tab, while the canvas has the keyboard focus; after the last one Tab leaves the canvas)',
  run: () => cycleObjects(1) });
command('Edit', 'edit.previous-object', 'Select the previous object', { keys: ['Shift+Tab'], scope: 'canvas',
  title: 'Select the previous object, in the Layers panel\'s order (Shift+Tab, while the canvas has the keyboard focus)', run: () => cycleObjects(-1) });
command('Edit', 'edit.copy-external', 'Copy for other software…', { control: 'btn-copy-external', keys: ['Ctrl+Shift+C'],
  title: 'Copy the page or the selection to the clipboard as an SVG picture, a PNG or SVG code, to paste into PowerPoint, Word, Inkscape, Illustrator or Figma' });

// ---------------- View ----------------
command('View', 'view.zoom-in', 'Zoom in', { control: 'zoom-in', keys: ['+', '='], title: 'Zoom in, centred on the selection, if any' });
command('View', 'view.zoom-out', 'Zoom out', { control: 'zoom-out', keys: ['-', '_'], title: 'Zoom out, centred on the selection, if any' });
command('View', 'view.actual-size', 'Actual size (100 %)', { control: 'zoom-reset', keys: ['Ctrl+1', '0'], title: 'Zoom to 100 %' });
command('View', 'view.fit-page', 'Fit page', { control: 'zoom-page', keys: ['Ctrl+0'], title: 'Zoom so the page in view fits, centred' });
command('View', 'view.fit-all', 'Fit all', { keys: ['Shift+1'], title: 'Zoom to see the pages and every object, also one far from the page', run: () => zoomToAll() });
command('View', 'view.fit-selection', 'Fit selection', { control: 'zoom-selection', keys: ['Shift+2'], title: 'Zoom to fit the selection' });
command('View', 'view.rulers', 'Rulers', { control: 'btn-rulers', title: 'Show or hide the rulers (in the document unit); drag from a ruler onto the page to make a guide' });
command('View', 'view.snapping', 'Snapping', { control: 'btn-snap',
  title: 'Snapping on or off: to the page, objects, guides and equal spacing while dragging (hold Alt to move freely once); details in Preferences' });
command('View', 'view.guides', 'Guides…', { control: 'btn-guides', title: 'Guides: add, move and delete guides by position, show or hide them, margin and journal column guides' });
for (const [mode, label, title] of [['normal', 'Normal', 'Normal colours'], ['deuteranopia', 'Deuteranopia', 'As seen without green cones'],
  ['protanopia', 'Protanopia', 'As seen without red cones'], ['tritanopia', 'Tritanopia', 'As seen without blue cones'], ['greyscale', 'Grey-scale', 'In grey-scale']])
  command('View', 'view.vision-' + mode, label, { long: 'Colour-vision preview: ' + label, global: true, run: () => setVisionPreview(mode),
    title: title + '. View only: the figure, the project and exports do not change' });
command('View', 'view.vision-next', 'Next colour-vision preview', { keys: ['Shift+V'], run: () => cycleVisionPreview(),
  title: 'The next colour-vision preview: Normal, deuteranopia, protanopia, tritanopia, grey-scale (view only)' });
for (const [theme, label] of [['light', 'Light · Lavender'], ['sage', 'Light · Sage'], ['dark', 'Dark · Plum'], ['slate', 'Dark · Slate']])
  command('View', 'view.theme-' + theme, label, { long: 'Theme: ' + label, global: true, title: 'The ' + label + ' theme (remembered in this browser)',
    run: () => MFC_UI.applyTheme(theme) });
command('View', 'view.dock-icons', 'Left side as icons', { control: 'view-dock-icons', global: true,
  title: 'Show the panels kept open on the left as a column of icons; each opens beside it' });
command('View', 'view.reset-panels', 'Reset panel layout', { control: 'view-reset-panels', global: true,
  title: 'Put every panel back where it was, unfolded (the Default workspace): the panels show in Properties when needed, Layers and History in their tabs' });
command('View', 'view.workspace-save', 'Save workspace as…', { control: 'view-workspace-save', global: true,
  title: 'Save where the panels are, their widths and which are folded, under a name' });
command('View', 'view.workspace-manage', 'Manage workspaces…', { control: 'view-workspace-manage', global: true,
  title: 'Rename, delete, export or import workspaces' });
command('View', 'view.tour', 'Take the tour', { global: true, run: () => startTourOnFigure(),
  title: 'Five short steps: import, channels, quick figure, scale bar and export (with no figure open, on the sample figure)' });
command('View', 'view.palette', 'Command palette…', { keys: ['Ctrl+K'], global: true, palette: false,
  title: 'Find any command by typing part of its name, and run it', run: () => openPalette() });
command('View', 'view.shortcuts', 'Keyboard shortcuts…', { keys: ['?'], global: true,
  title: 'Every keyboard shortcut and mouse gesture, by menu', run: () => openShortcutSheet() });

// ---------------- Arrange ----------------
for (const [key, label, icon, title] of [['left', 'Align left', 'i-align-left', 'Align the left edges'],
  ['hcenter', 'Centre horizontally', 'i-align-hcenter', 'Centre the objects horizontally on one another'], ['right', 'Align right', 'i-align-right', 'Align the right edges'],
  ['top', 'Align top', 'i-align-top', 'Align the top edges'], ['vcenter', 'Centre vertically', 'i-align-vcenter', 'Centre the objects vertically on one another'],
  ['bottom', 'Align bottom', 'i-align-bottom', 'Align the bottom edges'], ['distH', 'Distribute horizontally', 'i-dist-h', 'Equal spaces between the objects, left to right'],
  ['distV', 'Distribute vertically', 'i-dist-v', 'Equal spaces between the objects, top to bottom']])
  command('Arrange', 'arrange.align-' + key, label, { control: 'align-' + key, icon, title });
// Flip (P7-T3): no shortcut by default (Shift+V is the colour-vision preview); greyed, with why, for a text alone.
command('Arrange', 'arrange.flip-horizontal', 'Flip horizontal', { control: 'obj-flip-h', icon: 'i-flip-h', title: () => flipState('h').title });
command('Arrange', 'arrange.flip-vertical', 'Flip vertical', { control: 'obj-flip-v', icon: 'i-flip-v', title: () => flipState('v').title });
command('Arrange', 'arrange.group', 'Group', { control: 'btn-group', keys: ['Ctrl+G'], title: 'Group the selected objects into one' });
command('Arrange', 'arrange.ungroup', 'Ungroup', { control: 'btn-ungroup', keys: ['Ctrl+Shift+G'], title: 'Ungroup the selected group' });
command('Arrange', 'arrange.crop-to-shape', 'Crop to shape', { control: 'btn-crop-shape',
  title: 'Crop the selected image (or object) to the selected closed shape: box, ellipse or closed path' });
command('Arrange', 'arrange.grid', 'Grid…', { control: 'btn-grid', title: 'Arrange selected (or all) images into a grid with header labels' });
command('Arrange', 'arrange.letters', 'Panel letters…', { control: 'btn-letters',
  title: 'Panel letters: letter the selected panels (or the panels of a selected grid) A, B, C in reading order; they renumber themselves' });
command('Arrange', 'arrange.lock-position', 'Lock position', { control: 'obj-position-lock', title: 'Lock or unlock the position and size of the selected objects' });
command('Arrange', 'arrange.add-page', 'Add page', { control: 'btn-add-page', title: 'Add a page after the last one (multi-page figure)' });
// The stacking order and the layer lock are the right-click menu's actions, given a category and keys here.
/** Adds to an action of the right-click menu (in place: that menu keeps its order); `after`: listed after that command. */
const extend = (id, more, after = null) => { const a = actionById(id); if (a) registerAction({ ...a, ...more, ...(after ? { rank: actionById(after).rank + 0.5 } : {}) }); };
extend('bring-forward', { category: 'Arrange', keys: ['Ctrl+]'] }, 'arrange.crop-to-shape');
extend('send-backward', { category: 'Arrange', keys: ['Ctrl+['] }, 'arrange.crop-to-shape');
extend('bring-to-front', { category: 'Arrange', keys: ['Ctrl+Shift+]'] }, 'arrange.crop-to-shape');
extend('send-to-back', { category: 'Arrange', keys: ['Ctrl+Shift+['] }, 'arrange.crop-to-shape');
extend('lock', { category: 'Arrange', long: 'Lock (cannot be selected)' }, 'arrange.lock-position');
extend('delete', { category: 'Edit', keys: ['Delete', 'Backspace'] }, 'edit.duplicate');
extend('duplicate', { keys: ['Ctrl+D'] }); // shown in the right-click menu; Edit ▸ Duplicate is the command
extend('zoom', { keys: ['Shift+2'] });
extend('copy-external', { keys: ['Ctrl+Shift+C'] });
extend('group', { shortcut: ctx => (ctx.active && ctx.active.type === 'group' ? 'Ctrl+Shift+G' : 'Ctrl+G') });

// ---------------- Image ----------------
command('Image', 'image.replace', 'Replace image…', { control: 'obj-replace-image', title: 'Replace the selected image with another file, or fill the selected empty frame' });
command('Image', 'image.quick-figure', 'Quick figure…', { control: 'btn-quick-figure',
  title: 'Quick figure: each selected image becomes a row of linked panels, one per channel plus a merge, with column headers' });
command('Image', 'image.series', 'Series montage…', { control: 'btn-series',
  title: 'Series montage: the selected Z stack or time series becomes a strip or grid of linked panels, one per slice or frame, labelled with its position or time' });
command('Image', 'image.view3d', 'Add 3D view', { control: 'ch-add-view3d', title: 'Add a 3D view of the selected Z stack next to it' });
command('Image', 'image.ortho', 'Add orthogonal views', { control: 'ch-add-ortho', title: 'Add orthogonal views (XY, XZ, YZ) of the selected Z stack next to it' });
command('Image', 'image.copy-display', 'Copy display settings', { control: 'obj-copy-display',
  title: 'Copy the display settings of the selected image: each channel\'s LUT, min, max, gamma, invert and on/off, and its brightness and contrast' });
command('Image', 'image.paste-display', 'Paste display settings', { control: 'obj-paste-display', title: 'Paste the copied display settings on the selected images' });
command('Image', 'image.link', 'Link for comparison', { control: 'obj-link-compare',
  title: 'Link the selected images as a comparison group (for example control versus treated): their channel range, LUT and gamma stay equal, channel by number' });
command('Image', 'image.unlink', 'Unlink', { control: 'obj-unlink-compare', title: 'Take the selected images out of their comparison group' });
command('Image', 'image.adjust-crop', 'Adjust crop', { control: 'obj-adjust-crop', title: 'Adjust the crop of the selected image without uncropping it' });
command('Image', 'image.uncrop', 'Uncrop', { control: 'obj-uncrop', title: 'Restore the selected image to its full, uncropped frame' });
command('Image', 'image.release-clip', 'Remove shape crop', { control: 'obj-release-clip', title: 'Remove the shape crop and give the shape back as an editable shape' });
command('Image', 'image.info', 'Image info…', { control: 'btn-image-info', title: 'Image info: dimensions, bit depth, channels, Z and T, pixel size and its source' });

// ---------------- Export ----------------
command('Export', 'export.dialog', 'Export…', { control: 'export-dialog', keys: ['Ctrl+E'],
  title: 'Choose the format, pages, resolution, transparent background, TIFF compression and whether to include the figure report' });
command('Export', 'export.tiff', 'Export TIFF (flattened RGB)', { control: 'export-tiff', title: 'Every page as a TIFF at the document resolution (Deflate-compressed)' });
command('Export', 'export.png', 'Export PNG', { control: 'export-png', title: 'Every page as a PNG at the document resolution' });
command('Export', 'export.svg', 'Export SVG', { control: 'export-svg', title: 'Every page as an SVG' });
command('Export', 'export.pdf', 'Export PDF', { control: 'export-pdf', title: 'All pages in one PDF' });
command('Export', 'export.panels', 'Export panels (zip)…', { control: 'export-panels',
  title: 'A zip with each image panel at source resolution as displayed, and each shown channel in grey, named from the panel letter and channel name' });
command('Export', 'export.report', 'Figure report…', { control: 'export-report',
  title: 'Methods and adjustments: source files, crop, projection, channel display settings and effective resolution of every panel, as Markdown, CSV or JSON, with a Methods paragraph' });

// ---------------- Tools ----------------
for (const [tool, label, key] of [['select', 'Select tool', 'V'], ['hand', 'Hand tool', 'H'], ['crop', 'Crop tool', 'C'], ['inset', 'Inset tool', 'I'],
  ['text', 'Text tool', 'T'], ['scalebar', 'Scale bar tool', 'S'], ['legend', 'Panel label tool (channel and condition labels)', 'L'], ['annotate', 'Annotate tool (arrows and markers)', 'A'],
  ['shape', 'Shape tool', 'R'], ['path', 'Pen / Path tool', 'P'], ['freehand', 'Freehand tool', 'B']])
  command('Tools', 'tool.' + tool, label, { control: 'tool-' + tool, keys: [key], title: label });

// ---------------- Panels (kept open on the left or put back, P4-T1) ----------------
for (const id of PANEL_IDS)
  command('Panels', 'panel.' + id, () => (panelPlace(id) === 'home' ? `Keep ${panelName(id)} open on the left` : `Put ${panelName(id)} back`),
    { global: true, title: 'Keep this panel open on the left whatever is selected, or put it back where it was', run: () => movePanel(id, panelPlace(id) === 'home' ? 'left' : 'home') });

// ---------------- gestures: lines of the shortcut sheet only ----------------
const gesture = (category, id, label, keys) => registerAction({ id, label, keys, category, gesture: true, menu: false });
gesture('Canvas', 'gesture.pan', 'Pan the view (any tool)', ['Space+drag', 'Middle-button drag']);
gesture('Canvas', 'gesture.wheel-zoom', 'Zoom around the selection or the pointer', ['Ctrl+wheel']);
gesture('Canvas', 'gesture.nudge', 'Nudge the selection by 1 px / 10 px', ['Arrow keys', 'Shift+arrow keys']);
gesture('Canvas', 'gesture.free-move', 'Move without snapping', ['Alt while dragging']);
gesture('Canvas', 'gesture.constrain', 'Square or circle; 45° for paths and rotation', ['Shift while drawing']);
gesture('Canvas', 'gesture.contained', 'Select only what is fully inside the rectangle', ['Ctrl while dragging a rectangle']);
gesture('Canvas', 'gesture.context-menu', 'The right-click menu of the selection (or of the page)', ['Menu key', 'Shift+F10']);
gesture('Canvas', 'gesture.pen-finish', 'Pen tool: finish / cancel the path', ['Enter', 'Escape']);
gesture('Canvas', 'gesture.shape-finish', 'Shape tool: drop the shape being drawn / back to the Select tool', ['Escape']);
gesture('Canvas', 'gesture.pen-snap', 'Pen tool: snap to nodes and object edges; editing nodes: break a smooth node', ['Ctrl', 'Alt']);
gesture('Panels', 'gesture.panel-sides', 'On a panel\'s title: keep it open on the left / at the top of Properties', ['Alt+←', 'Alt+→']);
gesture('Panels', 'gesture.panel-order', 'On a panel\'s title: move it up or down its side / put it back', ['Alt+↑', 'Alt+↓', 'Alt+Backspace']);
gesture('Panels', 'gesture.menus', 'In the menu bar: move between the menus, open one, choose, close', ['← →', '↓ or Enter', 'Esc']);

// ---------------- what the commands do ----------------
const SELECTING = ['select', 'scalebar', 'legend'];
/** Ctrl+A: every object of the page in view that can be selected (not locked, not hidden). */
export function selectAllOnPage() {
  if (!SELECTING.includes(currentTool)) setTool('select');
  const page = currentPageIndex();
  const objects = layerObjects().filter(o => o.visible !== false && !o.mfcLocked && pageIndexForBox(o.getBoundingRect(true, true)) === page);
  canvas.discardActiveObject();
  if (objects.length) canvas.setActiveObject(objects.length === 1 ? objects[0] : new fabric.ActiveSelection(objects, { canvas }));
  canvas.requestRenderAll();
}

/** Tab / Shift+Tab on the canvas: the next or previous object in the Layers panel's order (front first), brought
    into view. Past either end nothing is selected and false is returned: the key then moves the focus on. */
export function cycleObjects(step) {
  if (!SELECTING.includes(currentTool)) setTool('select');
  const list = layerObjects().slice().reverse().filter(o => o.visible !== false && !o.mfcLocked);
  const active = canvas.getActiveObject(), at = active && active.type !== 'activeSelection' ? list.indexOf(active) : -1;
  const next = at < 0 ? (step > 0 ? 0 : list.length - 1) : at + step;
  if (!list.length || next < 0 || next >= list.length) { canvas.discardActiveObject(); canvas.requestRenderAll(); return false; }
  selectLayer(list[next]);
  const object = list[next], wrap = document.getElementById('canvas-wrap'), r = wrap.getBoundingClientRect(), upper = canvas.upperCanvasEl.getBoundingClientRect();
  const box = object.getBoundingRect(), k = upper.width / canvas.getWidth();
  const left = upper.left + box.left * k, top = upper.top + box.top * k, right = left + box.width * k, bottom = top + box.height * k;
  if (left < r.left || top < r.top || right > r.right || bottom > r.bottom) {
    const c = object.getCenterPoint();
    scrollToAnchor({ doc: { x: c.x, y: c.y }, view: { x: wrap.clientWidth / 2, y: wrap.clientHeight / 2 } });
  }
  return true;
}
