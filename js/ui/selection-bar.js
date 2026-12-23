/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Selection: what happens when the selection changes, the selected objects, and the selection bar (position, size, rotation, crop reset). */

import { canvas, currentTool, registry } from '../core/state.js';
import { refreshChannelPanel } from '../image/channels.js';
import { cropRect, cropToShapePair, keepClipOnContent } from '../tools/crop.js';
import { followSourceImage, refreshInsetPanel, hasAttachments, syncAttachments, syncInsetFromContour } from '../tools/inset.js';
import { exitPathEdit, refreshPathPanel } from '../tools/path.js';
import { refreshScaleBarPanel, refreshScaleBarPreview, refreshScaleBarRefList, updateScaleBarsForImage } from '../tools/scalebar.js';
import { refreshShapePanel } from '../tools/shape.js';
import { isLine, lineAngle, lineLength, refreshLinePanel, setLineGeometry } from '../tools/line.js';
import { flipState } from '../layout/flip.js';
import { cropMontageLike } from '../image/montage.js';
import { relayoutGrids } from '../layout/grid.js';
import { refreshGridPanel } from '../layout/grid-panel.js';
import { refreshLettersPanel } from '../layout/letters-panel.js';
import { refreshPanel as refreshLegendPanel } from '../tools/legend.js';
import { applyTextBoxSize, refreshTextPanel } from '../tools/text.js';
import { LAYER_ICONS, layerLabel, refreshLayersPanel } from './layers.js';
import { applySelectionLock, holdsScaleBar, isTransformLocked, refuseLocked } from './locks.js';
import { refreshDisplayButtons } from '../image/display-settings.js';
import { refreshReplaceButton } from '../image/replace.js';
import { refreshPlotPanel } from './image-info.js';
import { panelPlace, TOOL_PANELS } from './dock.js';

export function onSelectionChanged() {
  const activeObject=canvas.getActiveObject();
  // A click outside a path whose points are being modified ends the editing, in one History step (PI-T5).
  canvas.getObjects().filter(object=>object.__mfcNodeEdit&&object!==activeObject).forEach(path=>exitPathEdit(path));
  applySelectionLock();
  refreshChannelPanel();
  refreshSelectionBar();
  refreshTextPanel();
  refreshScaleBarRefList();
  refreshScaleBarPanel();
  refreshScaleBarPreview();
  refreshShapePanel();
  refreshPathPanel();
  refreshInsetPanel();
  refreshLegendPanel();
  refreshGridPanel();
  refreshLettersPanel();
  refreshLayersPanel();
  MFC_UI.focusSelection(activeObject, currentTool);
}

// ---- the options bar (under the menu bar): position, size, rotation, position lock and alignment
// for whatever is selected, or the active tool's name and how to use it when nothing is. Its height
// never changes. ----
/** Each tool's name and one line on how to use it, shown in the options bar while nothing is selected (P4-T1). */
export const TOOL_HINTS = {
  hand: ['Hand tool', 'Drag on the page to scroll it.'],
  crop: ['Crop tool', 'Select an image, drag the blue handles or type the size in the Crop panel, then Apply Crop.'],
  inset: ['Inset tool', 'Drag on an image to outline the region to magnify; hold Shift for the other shape.'],
  text: ['Text tool', 'Click on the page to add a text box, or drag to draw one of that size.'],
  scalebar: ['Scale bar tool', 'Select images, choose a corner in the Scale Bar panel and click Attach to corner.'],
  legend: ['Panel label tool', 'Select panels, tick Channel label, Condition label or both, and click Add labels in the Panel label panel.'],
  annotate: ['Annotate tool', 'Select an image, then click to place the chosen mark, or drag for an ROI.'],
  shape: ['Shape tool', 'Drag on the page to draw the shape chosen in the Shape panel, or click to place one; hold Shift for a square, a circle or a straight line. Click an object to select it; Esc ends.'],
  path: ['Pen tool', 'Click to add nodes, drag to curve; double-click or Enter finishes, Esc cancels.']
};
function showToolHint(label) {
  const hint = document.getElementById('sel-tool-hint'), tool = TOOL_HINTS[currentTool];
  label.classList.toggle('sel-tool', !!tool);
  hint.classList.toggle('hidden', !tool);
  if (!tool) return;
  label.textContent = tool[0]; label.title = tool[0];
  const id = TOOL_PANELS[currentTool], place = id ? panelPlace(id) : 'home';
  hint.textContent = tool[1] + (!id ? '' : place === 'left' ? ' Its options are kept open on the left.' : place === 'right' ? ' Its options are kept open at the top of Properties.' : ' Its options are in Properties.');
}
/** Width/height a user means by "size": the box itself for text boxes and inset outlines (no stroke), the span between
    its two ends for a line (P7-T4), the drawn extent otherwise. */
