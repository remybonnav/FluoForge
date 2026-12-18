/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Lines (P7-T4). A line from the Shape tool is a path of two points (`mfcShapeKind: 'line'`), and it is never a
   box: selected alone it shows one handle at each end and no border, side, corner or rotation handle. Dragging an
   end moves that end only (Shift: 0°, 45° or 90° from the other end; it snaps like a moved object, Alt drags freely);
   dragging the line moves it. A line keeps no scale, skew, flip or rotation: `normalizeLine` bakes them into its two
   points, at the same place and with the same look (when it is opened, after a change, and when it leaves a
   selection or a group), so its line width is only ever the Line width setting. The Shape panel's Line section
   types its length and angle, or sets it horizontal or vertical, around its middle. */

import { canvas } from '../core/state.js';
import { zoomLevel } from '../core/zoom.js';
import { clearSnapGuides, snapPoint } from '../layout/snap.js';
import { isTransformLocked, refuseLocked } from '../ui/locks.js';
import { refreshSelectionBar } from '../ui/selection-bar.js';

/** True for a line from the Shape tool. */
export const isLine = o => !!o && o.type === 'path' && o.mfcShapeKind === 'line';

const HIT_PX = 5; // a click this far from a line's stroke (screen px) still reaches it

const at = (x, y) => new fabric.Point(x, y);
/** The two points of the line's path (its first and last command), in the path's own coordinates. */
function commandEnds(o) {
  const p = o.path || [], first = p[0] || ['M', 0, 0], last = p[p.length - 1] || first;
  return [at(first[first.length - 2], first[first.length - 1]), at(last[last.length - 2], last[last.length - 1])];
}
const toLocal = (o, q) => at(q.x - o.pathOffset.x, q.y - o.pathOffset.y);

/** The line's two ends: in its parent's space (the page, or the group holding it) by default, or with `matrix`. */
export function lineEnds(o, matrix = o.calcOwnMatrix()) {
  return commandEnds(o).map(q => fabric.util.transformPoint(toLocal(o, q), matrix));
}

/** Puts the line's ends at a and b (in its parent's space), with no scale, skew, flip or rotation. */
export function setLineEnds(o, a, b) {
  o.set({ scaleX: 1, scaleY: 1, skewX: 0, skewY: 0, flipX: false, flipY: false, angle: 0 });
  o._setPath([['M', a.x, a.y], ['L', b.x, b.y]]);
  const landed = fabric.util.transformPoint(toLocal(o, commandEnds(o)[0]), o.calcOwnMatrix());
  o.set({ left: o.left + a.x - landed.x, top: o.top + a.y - landed.y });
  o.setCoords(); o.dirty = true;
}

const isPlain = o => o.scaleX === 1 && o.scaleY === 1 && !o.skewX && !o.skewY && !o.flipX && !o.flipY && !((o.angle || 0) % 360);

/** Bakes a line's scale, skew, flip and rotation into its two points (same place, same look). Returns whether
    it changed anything. A line inside a selection of several objects is left alone: the selection holds it. */
export function normalizeLine(o) {
  if (!isLine(o) || isPlain(o) || (o.group && o.group.type === 'activeSelection')) return false;
  const [a, b] = lineEnds(o);
  setLineEnds(o, a, b);
  return true;
}

/** Length (document px) and angle (degrees, clockwise from the first end, 0 to 360) of a line. */
export function lineLength(o) { const [a, b] = lineEnds(o); return Math.hypot(b.x - a.x, b.y - a.y); }
export function lineAngle(o) {
  const [a, b] = lineEnds(o), deg = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
  return ((deg % 360) + 360) % 360;
}

/** Shift: the point on the nearest 0°, 45° or 90° direction from `origin`, at the same distance. */
export function constrainTo45(p, origin) {
  const dx = p.x - origin.x, dy = p.y - origin.y, r = Math.hypot(dx, dy);
  if (!r) return at(p.x, p.y);
  const step = Math.PI / 4, angle = Math.round(Math.atan2(dy, dx) / step) * step;
  // Exact on the axes: no 1e-14 left over from cos and sin.
  const c = Math.round(Math.cos(angle) * 1e12) / 1e12, s = Math.round(Math.sin(angle) * 1e12) / 1e12;
  return at(origin.x + c * r, origin.y + s * r);
}

/** Gives the line this length and angle around its middle (after a typed value, Horizontal or Vertical). */
export function setLineGeometry(o, length, angle) {
  if (!isLine(o) || !(length > 0) || !Number.isFinite(angle)) return false;
  if (refuseLocked(o, 'reshaped')) return false;
  const [a, b] = lineEnds(o), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, t = angle * Math.PI / 180;
  const hx = Math.round(Math.cos(t) * 1e12) / 1e12 * length / 2, hy = Math.round(Math.sin(t) * 1e12) / 1e12 * length / 2;
  setLineEnds(o, at(mx - hx, my - hy), at(mx + hx, my + hy));
  canvas.requestRenderAll();
  canvas.fire('object:modified', { target: o });
  refreshLinePanel();
  return true;
}
/** Horizontal (0° or 180°) or vertical (90° or 270°), keeping which way the line points and its middle. */
export function straightenLine(o, vertical) {
  if (!isLine(o)) return false;
  const t = lineAngle(o) * Math.PI / 180;
  const angle = vertical ? (Math.sin(t) < 0 ? 270 : 90) : (Math.cos(t) < 0 ? 180 : 0);
  return setLineGeometry(o, lineLength(o), angle);
}

