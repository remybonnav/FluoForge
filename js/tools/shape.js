/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Shape tool: boxes, ellipses, lines, arrows, block arrows, triangles and stars drawn by dragging (their outlines:
   js/tools/shape-kinds.js), and the Shape panel. The tool stays on after each shape (P7-T6a); a press on an object
   that is not an image selects it instead (js/tools/shape-target.js). */

import { pushHistory } from '../core/history.js';
import { DASH_PRESETS, canvas, currentTool, takeId } from '../core/state.js';
import { installPathControls } from './path.js';
import { constrainTo45, refreshLinePanel } from './line.js';
import { ASPECT_KINDS, LINE_KINDS, OUTLINE_KINDS, cornerRadius, outlineCommands, regularAspect } from './shape-kinds.js';
import { arrowsForKind, nextArrows, nextStar, refreshShapeOptions, setLineArrows } from './shape-options.js';
import { toHexColor } from './text.js';
import { setTool } from './tool-switch.js';
import { selectedObjects } from '../ui/selection-bar.js';

export let shapeAspectMode = 'rect'; // 'rect' | 'square' — used by the shape tool

// ---- shape tool (rectangle/square, drag-to-draw) ----
export let shapeDrag = null; // { rect: the shape, startX, startY, kind, line }
export let shapeKind = 'rect';

export function readShapeFormValues() {
  const dashKey = document.getElementById('shape-dash').value;
  const fillEnabled = document.getElementById('shape-fill-enabled').checked;
  return {
    stroke: document.getElementById('shape-stroke-color').value,
    strokeWidth: parseFloat(document.getElementById('shape-stroke-width').value) || 0,
    strokeDashArray: DASH_PRESETS[dashKey] || null,
    fill: fillEnabled ? document.getElementById('shape-fill-color').value : 'transparent'
  };
}

export function setShapeKind(kind) {
  shapeKind = kind;
  arrowsForKind(kind); // Line, Arrow and Double arrow set the heads of the next line
  showShapeKind(kind);
}
/** Presses the icon of `kind`, without changing the arrowheads (they chose it: js/tools/shape-options.js). */
export function showShapeKind(kind) {
  shapeKind = kind;
  document.querySelectorAll('[data-shape-kind]').forEach(b => {
    const on = b.dataset.shapeKind === kind;
    b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on));
  });
  // Square means nothing for a line, an arrow or a block arrow.
  for (const id of ['shape-mode-rect', 'shape-mode-square']) document.getElementById(id).disabled = !ASPECT_KINDS.includes(kind);
  refreshShapeOptions();
}

export function pathForDrag(kind, x1, y1, x2, y2) {
  return `M ${x1} ${y1} L ${x2} ${y2}`;
}

// Kept as a compatibility entry point for projects created before v0.21.
// Legacy Polyline/Curve objects are converted to the unified editable node model.
export function installCurveControls(path) {
  installPathControls(path);
}

const LOOK = { strokeUniform: true, cornerStyle: 'circle', transparentCorners: false, cornerColor: '#5b8cff', borderColor: '#5b8cff' };
const DEFAULT_SIZE = { rect: [150, 100], rounded: [150, 100], ellipse: [150, 100], 'block-arrow': [150, 80], triangle: [120, 120], star: [120, 120] };

/** Puts a block arrow, triangle or star on the box (x, y, w, h); `left`: a block arrow pointing left. */
function setOutline(o, box, left) {
  const commands = outlineCommands(o.mfcShapeKind, box, { points: o.mfcStarPoints, inner: o.mfcStarInner, left });
  o._setPath(commands);
  o.setPositionByOrigin(new fabric.Point(box.x + box.w / 2, box.y + box.h / 2), 'center', 'center');
}
/** Gives the shape being drawn this box (document px). */
function setShapeBox(o, box, left) {
  if (OUTLINE_KINDS.includes(o.mfcShapeKind)) setOutline(o, box, left);
  else if (o.type === 'ellipse') o.set({ left: box.x, top: box.y, rx: Math.max(0.5, box.w / 2), ry: Math.max(0.5, box.h / 2) });
  else {
    o.set({ left: box.x, top: box.y, width: box.w, height: box.h });
    if (o.mfcShapeKind === 'rounded') { const r = cornerRadius(box.w, box.h); o.set({ rx: r, ry: r }); }
  }
  o.setCoords(); o.dirty = true;
}
/** Another number of points or inner radius for a star, in the box it has now. */
export function setStar(o, points, inner) {
  const centre = o.getCenterPoint(), box = { x: 0, y: 0, w: o.width, h: o.height };
  Object.assign(o, { mfcStarPoints: points, mfcStarInner: inner });
  o._setPath(outlineCommands('star', box, { points, inner }));
  o.setPositionByOrigin(centre, 'center', 'center');
  o.setCoords(); o.dirty = true;
}

