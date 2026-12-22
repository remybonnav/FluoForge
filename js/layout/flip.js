/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Flip horizontal and vertical (P7-T3). One object is mirrored in place, around its centre; a selection around
   its centre. Images, plots, shapes, stamps, paths, lines and groups are mirrored (`flipX` / `flipY`, which every
   project already saves, and a rotation becomes its opposite: 30° gives −30°); a line keeps two plain points (P7-T4), its ends
   mirrored. Texts are never mirrored, nor scale bars and colour bars (they hold text): alone they cannot be flipped,
   and in a selection or a group only their place follows, so they still read left to right next to what they
   label. Layout grids, empty frames and inset outlines only move.
   What belongs to a flipped image follows it: its marks and ROIs are mirrored with it (they stay on the same
   pixels), its inset outlines stay on the same pixels, its insets flip in place to show their region the same way,
   and its scale bar, letter and labels keep their places on the panel. Panels of a layout grid stay in their
   cells. One undo step. */

import { pushHistory } from '../core/history.js';
import { canvas } from '../core/state.js';
import { relayoutGrids } from './grid.js';
import { followRoi, onObjectModified as onAnnotationModified } from '../tools/annotate.js';
import { hasAttachments, syncAttachments, syncInsetFromContour } from '../tools/inset.js';
import { isLine, lineEnds, setLineEnds } from '../tools/line.js';
import { isTransformLocked, refuseLocked } from '../ui/locks.js';
import { refreshSelectionBar } from '../ui/selection-bar.js';

const TEXT_TYPES = new Set(['textbox', 'i-text', 'text']);
/** Never mirrored, so that they stay readable: texts, scale bars and colour bars. */
const neverMirrored = o => TEXT_TYPES.has(o.type) || o.mfcType === 'scalebar' || o.mfcType === 'calibrationBar';
/** Only moved by a flip: those, layout grids, empty frames and inset outlines. */
const onlyMoved = o => neverMirrored(o) || o.mfcType === 'layoutGrid' || o.mfcType === 'imageFrame' || o.mfcType === 'insetContour';
/** Whether a flip mirrors this object (a group: when it holds something that is mirrored). */
export const isFlippable = o => !!o && !onlyMoved(o) && (o.type !== 'group' || o.getObjects().some(isFlippable));

export const FLIP_TITLES = {
  h: 'Flip horizontal: mirror left to right, around the centre of the selection (texts are not mirrored: they keep reading left to right and only move)',
  v: 'Flip vertical: mirror top to bottom, around the centre of the selection (texts are not mirrored: they keep reading left to right and only move)'
};
const NOTHING = 'Texts, scale bars and colour bars are never mirrored, so that they stay readable: select an image, a plot, a shape or a path to flip it';
const LOCKED = 'Position/size is locked: unlock it to flip it';

/** Whether the selection can be flipped now, and why not: { ok, title } for `axis` 'h' or 'v'. */
export function flipState(axis, active = canvas && canvas.getActiveObject()) {
  if (!active) return { ok: false, title: FLIP_TITLES[axis] };
  const objects = active.type === 'activeSelection' ? active.getObjects() : [active];
  if (!objects.some(isFlippable)) return { ok: false, title: NOTHING };
  if (isTransformLocked(active)) return { ok: false, title: LOCKED };
  return { ok: true, title: FLIP_TITLES[axis] };
}

// The opposite rotation, exactly (30° gives −30°, the same as 330°): flipped twice, an object is exactly what it was.
const opposite = angle => (angle ? -angle : 0);
const point = (x, y) => new fabric.Point(x, y);
const placeCentre = (o, c) => { o.setPositionByOrigin(c, 'center', 'center'); };
/** Whether every group above `o` is upright (no rotation, no skew): then a text in it keeps its look by moving only. */
function uprightParents(o) {
  for (let g = o.group; g; g = g.group) if ((g.angle || 0) % 360 || g.skewX || g.skewY) return false;
  return true;
}

/**
 * Mirrors `o` with `mirror` (a point of its parent's space → its mirror there): its centre goes to the mirror of
 * its centre; it is mirrored itself unless it is only moved. `page` mirrors a point of the page, and `kept` has
 * the page matrix, before the flip, of each text inside a group (to give it back its look after its groups changed).
 */
