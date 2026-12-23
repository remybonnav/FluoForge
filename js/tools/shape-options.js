/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The Shape panel's Arrowheads and Star sections (P7-T6). Each shows the selected lines or stars, else what the next
   one drawn will have; a change applies to both. The Line, Arrow and Double arrow icons are the same line with no head,
   one or two: choosing one sets the heads, and changing the heads presses the matching icon. */

import { canvas, currentTool } from '../core/state.js';
import { selectedObjects } from '../ui/selection-bar.js';
import { isLine } from './line.js';
import { installPathRendering } from './path.js';
import { chooseShapeKind, setStar, shapeKind, showShapeKind } from './shape.js';
import { ARROW_SIZE, LINE_KINDS, STAR_INNER, STAR_POINTS, hasArrowheads, inRange, lineKindOf } from './shape-kinds.js';

/** The heads of the next line drawn ('none', 'arrow' or 'open'; size in %) and the next star. */
export const nextArrows = { start: 'none', end: 'none', size: ARROW_SIZE.initial };
export const nextStar = { points: STAR_POINTS.initial, inner: STAR_INNER.initial };
let lastHead = 'arrow'; // the kind of head an arrow icon gives: the last one chosen

const arrowsOf = o => ({ start: o.mfcArrowStart || 'none', end: o.mfcArrowEnd || 'none', size: o.mfcArrowSize || ARROW_SIZE.initial });

/** Gives a line these heads. Without any it keeps no arrowhead field: a plain line, as before P7-T6. */
export function setLineArrows(o, { start, end, size }) {
  const had = hasArrowheads(o);
  Object.assign(o, { mfcArrowStart: start, mfcArrowEnd: end, mfcArrowSize: size });
  if (hasArrowheads(o)) installPathRendering(o);
  else for (const key of ['mfcArrowStart', 'mfcArrowEnd', 'mfcArrowSize']) delete o[key];
  // An open head is drawn with the line's own cap and join: round, so that its tip is where the line ends.
  const open = start === 'open' || end === 'open';
  if (had || hasArrowheads(o)) o.set({ strokeLineCap: open ? 'round' : 'butt', strokeLineJoin: open ? 'round' : 'miter' });
  o.dirty = true;
}

/** Choosing Line, Arrow or Double arrow. */
export function arrowsForKind(kind) {
  if (!LINE_KINDS.includes(kind)) return;
  nextArrows.start = kind === 'double-arrow' ? lastHead : 'none';
  nextArrows.end = kind === 'line' ? 'none' : lastHead;
}

const $ = id => document.getElementById(id);
const lines = () => selectedObjects(isLine);
const stars = () => selectedObjects(o => o.mfcShapeKind === 'star');
const show = (input, value) => { if (document.activeElement !== input || input.tagName === 'SELECT') input.value = value; };

/** Shows the sections that mean something now, with the values of the selection or of the next shape. */
export function refreshShapeOptions() {
  if (!$('shape-arrow-section')) return;
  const drawing = currentTool === 'shape', line = canvas && lines()[0], star = canvas && stars()[0];
  const other = canvas && !line && !star && !!canvas.getActiveObject() && !drawing;
  $('shape-arrow-section').classList.toggle('hidden', !line && (other || !!star || !LINE_KINDS.includes(shapeKind)));
  $('shape-star-section').classList.toggle('hidden', !star && (other || !!line || shapeKind !== 'star'));
  const arrows = line ? arrowsOf(line) : nextArrows;
  $('shape-arrow-start').value = arrows.start; $('shape-arrow-end').value = arrows.end;
  show($('shape-arrow-size'), arrows.size);
  $('shape-arrow-size').disabled = arrows.start === 'none' && arrows.end === 'none';
  show($('shape-star-points'), star ? star.mfcStarPoints || STAR_POINTS.initial : nextStar.points);
  show($('shape-star-inner'), star ? star.mfcStarInner || STAR_INNER.initial : nextStar.inner);
}

const changed = () => { canvas.requestRenderAll(); canvas.fire('object:modified', { target: canvas.getActiveObject() }); };

/** One arrowhead setting changed ('start', 'end' or 'size'): only that one, on every selected line and the next one. */
function changeArrows(key, value) {
  if (key !== 'size' && value !== 'none') lastHead = value;
  const selected = lines();
  selected.forEach(o => setLineArrows(o, { ...arrowsOf(o), [key]: value }));
  Object.assign(nextArrows, selected.length ? arrowsOf(selected[0]) : {}, { [key]: value });
  if (LINE_KINDS.includes(shapeKind)) showShapeKind(lineKindOf(nextArrows.start, nextArrows.end));
  if (selected.length) changed();
  refreshShapeOptions();
}
/** One star setting changed: 'points' or 'inner'. */
function changeStar(key, value) {
  const selected = stars();
  nextStar[key] = value;
  selected.forEach(o => setStar(o, key === 'points' ? value : o.mfcStarPoints || STAR_POINTS.initial, key === 'inner' ? value : o.mfcStarInner || STAR_INNER.initial));
  if (selected.length) changed();
  refreshShapeOptions();
}

/** Wires the icons and both sections (called once at start). */
export function installShapeOptions() {
  if (!$('shape-arrow-section')) return;
  document.querySelectorAll('[data-shape-kind]').forEach(b => b.addEventListener('click', () => chooseShapeKind(b.dataset.shapeKind)));
  $('shape-arrow-start').addEventListener('change', e => changeArrows('start', e.target.value));
  $('shape-arrow-end').addEventListener('change', e => changeArrows('end', e.target.value));
  // A number out of range is brought back into it; anything else puts the value back.
  const number = (id, range, apply, whole) => $(id).addEventListener('change', e => {
    const n = inRange(e.target.value, range), value = n != null && whole ? Math.round(n) : n;
    if (value == null) { e.target.blur(); refreshShapeOptions(); return; }
    e.target.value = value; apply(value);
  });
  number('shape-arrow-size', ARROW_SIZE, v => changeArrows('size', v));
  number('shape-star-points', STAR_POINTS, v => changeStar('points', v), true);
  number('shape-star-inner', STAR_INNER, v => changeStar('inner', v));
  refreshShapeOptions();
}