export function objectSize(o) {
  if (o.type === 'textbox' || o.mfcType === 'insetContour' || isLine(o))
    return { width: o.width * Math.abs(o.scaleX || 1), height: o.height * Math.abs(o.scaleY || 1) };
  return { width: o.getScaledWidth(), height: o.getScaledHeight() };
}
export function setFieldValue(id, value, disabled) {
  const el = document.getElementById(id);
  if (document.activeElement !== el) el.value = value;
  el.disabled = !!disabled;
}
export function refreshSelectionBar() {
  const label = document.getElementById('sel-label');
  if (!label) return;
  refreshDisplayButtons();
  refreshReplaceButton();
  refreshPlotPanel(); // a vector panel's info, its size on paper included (PI-T8)
  const active = canvas.getActiveObject();
  const transform = document.getElementById('sel-transform'), alignGroup = document.getElementById('sel-align');
  const note = document.getElementById('sel-lock-note');
  const objs = canvas.getActiveObjects();
  if (!active || active === cropRect) {
    label.textContent = active && active === cropRect ? 'Crop region — use the Crop panel' : 'Nothing selected';
    label.title = label.textContent;
    transform.classList.add('hidden'); alignGroup.classList.add('hidden'); note.classList.add('hidden');
    if (!active) showToolHint(label);
    else { label.classList.remove('sel-tool'); document.getElementById('sel-tool-hint').classList.add('hidden'); }
    return;
  }
  label.classList.remove('sel-tool');
  document.getElementById('sel-tool-hint').classList.add('hidden');
  const multi = active.type === 'activeSelection';
  const locked = isTransformLocked(active);
  label.textContent = multi ? objs.length + ' objects selected' : layerLabel(active);
  label.title = label.textContent;
  transform.classList.remove('hidden');
  alignGroup.classList.toggle('hidden', objs.length < 2);
  const box = active.getBoundingRect(true, true), size = multi ? box : objectSize(active);
  setFieldValue('obj-x', Math.round(box.left), locked);
  setFieldValue('obj-y', Math.round(box.top), locked);
  // A side label's length follows its panels: only its thickness, H, can be typed (P6-T6a).
  // A scale bar (or a group holding one) is resized only from the Scale bar panel (P5-T9a).
  const bar = holdsScaleBar(active);
  // A line (P7-T4): a side of 0 (a flat line) cannot be stretched, and Rotation is the line's direction.
  const line = !multi && isLine(active), flatW = line && size.width < 1e-6, flatH = line && size.height < 1e-6;
  setFieldValue('obj-width', Math.round(size.width), locked || multi || bar || flatW || !!(active.type === 'textbox' && active.mfcSideLabel && typeof active.mfcSideLabel === 'object'));
  setFieldValue('obj-height', Math.round(size.height), locked || multi || bar || flatH);
  setFieldValue('obj-angle', multi ? '' : Math.round(line ? lineAngle(active) : (active.angle || 0)) % 360, locked || multi);
  refreshLinePanel();
  document.getElementById('obj-lock-aspect').disabled = locked || multi || bar || active.type === 'textbox';
  document.getElementById('obj-rotate-ccw').disabled = locked || multi;
  document.getElementById('obj-rotate-cw').disabled = locked || multi;
  for (const [id, axis] of [['obj-flip-h', 'h'], ['obj-flip-v', 'v']]) { // P7-T3: greyed, with why, for a text alone
    const flip = flipState(axis, active), button = document.getElementById(id);
    button.disabled = !flip.ok; button.title = flip.title;
  }
  const allPositionLocked = objs.length > 0 && objs.every(o => o.mfcPositionLocked);
  const lockBtn = document.getElementById('obj-position-lock');
  lockBtn.classList.toggle('active', allPositionLocked);
  lockBtn.setAttribute('aria-pressed', String(allPositionLocked));
  lockBtn.innerHTML = (allPositionLocked ? LAYER_ICONS.lock : LAYER_ICONS.unlock) + (allPositionLocked ? ' Position locked' : ' Lock position');
  note.classList.toggle('hidden', !locked || allPositionLocked);
  note.textContent = locked ? 'Contains position-locked objects' : '';
  document.getElementById('obj-release-clip').classList.toggle('hidden', multi || !active.clipPath);
  document.getElementById('obj-release-clip').disabled = locked;
  document.getElementById('btn-crop-shape').classList.toggle('hidden', !cropToShapePair());
  const uncropBtn = document.getElementById('obj-uncrop');
  uncropBtn.classList.toggle('hidden', multi || !isCropped(active));
  uncropBtn.disabled = locked;
  const adjustBtn = document.getElementById('obj-adjust-crop'); // PI-T7
  adjustBtn.classList.toggle('hidden', multi || !isCropped(active));
  adjustBtn.disabled = locked;
}
// Kept for callers/tests written against the former right-hand size panel.
export const refreshObjectSizePanel = refreshSelectionBar;

