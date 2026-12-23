/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* What a press with the Shape tool reaches (P7-T6a). The tool stays on after a shape is drawn, so a press either
   selects the object under the mouse or draws the next shape:
   - the selected object's handles, then the topmost object under the mouse, are taken as with the Select tool;
   - images, imported plots, empty frames, layout grids and groups holding one of them are drawn over;
   - an unfilled shape, ROI, inset outline or path is reached on its outline only (or an arrowhead), so that an arrow
     can be drawn inside a frame around a cell. */

import { canvas, currentTool, isHelper } from '../core/state.js';
import { isLine } from './line.js';
import { pathArrowGeometry } from './path-arrows.js';

const REACH = 5; // screen px on each side of an outline, as for a line (js/tools/line.js)
const OUTLINED = ['rect', 'ellipse', 'circle', 'path'];
let scratch = null;

/** An image, or something that stands for or holds images: shapes are drawn over it. */
export function isDrawnOver(o) {
  if (['mfcImage', 'mfcVector', 'imageFrame', 'layoutGrid'].includes(o.mfcType)) return true;
  return o.type === 'group' && (o._objects || []).some(isDrawnOver);
}
const filled = o => { const f = o.fill; return !!f && (typeof f !== 'string' || new fabric.Color(f).getAlpha() > 0); };

/** The object's outline on the screen, as a Path2D. */
function outlineOnScreen(o, m) {
  const p = new Path2D(), at = (x, y) => { const q = fabric.util.transformPoint(new fabric.Point(x, y), m); return [q.x, q.y]; };
  if (o.type === 'path') {
    const { x, y } = o.pathOffset;
    for (const [type, ...v] of o.path) {
      const c = []; for (let i = 0; i + 1 < v.length; i += 2) c.push(...at(v[i] - x, v[i + 1] - y));
      if (type === 'M') p.moveTo(...c); else if (type === 'L') p.lineTo(...c); else if (type === 'C') p.bezierCurveTo(...c);
      else if (type === 'Q') p.quadraticCurveTo(...c); else p.closePath();
    }
    return p;
  }
  // A box, or an ellipse as four curves; a rounded box has the same curves at its corners.
  const w = o.width / 2, h = o.height / 2, round = o.type === 'rect' ? 0 : 1;
  const rx = round ? w : Math.min(o.rx || 0, w), ry = round ? h : Math.min(o.ry || 0, h), k = 0.4477;
  p.moveTo(...at(-w + rx, -h)); p.lineTo(...at(w - rx, -h)); p.bezierCurveTo(...at(w - rx * k, -h), ...at(w, -h + ry * k), ...at(w, -h + ry));
  p.lineTo(...at(w, h - ry)); p.bezierCurveTo(...at(w, h - ry * k), ...at(w - rx * k, h), ...at(w - rx, h));
  p.lineTo(...at(-w + rx, h)); p.bezierCurveTo(...at(-w + rx * k, h), ...at(-w, h - ry * k), ...at(-w, h - ry));
  p.lineTo(...at(-w, -h + ry)); p.bezierCurveTo(...at(-w, -h + ry * k), ...at(-w + rx * k, -h), ...at(-w + rx, -h)); p.closePath();
  return p;
}

/** True when the pointer (screen px of the canvas) is on what the object draws. */
export function isUnder(o, pointer) {
  if (isLine(o) || !OUTLINED.includes(o.type)) return o.containsPoint(pointer);
  if (!scratch) scratch = document.createElement('canvas').getContext('2d');
  const vpt = canvas.viewportTransform, m = fabric.util.multiplyTransformMatrices(vpt, o.calcTransformMatrix());
  const outline = outlineOnScreen(o, m), scale = o.strokeUniform ? 1 : Math.max(Math.abs(o.scaleX), Math.abs(o.scaleY));
  scratch.lineWidth = (o.stroke ? o.strokeWidth || 0 : 0) * scale * vpt[0] + 2 * REACH;
  if (scratch.isPointInStroke(outline, pointer.x, pointer.y) || (filled(o) && scratch.isPointInPath(outline, pointer.x, pointer.y))) return true;
  return o.type === 'path' && [['mfcArrowStart', true], ['mfcArrowEnd', false]].some(([key, start]) => {
    const head = o[key] && o[key] !== 'none' ? pathArrowGeometry(o, start) : null;
    if (!head) return false;
    const area = new Path2D();
    head.map(c => fabric.util.transformPoint(new fabric.Point(c.x - o.pathOffset.x, c.y - o.pathOffset.y), m)).forEach((q, i) => (i ? area.lineTo(q.x, q.y) : area.moveTo(q.x, q.y)));
    return scratch.isPointInPath(area, pointer.x, pointer.y);
  });
}

/** The object a press with the Shape tool selects, or undefined: a shape is drawn. */
export function shapeToolTarget(event) {
  const pointer = canvas.getPointer(event, true), active = canvas.getActiveObject();
  if (active && active._findTargetCorner(pointer, fabric.util.isTouchEvent(event))) return active;
  const objects = canvas.getObjects();
  for (let i = objects.length - 1; i >= 0; i--) {
    const o = objects[i];
    if (!o.visible || !o.evented || isHelper(o)) continue;
    if (isDrawnOver(o)) { if (o.mfcType !== 'layoutGrid' && o.containsPoint(pointer)) return undefined; } // what is behind an image is not under the mouse
    else if (isUnder(o, pointer)) return active && active.type === 'activeSelection' && active.contains(o) ? active : o;
  }
  return undefined;
}

/** With the Shape tool, the canvas finds its target as above; a right-click still finds an image (called once, when
    the canvas is made). */
export function installShapeTarget() {
  const find = canvas.findTarget;
  canvas.findTarget = function (event, skipGroup) {
    if (this.skipTargetFind || currentTool !== 'shape' || (event && event.type === 'contextmenu')) return find.call(this, event, skipGroup);
    this.targets = [];
    return shapeToolTarget(event);
  };
}