function mirrorObject(o, mirror, axis, page, kept) {
  if (isLine(o)) { const [a, b] = lineEnds(o); setLineEnds(o, mirror(a), mirror(b)); return; }
  const c = o.getCenterPoint(), to = mirror(c);
  if (onlyMoved(o)) {
    const m = kept.get(o);
    if (o.group && m && !uprightParents(o)) {
      // Its look on the page stays (its groups turned the other way): its matrix there, at the mirrored place.
      const at = page(point(m[4], m[5])), target = [m[0], m[1], m[2], m[3], at.x, at.y];
      fabric.util.applyTransformToObject(o, fabric.util.multiplyTransformMatrices(fabric.util.invertTransform(o.group.calcTransformMatrix()), target));
    } else if (to.x !== c.x || to.y !== c.y) placeCentre(o, to);
    o.setCoords();
    return;
  }
  const angle = opposite(o.angle), turned = angle !== (o.angle || 0);
  if (o.type === 'group') {
    // The group turns the other way and its contents are mirrored inside it, along its own axis.
    o.set({ angle, skewX: -(o.skewX || 0) || 0, skewY: -(o.skewY || 0) || 0 });
    if (turned || to.x !== c.x || to.y !== c.y) placeCentre(o, to);
    const inside = axis === 'h' ? q => point(-q.x, q.y) : q => point(q.x, -q.y);
    o.getObjects().forEach(child => mirrorObject(child, inside, axis, page, kept));
    o.dirty = true;
  } else {
    o.set(axis === 'h' ? { flipX: !o.flipX, angle } : { flipY: !o.flipY, angle });
    if (turned || to.x !== c.x || to.y !== c.y) placeCentre(o, to);
    o.dirty = true;
  }
  o.setCoords();
}
/** The texts (and other objects only moved) inside groups, with their page matrix before the flip. */
function keptLooks(objects) {
  const kept = new Map();
  const walk = g => g.getObjects().forEach(o => { if (onlyMoved(o)) kept.set(o, o.calcTransformMatrix()); else if (o.type === 'group') walk(o); });
  objects.forEach(o => { if (o.type === 'group' && !onlyMoved(o)) walk(o); });
  return kept;
}
const mirrorAround = (axis, c) => (axis === 'h' ? p => point(2 * c.x - p.x, p.y) : p => point(p.x, 2 * c.y - p.y));
const isPanel = o => !!o && (o.mfcType === 'mfcImage' || o.mfcType === 'mfcVector');

/** Flips the selection horizontally ('h') or vertically ('v'). Returns whether it did. */
export function flipSelection(axis) {
  const active = canvas.getActiveObject();
  if (!active) return false;
  const state = flipState(axis, active);
  if (!state.ok) {
    if (isTransformLocked(active)) refuseLocked(active, 'flipped'); else MFC_UI.toast(NOTHING + '.');
    return false;
  }
  const multi = active.type === 'activeSelection';
  const objects = multi ? active.getObjects().slice() : [active];
  const centre = active.getCenterPoint();
  if (multi) canvas.discardActiveObject(); // back to page coordinates
  const page = mirrorAround(axis, centre), chosen = new Set(objects);
  // What belongs to a flipped image: its marks and ROIs are mirrored with it, around the same centre.
  const panels = objects.filter(o => isPanel(o) && isFlippable(o)), ids = new Set(panels.map(o => o.mfcId));
  const marks = canvas.getObjects().filter(o => o.mfcAnnotationFor && ids.has(o.mfcAnnotationFor) && !chosen.has(o)
    && !(o.type === 'textbox' && (o.mfcRoiFor || o.mfcAutoLabel)) && !isTransformLocked(o));
  const all = [...objects, ...marks], kept = keptLooks(all);
  all.forEach(o => mirrorObject(o, page, axis, page, kept));
  // Its insets flip in place, so that they show their region the way the panel does.
  const insets = canvas.getObjects().filter(o => o.mfcIsInset && ids.has(o.mfcInsetSourceId) && !chosen.has(o) && !isTransformLocked(o));
  insets.forEach(o => mirrorObject(o, mirrorAround(axis, o.getCenterPoint()), axis, null, new Map()));
  const touched = [...all, ...insets], flippedIds = new Set(touched.map(o => o.mfcId));
  touched.forEach(o => { if (o.mfcRoi) followRoi(o); });
  // Marks, ROI labels and auto-labels keep their new places; a moved inset outline shows what it now covers.
  touched.filter(o => !(o.type === 'textbox' && o.mfcRoiFor && flippedIds.has(o.mfcRoiFor))).forEach(o => onAnnotationModified(o));
  touched.filter(o => o.mfcType === 'insetContour' && !ids.has(o.mfcInsetSourceId)).forEach(syncInsetFromContour);
  touched.forEach(o => { if (hasAttachments(o)) syncAttachments(o); });
  if (touched.some(o => o.mfcGridId || o.mfcType === 'layoutGrid')) relayoutGrids(); // grid panels stay in their cells
  if (multi) canvas.setActiveObject(new fabric.ActiveSelection(objects, { canvas }));
  else canvas.setActiveObject(active);
  canvas.requestRenderAll();
  refreshSelectionBar();
  pushHistory();
  return true;
}

/** Wires the options bar's Flip buttons (called once at start). */
export function installFlipButtons() {
  const h = document.getElementById('obj-flip-h'), v = document.getElementById('obj-flip-v');
  if (h) h.addEventListener('click', () => flipSelection('h'));
  if (v) v.addEventListener('click', () => flipSelection('v'));
}