/** The uncropped size of an image (its full preview) or of a vector panel (its whole drawing, P3-T10); null when unknown. */
export function fullFrame(img) {
  const entry = registry[img.mfcId];
  if (entry) return { width: Math.max(1, Math.round(entry.rawImage.width * entry.workingScale)), height: Math.max(1, Math.round(entry.rawImage.height * entry.workingScale)) };
  const element = img.mfcType === 'mfcVector' && img.getElement();
  return element && element.width > 1 ? { width: element.width, height: element.height } : null;
}
/** Whether an image currently has an active (non-full-frame) crop applied. */
export function isCropped(img) {
  if (!img || (img.mfcType !== 'mfcImage' && img.mfcType !== 'mfcVector')) return false;
  const { width: fullW, height: fullH } = fullFrame(img) || {};
  if (!fullW) return false;
  return (img.cropX || 0) > 0.01 || (img.cropY || 0) > 0.01 ||
         Math.abs((img.width || 0) - fullW) > 0.5 || Math.abs((img.height || 0) - fullH) > 0.5;
}

/**
 * Restores an image to its full, uncropped frame. Registry entries are never purged
 * when an image is cropped, so the original full-resolution data is always still
 * there — "uncrop" is just resetting the crop window back to the whole thing. Keeps
 * the currently-visible crop content anchored at the same screen position (rather
 * than jumping) by shifting left/top back by the crop offset as the frame expands.
 */
export function uncropImage(img) {
  if (!isCropped(img) || refuseLocked(img, 'resized')) return;
  const { width: fullW, height: fullH } = fullFrame(img);
  const cx = img.cropX || 0, cy = img.cropY || 0;
  const before = { cropX: cx, cropY: cy, width: img.width, height: img.height };
  const placed = { left: img.left, top: img.top, width: img.getScaledWidth(), height: img.getScaledHeight() };
  // A flipped panel (P7-T3) shows its frame mirrored: what lies left of the crop in the file is on its right.
  img.set({
    left: img.left - (img.flipX ? fullW - cx - img.width : cx) * img.scaleX,
    top: img.top - (img.flipY ? fullH - cy - img.height : cy) * img.scaleY,
    cropX: 0, cropY: 0,
    width: fullW, height: fullH
  });
  keepClipOnContent(img, before);
  img.setCoords();
  cropMontageLike(img, placed); // a montage panel: the whole row is uncropped
  relayoutGrids(); // panels in a layout grid go back into their cells
  canvas.requestRenderAll();
  canvas.fire('object:modified', { target: img });
  updateScaleBarsForImage(img);
  followSourceImage(img);
  refreshSelectionBar();
}

/** Rotate the selected object by a relative amount (e.g. ±90°), wrapped to 0-359. */
export function rotateSelected(deltaDeg) {
  const active = canvas.getActiveObject();
  if (!active || active.type === 'activeSelection' || refuseLocked(active, 'rotated')) return;
  if (isLine(active)) { setLineGeometry(active, lineLength(active), ((lineAngle(active) + deltaDeg) % 360 + 360) % 360); return; } // around its middle (P7-T4)
  let a = ((active.angle || 0) + deltaDeg) % 360;
  if (a < 0) a += 360;
  const center = active.getCenterPoint();
  active.set('angle', a);
  active.setPositionByOrigin(center, 'center', 'center');
  active.setCoords();
  canvas.requestRenderAll();
  if (hasAttachments(active)) syncAttachments(active);
  canvas.fire('object:modified', { target: active });
}