export function startShapeDrag(pointer, evt) {
  const style = readShapeFormValues(), box = { x: pointer.x, y: pointer.y, w: 1, h: 1 };
  let shape;
  if (LINE_KINDS.includes(shapeKind)) {
    shape = new fabric.Path(pathForDrag('line', pointer.x, pointer.y, pointer.x + 1, pointer.y + 1),
      { ...style, ...LOOK, fill: 'transparent', perPixelTargetFind: false });
    Object.assign(shape, { mfcId: 'shp' + takeId(), mfcType: 'shape', mfcShapeKind: 'line' });
    installCurveControls(shape);
    setLineArrows(shape, nextArrows);
  } else if (OUTLINE_KINDS.includes(shapeKind)) {
    shape = new fabric.Path(outlineCommands(shapeKind, box, nextStar), { ...style, ...LOOK });
    Object.assign(shape, { mfcId: 'shp' + takeId(), mfcType: 'shape', mfcShapeKind: shapeKind },
      shapeKind === 'star' ? { mfcStarPoints: nextStar.points, mfcStarInner: nextStar.inner } : {});
  } else if (shapeKind === 'ellipse') {
    shape = new fabric.Ellipse({ ...style, ...LOOK, left: pointer.x, top: pointer.y, rx: 0.5, ry: 0.5 });
    Object.assign(shape, { mfcId: 'shp' + takeId(), mfcType: 'shape', mfcShapeKind: 'ellipse' });
  } else {
    shape = new fabric.Rect({ ...style, ...LOOK, left: pointer.x, top: pointer.y, width: 1, height: 1 });
    Object.assign(shape, { mfcId: 'shp' + takeId(), mfcType: 'shape' }, shapeKind === 'rounded' ? { mfcShapeKind: 'rounded' } : {});
  }
  canvas.add(shape);
  shapeDrag = { rect: shape, startX: pointer.x, startY: pointer.y, kind: shapeKind, line: LINE_KINDS.includes(shapeKind) };
}

/** While a shape is being dragged out: resize it. */
export function moveShapeDrag(opt) {
  if (!shapeDrag) return;
  const p = canvas.getPointer(opt.e), { rect: shape, startX, startY, kind } = shapeDrag;
  if (shapeDrag.line) {
    const end = opt.e.shiftKey ? constrainTo45(p, { x: startX, y: startY }) : p; // Shift: 0°, 45° or 90° (P7-T4)
    shape._setPath(pathForDrag('line', startX, startY, end.x, end.y));
    shape.setCoords(); shape.dirty = true; canvas.requestRenderAll();
    return;
  }
  const left = p.x < startX, up = p.y < startY;
  let w = Math.abs(p.x - startX), h = Math.abs(p.y - startY);
  if (ASPECT_KINDS.includes(kind) && (shapeAspectMode === 'square' || opt.e.shiftKey)) {
    const aspect = regularAspect(kind, nextStar);
    h = Math.max(h, w / aspect); w = h * aspect;
  }
  setShapeBox(shape, { x: left ? startX - w : startX, y: up ? startY - h : startY, w, h }, left);
  canvas.requestRenderAll();
}

/** Releasing a shape drag: a click places a default-sized shape. The shape is selected and the tool stays, for the next one. */
export function endShapeDrag() {
  if (!shapeDrag) return;
  const { rect: shape, startX, startY, kind, line } = shapeDrag;
  if (shape.width < 5 && shape.height < 5) { // a near-zero drag is a click
    if (line) { shape._setPath(pathForDrag('line', startX, startY, startX + 150, startY + 80)); shape.setCoords(); }
    else {
      let [w, h] = DEFAULT_SIZE[kind] || DEFAULT_SIZE.rect;
      if (kind === 'triangle' || kind === 'star') h = w / regularAspect(kind, nextStar);
      else if (shapeAspectMode === 'square' && ASPECT_KINDS.includes(kind)) h = w;
      setShapeBox(shape, { x: startX, y: startY, w, h });
    }
  }
  shapeDrag = null;
  canvas.setActiveObject(shape);
  canvas.requestRenderAll();
  pushHistory();
  refreshShapePanel();
}

