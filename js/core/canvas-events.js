/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Canvas set-up and events: creates the Fabric canvas, wires its object and mouse events, and passes pointer events to the active tool. */

import { history, pushHistory } from './history.js';
import { canvas, currentTool, documentOpen, isHelper, setCanvas } from './state.js';
import { installViewRendering } from './view-render.js';
import { installMemoryStatus } from '../ui/memory-status.js';
import { installAppUpdate } from '../ui/app-update.js';
import { installAccessibility } from '../ui/a11y.js';
import { installTablet } from '../ui/tablet.js';
import { installRailCommands } from '../ui/rail-commands.js';
import { beginFreehand, endFreehand, installFreehand, moveFreehand } from '../tools/freehand.js';
import { fitScrollRange, installView, setZoom, zoomAnchor, zoomLevel } from './zoom.js';
import { clearSnapGuides, drawSnapGuides, snapObjectPosition, snapTextResize } from '../layout/snap.js';
import { cropAspectMode, cropRect, keepCropSquare, syncCropFieldsFromRect } from '../tools/crop.js';
import { endInsetDrag, moveInsetDrag, placeFixedInsetContour, refreshInsetPanel, startInsetDrag, hasAttachments, syncAttachments, syncInsetFromContour, updateInsetReadout } from '../tools/inset.js';
import { beginPathPointer, endPathPointer, enterPathEdit, finishPathDrawing, insertPathNode, installArrowsInGroups, movePathPointer, pathDraft, takePathFinishDoubleClick } from '../tools/path.js';
import { refreshScaleBarPreview } from '../tools/scalebar.js';
import { endShapeDrag, moveShapeDrag, startShapeDrag } from '../tools/shape.js';
import { installLinePanel, isLine, normalizeLine, settleLinesInSelection } from '../tools/line.js';
import { installShapeOptions } from '../tools/shape-options.js';
import { installShapeTarget } from '../tools/shape-target.js';
import { installFlipButtons } from '../layout/flip.js';
import { drawKeptTextRange, endTextDrag, forgetTextSelection, moveTextDrag, normalizeTextScale, refreshTextPanel, startTextDrag } from '../tools/text.js';
import { setTool } from '../tools/tool-switch.js';
import { onMouseDown as annotateDown, onMouseMove as annotateMove, onMouseUp as annotateUp, onObjectModified as onAnnotationModified, onObjectMoving as onAnnotationMoving, onObjectRemoved as onAnnotationRemoved } from '../tools/annotate.js';
import { refreshLayersPanel } from '../ui/layers.js';
import { isTransformLocked } from '../ui/locks.js';
import { drawLinkHighlight } from '../ui/linked-panels.js';
import { placeView3DBadges } from '../image/view3d-navigate.js';
import { placeOrthoBadges } from '../image/ortho-explore.js';
import { onSelectionChanged, refreshSelectionBar } from '../ui/selection-bar.js';
import { installImageMenu } from '../image/display-settings.js';
import { onObjectModified as onLettersModified, onObjectRemoved as onLettersRemoved } from '../layout/letters.js';
import { installFrameObject } from '../layout/frames.js';
import { installGridObject, onGridScaling, onObjectModified as onGridModified, onObjectMoving as onGridMoving, onObjectRemoved as onGridRemoved } from '../layout/grid.js';

// ---- selecting only what is fully inside (PI-T4) ----
// In Select mode, Ctrl (Cmd on a Mac) held while dragging a selection rectangle selects only the objects
// entirely inside it (Fabric's selectionFullyContained); a plain drag selects every object it touches. The
// key is read at mouse down, during the drag and just before Fabric collects the objects ("mouse:up:before"),
// and the rectangle is dashed while it is held, so the mode shows.
const CONTAINED_LOOK = { selectionDashArray: [6, 4], selectionColor: 'rgba(91, 140, 255, 0.06)', selectionBorderColor: '#5b8cff', selectionLineWidth: 1.5 };
let plainLook = null;
function setContainedSelection(on) {
  if (!plainLook) plainLook = Object.fromEntries(Object.keys(CONTAINED_LOOK).map(k => [k, canvas[k]]));
  if (!!canvas.selectionFullyContained === on) return;
  canvas.selectionFullyContained = on;
  Object.assign(canvas, on ? CONTAINED_LOOK : plainLook);
  if (canvas._groupSelector) canvas.requestRenderAll(); // the rectangle being dragged changes look at once
}
function installContainedSelection() {
  const held = opt => currentTool === 'select' && !!(opt && opt.e && (opt.e.ctrlKey || opt.e.metaKey));
  canvas.on('mouse:down:before', opt => setContainedSelection(held(opt)));
  canvas.on('mouse:move', opt => { if (canvas._groupSelector) setContainedSelection(held(opt)); });
  canvas.on('mouse:up:before', opt => { if (canvas._groupSelector) setContainedSelection(held(opt)); });
  canvas.on('mouse:up', () => setContainedSelection(false));
}