export function setObjectAngle(deg) {
  const active = canvas.getActiveObject();
  if (!active || active.type === 'activeSelection' || refuseLocked(active, 'rotated')) { refreshSelectionBar(); return; }
  if (isLine(active)) { setLineGeometry(active, lineLength(active), ((deg % 360) + 360) % 360); return; } // its direction, around its middle (P7-T4)
  const center = active.getCenterPoint();
  active.set('angle', ((deg % 360) + 360) % 360);
  active.setPositionByOrigin(center, 'center', 'center');
  active.setCoords();
  canvas.requestRenderAll();
  if (hasAttachments(active)) syncAttachments(active);
  canvas.fire('object:modified', { target: active });
}

/** W/H fields: text boxes resize their box only (font size untouched); everything else is scaled. */
export function applyObjectSizeFromFields(changed = 'width') {
  const active = canvas.getActiveObject();
  if (!active || active.type === 'activeSelection') return;
  if (refuseLocked(active, 'resized')) { refreshSelectionBar(); return; }
  if (holdsScaleBar(active)) { refreshSelectionBar(); return; } // resized only from the Scale bar panel (P5-T9a)
  const w = parseFloat(document.getElementById('obj-width').value);
  const h = parseFloat(document.getElementById('obj-height').value);
  const flatLine = isLine(active) && (active.width < 1e-6 || active.height < 1e-6); // its side of 0 stays 0 (P7-T4)
  if (!(w > 0 || (flatLine && active.width < 1e-6 && changed === 'height')) || !(h > 0 || (flatLine && active.height < 1e-6 && changed === 'width'))) { refreshSelectionBar(); return; }
  if (active.type === 'textbox') { applyTextBoxSize(changed, changed === 'height' ? h : w); return; }

  const current = objectSize(active);
  let targetW = w, targetH = h;
  // A flat line has a side of 0: only its other side stretches (P7-T4); the scale is then baked into its points.
  if (isLine(active) && (current.width < 1e-6 || current.height < 1e-6)) {
    if (current.width < 1e-6 && current.height < 1e-6) { refreshSelectionBar(); return; }
    if (current.width < 1e-6) targetW = current.width = 1; else targetH = current.height = 1;
  } else if (document.getElementById('obj-lock-aspect').checked) {
    const ratio = current.width / current.height;
    if (changed === 'height') targetW = h * ratio; else targetH = w / ratio;
  }
  // Keep the top-left of the bounding box where it was.
  const before = active.getBoundingRect(true, true);
  active.set({ scaleX: active.scaleX * targetW / current.width, scaleY: active.scaleY * targetH / current.height });
  active.setCoords();
  const after = active.getBoundingRect(true, true);
  active.set({ left: active.left + before.left - after.left, top: active.top + before.top - after.top });
  active.setCoords();
  if (active.mfcType === 'insetContour') syncInsetFromContour(active);
  if (hasAttachments(active)) syncAttachments(active);
  canvas.requestRenderAll();
  canvas.fire('object:modified', { target: active });
}

/** X/Y fields move the selection's bounding box to the typed document coordinates. */
export function applyObjectPositionFromFields() {
  const active = canvas.getActiveObject();
  if (!active) return;
  if (refuseLocked(active, 'moved')) { refreshSelectionBar(); return; }
  const x = parseFloat(document.getElementById('obj-x').value), y = parseFloat(document.getElementById('obj-y').value);
  if (!Number.isFinite(x) || !Number.isFinite(y)) { refreshSelectionBar(); return; }
  const box = active.getBoundingRect(true, true);
  active.set({ left: active.left + x - box.left, top: active.top + y - box.top });
  active.setCoords();
  const moved = active.type === 'activeSelection' ? active.getObjects() : [active];
  moved.forEach(o => { if (hasAttachments(o)) syncAttachments(o); if (o.mfcType === 'insetContour') syncInsetFromContour(o); });
  canvas.requestRenderAll();
  canvas.fire('object:modified', { target: active });
}

/** Selected objects matching pred: the active object itself, or the matching members of a multi-selection. */
export function selectedObjects(pred = () => true) {
  const active = canvas && canvas.getActiveObject();
  if (!active) return [];
  return (active.type === 'activeSelection' ? active.getObjects() : [active]).filter(pred);
}