/** Choosing a shape's icon in the panel: the Shape tool comes back if another tool is active. */
export function chooseShapeKind(kind) {
  if (currentTool !== 'shape') setTool('shape');
  setShapeKind(kind);
}
/** Esc with the Shape tool: drops the shape being drawn, else goes back to the Select tool (the selection stays). */
export function handleShapeKey(event) {
  if (event.key !== 'Escape' || currentTool !== 'shape') return false;
  event.preventDefault();
  if (shapeDrag) { cancelShapeDrag(); canvas.requestRenderAll(); } else setTool('select');
  return true;
}

/** Drops a shape that is still being dragged out (Esc, or switching tools). */
export function cancelShapeDrag() { if (shapeDrag) { canvas.remove(shapeDrag.rect); shapeDrag = null; } }

export function setShapeAspectMode(mode) {
  shapeAspectMode = mode;
  for (const [id, on] of [['shape-mode-rect', mode === 'rect'], ['shape-mode-square', mode === 'square']]) {
    document.getElementById(id).classList.toggle('active', on); document.getElementById(id).setAttribute('aria-pressed', String(on));
  }
}

// Each panel control changes only its own property, on every selected object of the kind.
export const SHAPE_FIELD_PROPS = { 'shape-stroke-color': ['stroke'], 'shape-stroke-width': ['strokeWidth'],
  'shape-dash': ['strokeDashArray'], 'shape-fill-enabled': ['fill'], 'shape-fill-color': ['fill'] };
export function selectedShapes() { return selectedObjects(o => o.mfcType === 'shape' && o.mfcShapeKind !== 'path'); }

/** Live-apply the changed stroke/fill/dash setting (or all of them) to the selected shape(s). */
export function applyShapeStyle(field) {
  const shapes = selectedShapes();
  if (!shapes.length) return;
  if (field === 'shape-fill-color' && !document.getElementById('shape-fill-enabled').checked) return;
  const style = readShapeFormValues();
  const props = SHAPE_FIELD_PROPS[field] || Object.keys(style);
  // A line has no inside to fill.
  shapes.forEach(shape => props.forEach(key => { if (!(key === 'fill' && shape.mfcShapeKind === 'line')) shape.set(key, style[key]); }));
  canvas.requestRenderAll();
  canvas.fire('object:modified', { target: canvas.getActiveObject() });
}

export function refreshShapePanel() {
  const shapes = selectedShapes(), active = shapes[0];
  const isShape = !!active;
  document.getElementById('panel-shape').classList.toggle('hidden', !(isShape || currentTool === 'shape'));
  refreshLinePanel(); // the Line section, for one selected line (P7-T4)
  refreshShapeOptions(); // the Arrowheads and Star sections (P7-T6)
  if (!isShape) return;
  document.getElementById('shape-stroke-color').value = toHexColor(active.stroke) || '#ffffff';
  document.getElementById('shape-stroke-width').value = active.strokeWidth || 0;
  const hasFill = active.fill && active.fill !== 'transparent';
  document.getElementById('shape-fill-enabled').checked = !!hasFill;
  document.getElementById('shape-fill-color').value = hasFill ? toHexColor(active.fill) : '#ffffff';
  const dash = active.strokeDashArray;
  let dashKey = 'solid';
  for (const [k, v] of Object.entries(DASH_PRESETS)) {
    if (v && dash && v.length === dash.length && v.every((n, i) => n === dash[i])) { dashKey = k; break; }
  }
  document.getElementById('shape-dash').value = dashKey;
}

// ---- tool interface (used by tools/tool-switch.js) ----
/** Choosing the Shape tool changes nothing by itself: the next drag on the canvas draws a shape. */
function activateShapeTool() {}
export { activateShapeTool as activate, cancelShapeDrag as deactivate, refreshShapePanel as refreshPanel };
