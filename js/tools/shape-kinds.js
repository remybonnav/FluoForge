/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* What the Shape tool draws (P7-T6): the kinds, their names and outlines. Pure functions, no imports.
   - Box and Rounded box are Fabric rectangles, Ellipse an ellipse;
   - Line, Arrow and Double arrow are lines of two points (js/tools/line.js): an arrow is a line with an arrowhead
     (`mfcArrowStart`, `mfcArrowEnd`: 'arrow' filled or 'open'; `mfcArrowSize` in %, 100 when absent);
   - Block arrow, Triangle and Star are closed paths filling the box dragged; a star keeps its number of points and
     its inner radius (`mfcStarPoints`, `mfcStarInner` in % of the outer one). */

export const LINE_KINDS = ['line', 'arrow', 'double-arrow'];
export const OUTLINE_KINDS = ['block-arrow', 'triangle', 'star'];
/** The kinds for which Square (or Shift) means something: a square, a circle, equal sides, a regular star. */
export const ASPECT_KINDS = ['rect', 'rounded', 'ellipse', 'triangle', 'star'];

export const STAR_POINTS = { min: 3, max: 12, initial: 5 };
export const STAR_INNER = { min: 10, max: 95, initial: 42 };
export const ARROW_SIZE = { min: 50, max: 400, initial: 100 };
/** `value` as a number within `range`, or null when it is not a number. */
export const inRange = (value, range) => { const n = parseFloat(value); return Number.isFinite(n) ? Math.min(range.max, Math.max(range.min, n)) : null; };

const isHead = kind => kind === 'arrow' || kind === 'open';
export const hasArrowheads = o => !!o && (isHead(o.mfcArrowStart) || isHead(o.mfcArrowEnd));
/** The line kind with these ends: 'line', 'arrow' (one head) or 'double-arrow'. */
export const lineKindOf = (start, end) => LINE_KINDS[(isHead(start) ? 1 : 0) + (isHead(end) ? 1 : 0)];

const NAMES = { rounded: 'rounded box', 'block-arrow': 'block arrow', arrow: 'arrow', 'double-arrow': 'double arrow' };
/** The name of a shape (or its saved JSON) in lists and messages: "rounded box", "arrow", else its kind; '' for a box. */
export function shapeName(o) {
  const kind = o.mfcShapeKind === 'line' ? lineKindOf(o.mfcArrowStart, o.mfcArrowEnd) : o.mfcShapeKind;
  return NAMES[kind] || kind || '';
}

/** The corner radius of a new rounded box: a fifth of its shorter side. */
export const cornerRadius = (w, h) => Math.min(w, h) / 5;

/** The corners of a star, stretched to fill the box 0…1 × 0…1, and the width ÷ height of the regular star. */
function starCorners(points, inner) {
  const list = [];
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + i * Math.PI / points, r = i % 2 ? inner / 100 : 1;
    list.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const xs = list.map(p => p[0]), ys = list.map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  return { corners: list.map(([x, y]) => [(x - x0) / w, (y - y0) / h]), aspect: w / h };
}
/** Width ÷ height kept with Square or Shift. */
export function regularAspect(kind, { points = STAR_POINTS.initial, inner = STAR_INNER.initial } = {}) {
  return kind === 'triangle' ? 2 / Math.sqrt(3) : kind === 'star' ? starCorners(points, inner).aspect : 1;
}

/** The closed outline of a block arrow, triangle or star filling the box: path commands [['M', x, y], ['L', x, y]…, ['Z']].
    `left`: a block arrow pointing left. */
export function outlineCommands(kind, { x, y, w, h }, { points = STAR_POINTS.initial, inner = STAR_INNER.initial, left = false } = {}) {
  let corners;
  if (kind === 'triangle') corners = [[0.5, 0], [1, 1], [0, 1]];
  else if (kind === 'star') corners = starCorners(points, inner).corners;
  else {
    const neck = w > 0 ? 1 - Math.min(0.6 * h, 0.6 * w) / w : 0.4; // the head: 0.6 × the height, at most 0.6 × the length
    corners = [[0, 0.27], [neck, 0.27], [neck, 0], [1, 0.5], [neck, 1], [neck, 0.73], [0, 0.73]];
    if (left) corners = corners.map(([a, b]) => [1 - a, b]);
  }
  return [...corners.map(([a, b], i) => [i ? 'L' : 'M', x + a * w, y + b * h]), ['Z']];
}