// ---- init ----
export function init() {
  setCanvas(new fabric.Canvas('mfc-canvas', {
    preserveObjectStacking: true,
    selection: true
  }));
  setZoom(1);
  installImageMenu();
  installViewRendering(); // only the visible part, images drawn small from a smaller copy (P4-T5)
  installMemoryStatus(); // memory used by the images, in the menu bar (P4-T5)
  installAppUpdate(); // offline service worker, "Update available, reload", files opened from the system (P4-T6)
  installAccessibility(); // dialogs keep the focus, arrow keys in toolbars (P4-T7)
  installTablet(); // pinch zoom, the Inspector drawer of narrow screens, the phone warning (P4-T8)
  installRailCommands(); // Grid, Quick figure and Series montage on the tool rail (P5-T6)
  installFreehand(); // the Freehand tool's Smoothing and Smooth (P5-T10)
  installLinePanel(); // the Shape panel's Line section (P7-T4)
  installArrowsInGroups(); // an arrowhead at the edge of a group is drawn whole (P7-T6)
  installShapeTarget(); // the Shape tool selects the object under the mouse, or draws (P7-T6a)
  installShapeOptions(); // the Shape panel's Arrowheads and Star sections (P7-T6)
  installFlipButtons(); // Flip horizontal and vertical in the options bar (P7-T3)

  canvas.on('object:modified', (e) => {
    const obj = e.target;
    // Corner handles scale a text box; fontSize stays the single source of truth, so
    // the scale is folded into fontSize/width (and box height) and reset to 1.
    if (obj && obj.type === 'textbox' && normalizeTextScale(obj)) refreshTextPanel();
    // Layout grids: a dropped panel swaps cells or leaves the grid, a resized grid rescales its cells.
    onGridModified(obj, e.action);
    onLettersModified(obj); // panel letters: an edited letter, and renumbering after a reorder
    onAnnotationModified(obj); // a moved auto-label or ROI label keeps its new place
    onAnnotationMoving(obj); // an ROI label follows its outline
    if (obj && obj.type === 'activeSelection') obj.getObjects().forEach(o => { if (hasAttachments(o)) syncAttachments(o); });
    else if (obj && hasAttachments(obj)) syncAttachments(obj);
    refreshSelectionBar();
    if (obj && obj.mfcType === 'insetContour') refreshInsetPanel();
    if (currentTool === 'scalebar') refreshScaleBarPreview();
    // A line is never a box (P7-T4): a scale it was given is baked into its two points, and a resized selection
    // holding lines is rebuilt so that they are two clean points again.
    if (obj && obj.type === 'activeSelection') settleLinesInSelection(obj); else if (isLine(obj)) normalizeLine(obj);
    if (!(obj && obj.__mfcNodeEdit)) pushHistory(); // points being modified: one step when editing ends (PI-T5)
  });
  canvas.on('object:resizing', (e) => {
    const t = e.target || (e.transform && e.transform.target);
    if (t && t.type === 'textbox') { snapTextResize(t, e.transform, e.e); refreshTextPanel(); } // PI-T6
    refreshSelectionBar();
  });

  // Shift while rotating snaps to 45° steps, pivoting on the object's center like Fabric's own rotation.
  canvas.on('object:rotating', (e) => {
    const obj = e.target;
    if (!obj) return;
    if (e.e && e.e.shiftKey) {
      const snapped = ((Math.round((obj.angle || 0) / 45) * 45) % 360 + 360) % 360;
      if (snapped !== obj.angle) {
        const center = obj.getCenterPoint();
        obj.set('angle', snapped);
        obj.setPositionByOrigin(center, 'center', 'center');
        obj.setCoords();
      }
    }
    if (hasAttachments(obj)) syncAttachments(obj);
    refreshSelectionBar();
  });
  canvas.on('selection:created', onSelectionChanged);
  // A line let go from a selection of several objects takes the selection's scale or rotation: baked into its points (P7-T4).
  ['selection:updated', 'selection:cleared'].forEach(name => canvas.on(name, e => (e && e.deselected || []).forEach(normalizeLine)));
  canvas.on('selection:updated', onSelectionChanged);
  canvas.on('selection:cleared', onSelectionChanged);
  // A highlighted range belongs to the box it was made in, while it stays selected (B-T2).
  ['selection:created', 'selection:updated', 'selection:cleared'].forEach(name => canvas.on(name, () => forgetTextSelection()));
  // Esc (ending editing, or after a Text panel edit) leaves the highlight behind: later edits reach the whole box.
  document.addEventListener('keydown', event => { if (event.key === 'Escape') forgetTextSelection(); }, true);
  // Undo and redo refresh the Layers panel once, when the step is restored (P4-T4), not once per object.
  canvas.on('object:added', e => { installGridObject(e.target); installFrameObject(e.target); if (!isHelper(e.target) && !history.restoring) refreshLayersPanel(); });
  canvas.on('object:removed', e => { onGridRemoved(e.target); onLettersRemoved(e.target); onAnnotationRemoved(e.target); if (!isHelper(e.target) && !history.restoring) refreshLayersPanel(); });
  canvas.on('text:changed', () => { /* debounced via object:modified on blur */ });
  canvas.on('mouse:down', (opt) => {
    // A highlighted range belongs to the editing session in which it was made; any new
    // click on the canvas starts over, so later panel edits apply to the whole box.
    forgetTextSelection();
    onCanvasMouseDown(opt);
  });
  canvas.on('mouse:move', onCanvasMouseMove);
  installContainedSelection();
  canvas.on('mouse:up', onCanvasMouseUp);
  canvas.on('mouse:up', clearSnapGuides);
  canvas.on('after:render', opt => drawSnapGuides(opt && opt.ctx ? opt.ctx : canvas.getContext()));
  canvas.on('after:render', opt => drawLinkHighlight(opt && opt.ctx ? opt.ctx : canvas.getContext())); // linked panels (PI-T10)
  canvas.on('after:render', opt => drawKeptTextRange(opt && opt.ctx ? opt.ctx : canvas.getContext())); // the range the Text panel edits (B-T2)
  canvas.on('after:render', placeView3DBadges); // the cube badges of 3D views, and the viewer over the one being turned (PI-T15)
  canvas.on('after:render', placeOrthoBadges); // the crosshair badges of ortho panels, and the outline of the one explored (P5-T11)
  // The view (js/core/zoom.js): a scroll moves it; the scroll range follows the pages and objects after any
  // change that is drawn (once per frame at most, never under a scroll in progress; the view does not move).
  installView();
  canvas.on('after:render', fitScrollRange);
  canvas.on('mouse:dblclick', onCanvasDoubleClick);

  canvas.on('object:moving', (e) => {
    if (!e.target || e.target === cropRect) return;
    if (!(e.e && e.e.altKey)) snapObjectPosition(e.target); // hold Alt to move freely without snapping
    else clearSnapGuides();
    if (hasAttachments(e.target)) { syncAttachments(e.target); }
    if (e.target.mfcType === 'insetContour') { syncInsetFromContour(e.target); updateInsetReadout(e.target); }
    onGridMoving(e.target); // a grid's panels and labels follow it
    onAnnotationMoving(e.target);
    if (e.target.type === 'activeSelection') {
      e.target.getObjects().forEach(o => { if (hasAttachments(o)) syncAttachments(o); });
    }
    refreshSelectionBar();
  });

  // Ctrl+scroll (or pinch, which browsers report as ctrlKey+wheel) zooms the CANVAS,
  // not the page. Plain scroll scrolls the canvas-wrap div as normal (its own scrollbars), which moves the view.
  canvas.on('mouse:wheel', (opt) => {
    if (!opt.e.ctrlKey) return; // let the page/div scroll normally otherwise
    opt.e.preventDefault();
    opt.e.stopPropagation();
    setZoom(zoomLevel * (0.999 ** opt.e.deltaY), zoomAnchor(opt.e));
  });

  // The corners keep the proportions; Shift unlocks them (fabric convention: uniformScaling + key). The side
  // handles change only the width or only the height; objects that must keep their proportions have none
  // (keepsProportions, js/ui/locks.js).
  canvas.uniformScaling = true;
  canvas.on('object:scaling', (e) => {
    const evt = e.e;
    const obj = e.target;

    if (onGridScaling(obj, e.transform)) { refreshSelectionBar(); return; } // a grid resizes by its width
    if (obj === cropRect) {
      // crop rect resizing is handled by its own logic (free rectangle by default,
      // forced 1:1 only in "square" mode) — see setCropAspectMode/applyCrop section.
      if (cropAspectMode === 'square') keepCropSquare(obj, e.transform);
      syncCropFieldsFromRect();
      return;
    }


    if (hasAttachments(obj)) { syncAttachments(obj); }
    if (obj.mfcType === 'insetContour') { syncInsetFromContour(obj); updateInsetReadout(obj); }
    onAnnotationMoving(obj);
    if (obj.type === 'textbox') snapTextResize(obj, e.transform, evt); // a corner scales the text: it snaps too (PI-T6)
    refreshSelectionBar();
    if (obj.type === 'textbox') refreshTextPanel();
  });

  pushHistory();
}