// ---- the two end handles ----
function renderEnd(ctx, left, top, _style, o) {
  ctx.save(); ctx.beginPath(); ctx.arc(left, top, 6, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = o.borderColor || '#5b8cff'; ctx.lineWidth = 2; ctx.fill(); ctx.stroke(); ctx.restore();
}
function endControl(index) {
  return new fabric.Control({
    cursorStyle: 'crosshair', actionName: 'moveLineEnd', cornerSize: 16,
    positionHandler: (_dim, _matrix, o) => {
      const m = fabric.util.multiplyTransformMatrices(o.canvas ? o.canvas.viewportTransform : fabric.iMatrix, o.calcTransformMatrix());
      return fabric.util.transformPoint(toLocal(o, commandEnds(o)[index]), m);
    },
    // Where the end was grabbed, so it does not jump to the pointer (x, y: document coordinates).
    mouseDownHandler: (_evt, transform, x, y) => {
      const end = lineEnds(transform.target)[index];
      transform.mfcLineGrab = at(end.x - x, end.y - y);
      return false;
    },
    actionHandler: (evt, transform, x, y) => {
      const o = transform.target;
      if (isTransformLocked(o)) return false;
      const ends = lineEnds(o), grab = transform.mfcLineGrab || at(0, 0);
      let p = at(x + grab.x, y + grab.y);
      if (evt.shiftKey) { clearSnapGuides(); p = constrainTo45(p, ends[1 - index]); }
      else if (evt.altKey) clearSnapGuides();
      else p = snapPoint(p, o);
      if (Math.abs(p.x - ends[index].x) < 1e-9 && Math.abs(p.y - ends[index].y) < 1e-9) return false;
      ends[index] = p;
      setLineEnds(o, ends[0], ends[1]);
      refreshLinePanel(); refreshSelectionBar();
      return true;
    },
    render: renderEnd
  });
}

/** A click reaches a line only on its stroke (or a few screen px from it), not in the empty box around it. */
function containsPointOnLine(point, lines, absolute, calculate) {
  if (this.group || lines) return fabric.Object.prototype.containsPoint.call(this, point, lines, absolute, calculate);
  const vpt = this.canvas && !absolute ? this.canvas.viewportTransform : fabric.iMatrix;
  const m = fabric.util.multiplyTransformMatrices(vpt, this.calcTransformMatrix());
  const [a, b] = commandEnds(this).map(q => fabric.util.transformPoint(toLocal(this, q), m));
  const zoom = absolute ? 1 : (vpt[0] || 1), reach = (this.strokeWidth || 0) * zoom / 2 + (absolute ? HIT_PX / (zoomLevel || 1) : HIT_PX);
  const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy)) <= reach;
}

/** Makes a Shape-tool line a line: two end handles, no box, clicked on its stroke; bakes any scale it carries. */
export function installLineControls(o) {
  if (!isLine(o)) return;
  normalizeLine(o);
  o.controls = { p0: endControl(0), p1: endControl(1) };
  o.hasBorders = false;
  o.containsPoint = containsPointOnLine;
  o.setCoords();
}
/** Takes the line behaviour off an object that stops being a line (Modify points turns it into a path). */
export function removeLineControls(o) { delete o.containsPoint; }

/** A selection of several objects holding a line was resized, or a group holding a line was ungrouped: the
    selection is rebuilt from the same objects, so that each line in it is two clean points again (letting go of
    the selection gives each line its scale, which is then baked in). */
export function settleLinesInSelection(sel) {
  if (!sel || sel.type !== 'activeSelection') return false;
  const objects = sel.getObjects(), lines = objects.filter(isLine);
  if (!lines.length) return false;
  const resized = sel.scaleX !== 1 || sel.scaleY !== 1 || sel.skewX || sel.skewY || sel.flipX || sel.flipY;
  if (!resized && lines.every(isPlain)) return false;
  canvas.discardActiveObject();
  objects.forEach(normalizeLine);
  canvas.setActiveObject(new fabric.ActiveSelection(objects, { canvas }));
  canvas.requestRenderAll();
  return true;
}

// ---- the Shape panel's Line section ----
const one = () => { const o = canvas && canvas.getActiveObject(); return isLine(o) ? o : null; };
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

/** Shows the Line section for one selected line, with its length and angle. */
export function refreshLinePanel() {
  const section = document.getElementById('shape-line-section');
  if (!section) return;
  const o = one();
  section.classList.toggle('hidden', !o);
  if (!o) return;
  const locked = isTransformLocked(o);
  const length = document.getElementById('shape-line-length'), angle = document.getElementById('shape-line-angle');
  if (document.activeElement !== length) length.value = round(lineLength(o), 3);
  if (document.activeElement !== angle) angle.value = round(lineAngle(o), 1);
  ['shape-line-length', 'shape-line-angle', 'shape-line-horizontal', 'shape-line-vertical'].forEach(id => { document.getElementById(id).disabled = locked; });
}

/** Wires the Line section (called once at start). */
export function installLinePanel() {
  const length = document.getElementById('shape-line-length'), angle = document.getElementById('shape-line-angle');
  if (!length) return;
  const typed = () => {
    const o = one(); if (!o) return;
    const l = parseFloat(length.value), a = parseFloat(angle.value);
    if (!(l > 0) || !Number.isFinite(a)) { refreshLinePanel(); return; }
    setLineGeometry(o, l, a);
  };
  length.addEventListener('change', typed);
  angle.addEventListener('change', typed);
  document.getElementById('shape-line-horizontal').addEventListener('click', () => { const o = one(); if (o) straightenLine(o, false); });
  document.getElementById('shape-line-vertical').addEventListener('click', () => { const o = one(); if (o) straightenLine(o, true); });
}