export function onCanvasMouseDown(opt) {
  if (!documentOpen) return;
  if (currentTool === 'path') {
    beginPathPointer(canvas.getPointer(opt.e), opt.e);
    return;
  }
  if (currentTool === 'freehand') { beginFreehand(canvas.getPointer(opt.e)); return; }
  // Shapes and labels are usually drawn over images: only an existing text box
  // (clicked to edit it) stops the Text tool, and only an object that is not an image
  // (js/tools/shape-target.js) stops the Shape tool: it is selected instead.
  if (currentTool === 'text' && !(opt.target && opt.target.type === 'textbox')) {
    startTextDrag(canvas.getPointer(opt.e)); // a click inserts a text box, a drag draws one of that size (PI-T6)
  } else if (currentTool === 'annotate') {
    annotateDown(canvas.getPointer(opt.e));
  } else if (currentTool === 'shape') {
    if (!opt.target) startShapeDrag(canvas.getPointer(opt.e), opt.e);
  } else if (currentTool === 'inset' && opt.target && opt.target.mfcType === 'mfcImage') {
    if (document.getElementById('inset-fixed-size').checked) placeFixedInsetContour(canvas.getPointer(opt.e), opt.target);
    else startInsetDrag(canvas.getPointer(opt.e), opt.target);
  }
}

export function onCanvasMouseMove(opt) {
  if (currentTool === 'path') {
    movePathPointer(canvas.getPointer(opt.e), opt.e);
    return;
  }
  if (currentTool === 'freehand') { moveFreehand(canvas.getPointer(opt.e)); return; }
  if (moveTextDrag(opt)) return;
  if (moveInsetDrag(opt)) return;
  if (annotateMove(opt)) return;
  moveShapeDrag(opt);
}

export function onCanvasMouseUp(opt) {
  if (currentTool === 'path') {
    endPathPointer(canvas.getPointer(opt.e), opt.e);
    return;
  }
  if (currentTool === 'freehand') { endFreehand(canvas.getPointer(opt.e)); return; }
  if (endTextDrag()) return;
  if (endInsetDrag()) return;
  if (annotateUp()) return;
  endShapeDrag();
}

export function onCanvasDoubleClick(opt) {
  if(pathDraft){finishPathDrawing(false);return;}
  if(takePathFinishDoubleClick())return; // this double-click just finished a path
  const target=opt.target;
  if(target&&target.mfcShapeKind==='path'&&!isTransformLocked(target)){
    canvas.setActiveObject(target);enterPathEdit(target);insertPathNode(target,canvas.getPointer(opt.e));
  }
}
