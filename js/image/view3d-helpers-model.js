/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Spatial helpers of a 3D view (P6-T8), the pure part: where the wireframe box, the X/Y/Z axes symbol and the floor
   grid are drawn on a 3D view panel. No DOM, so it runs in Node (tests/view3d-helpers-model-regression.mjs), on the
   page (js/image/view3d.js draws them over the panel and over the live viewer while turning) and in exports
   (js/export.js writes them as vector lines in SVG, so PDF, TIFF and PNG have them too). They are never in the pixels.

   They use the renderer's own camera (js/image/volume-model.js): the volume spans x in [0, width], y in [0, height]
   and z in [0, sizeZ × spacing] (source pixels, slice k centred at depth (k + 0.5) × spacing); a point P is seen at
   frame position u = (r0 · (P − C) + pan[0]) × zoom + W/2, v = (r1 · (P − C) + pan[1]) × zoom + H/2 (C the
   volume's centre, r0 and r1 the first two rows of the rotation's matrix), the inverse of the rays renderView casts.
   So the lines follow every turn, zoom and pan exactly.
     - box: the stack's 12 edges;
     - floor grid: lines on the bottom face (y = height), across X and Z, every `spacing` µm from the corner
       x = 0, z = 0 (to scale only when the Z step and pixel size are known; otherwise in pixels, automatic);
       automatic: 1, 2 or 5 × 10ⁿ, at most 10 squares along the longer side;
     - axes: three lines from one point in the panel's bottom-left corner along where X, Y and Z point (X red,
       Y green, Z blue, each with its letter drawn as lines), farthest first; they show the orientation, so their
       length follows the panel, not the zoom.
   Widths are in points on the page, whatever the panel's size. */

import { matrixOf } from './volume-model.js';

export const AXIS_COLORS = Object.freeze({ x: '#ff5050', y: '#50dc50', z: '#5a96ff' });
export const GRID_MAX_CELLS = 10, GRID_LIMIT = 200;
const AXES_SIZE = 0.12, AXES_MARGIN = 0.05, LETTER = 0.28;

/** Maps a point of the volume (source px, depth in px) to frame coordinates (continuous, pixel centres at + 0.5). */
export function projector({ width, height, sizeZ, spacing = 1 }, { rotation, zoom, pan = [0, 0], frame }) {
  const m = matrixOf(rotation), C = [width / 2, height / 2, sizeZ * spacing / 2];
  return (x, y, z) => {
    const d0 = x - C[0], d1 = y - C[1], d2 = z - C[2];
    return [(m[0] * d0 + m[1] * d1 + m[2] * d2 + pan[0]) * zoom + frame[0] / 2, (m[3] * d0 + m[4] * d1 + m[5] * d2 + pan[1]) * zoom + frame[1] / 2];
  };
}

/** The 12 edges of the stack's box, as pairs of [x, y, z] points. */
export function boxEdges({ width, height, sizeZ, spacing = 1 }) {
  const D = sizeZ * spacing, X = [0, width], Y = [0, height], Z = [0, D], out = [];
  for (const y of Y) for (const z of Z) out.push([[0, y, z], [width, y, z]]);
  for (const x of X) for (const z of Z) out.push([[x, 0, z], [x, height, z]]);
  for (const x of X) for (const y of Y) out.push([[x, y, 0], [x, y, D]]);
  return out;
}

/** The smallest 1, 2 or 5 × 10ⁿ giving at most `cells` steps over `extent`. */
export function niceStep(extent, cells = GRID_MAX_CELLS) {
  if (!(extent > 0) || !Number.isFinite(extent)) return 1;
  const raw = extent / cells, p = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const k of [1, 2, 5, 10]) { const s = Number((k * p).toPrecision(12)); if (s >= raw * (1 - 1e-9)) return s; }
  return 10 * p;
}

/**
 * The floor grid's spacing: { px (source px between lines), um (null when it is in pixels), auto, limited (a typed
 * spacing too fine for more than GRID_LIMIT squares, replaced by the automatic one) }. `pixelSizeUm`: the pixel
 * size when the depth is to scale, else null (the grid is then in pixels and automatic).
 */
export function gridSpacing({ width, sizeZ, spacing = 1 }, pixelSizeUm, typedUm) {
  const extentPx = Math.max(width, sizeZ * spacing);
  if (!(pixelSizeUm > 0)) { const px = niceStep(extentPx); return { px, um: null, auto: true, limited: false }; }
  const extentUm = extentPx * pixelSizeUm;
  if (typedUm > 0 && extentUm / typedUm <= GRID_LIMIT) return { px: typedUm / pixelSizeUm, um: typedUm, auto: false, limited: false };
  const um = niceStep(extentUm);
  return { px: um / pixelSizeUm, um, auto: true, limited: typedUm > 0 };
}

/** The floor grid's lines (on y = height): [[x, height, 0] → [x, height, D]] every step, then [0 → width] at each z. */
export function gridEdges({ width, height, sizeZ, spacing = 1 }, step) {
  const D = sizeZ * spacing, out = [];
  if (!(step > 0)) return out;
  const n = (extent) => Math.floor(extent / step * (1 + 1e-9) + 1e-9);
  for (let i = 0; i <= n(width); i++) out.push([[i * step, height, 0], [i * step, height, D]]);
  for (let j = 0; j <= n(D); j++) out.push([[0, height, j * step], [width, height, j * step]]);
  return out;
}

/** Liang–Barsky: the part of a segment inside [0, w] × [0, h], or null. */
export function clipSegment(x1, y1, x2, y2, w, h) {
  let t0 = 0, t1 = 1;
  const dx = x2 - x1, dy = y2 - y1;
  for (const [p, q] of [[-dx, x1], [dx, w - x1], [-dy, y1], [dy, h - y1]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  if (t1 - t0 <= 1e-12 && (dx !== 0 || dy !== 0)) return null;
  return [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy];
}

/** A letter X, Y or Z as line segments, `s` high, centred on (cx, cy) (y down). */
export function letterSegments(letter, cx, cy, s) {
  const w = 0.35 * s, h = 0.5 * s, L = (a, b, c, d) => [cx + a, cy + b, cx + c, cy + d];
  if (letter === 'x') return [L(-w, -h, w, h), L(-w, h, w, -h)];
  if (letter === 'y') return [L(-w, -h, 0, 0), L(w, -h, 0, 0), L(0, 0, 0, h)];
  return [L(-w, -h, w, -h), L(w, -h, -w, h), L(-w, h, w, h)];
}

/**
 * The helpers in a panel's own coordinates (from its centre), for drawing them on the page and in exports.
 *   view: { camera { rotation, zoom, pan, frame }, volume { width, height, sizeZ, spacing }, pixelSizeUm (to scale,
 *     else null), helpers (normalizeHelpers) };
 *   scale: preview px per frame px ([x, y] or one number); crop [x, y, width, height] of the panel in preview px;
 *   docScale [x, y]: document px per preview px (the panel's transform); dpi: the document's.
 * Returns { groups: [{ kind ('grid', 'box', 'axis-x', 'axis-y', 'axis-z'), color, width (preview px),
 * segments: [{ x1, y1, x2, y2 }] }], grid (gridSpacing, when the grid is on) }, or null when nothing is drawn.
 */
export function helperDrawing(view, scale, crop, docScale, dpi) {
  const h = view && view.helpers;
  if (!h || !(h.box.show || h.axes.show || h.grid.show)) return null;
  const [cx0, cy0, cw, ch] = crop, [kx, ky] = Array.isArray(scale) ? scale : [scale, scale];
  const perPt = (dpi || 300) / 72 / Math.max(1e-9, (Math.abs(docScale[0]) + Math.abs(docScale[1])) / 2);
  const project = projector(view.volume, view.camera), groups = [];
  const lines = (edges) => {
    const out = [];
    for (const [a, b] of edges) {
      const [u1, v1] = project(...a), [u2, v2] = project(...b);
      if (Math.abs(u1 - u2) < 1e-9 && Math.abs(v1 - v2) < 1e-9) continue; // seen end-on: a point, not a line
      const c = clipSegment(u1 * kx - cx0, v1 * ky - cy0, u2 * kx - cx0, v2 * ky - cy0, cw, ch);
      if (c) out.push({ x1: c[0] - cw / 2, y1: c[1] - ch / 2, x2: c[2] - cw / 2, y2: c[3] - ch / 2 });
    }
    return out;
  };
  let grid = null;
  if (h.grid.show) {
    grid = gridSpacing(view.volume, view.pixelSizeUm, h.grid.spacing);
    const segments = lines(gridEdges(view.volume, grid.px));
    if (segments.length) groups.push({ kind: 'grid', color: h.grid.color, width: h.grid.width * perPt, segments });
  }
  if (h.box.show) {
    const segments = lines(boxEdges(view.volume));
    if (segments.length) groups.push({ kind: 'box', color: h.box.color, width: h.box.width * perPt, segments });
  }
  if (h.axes.show && cw > 0 && ch > 0) {
    const m = matrixOf(view.camera.rotation), side = Math.min(cw, ch), L = AXES_SIZE * side, s = LETTER * L;
    const ox = AXES_MARGIN * side + L + s, oy = ch - (AXES_MARGIN * side + L + s), k = (kx + ky) / 2;
    const axes = ['x', 'y', 'z'].map((name, i) => ({ name, dx: m[i] * kx / k, dy: m[3 + i] * ky / k, depth: m[6 + i] }));
    axes.sort((a, b) => b.depth - a.depth); // the farthest first, the nearest on top
    for (const a of axes) {
      const ex = ox + a.dx * L, ey = oy + a.dy * L, len = Math.hypot(a.dx, a.dy);
      const [ux, uy] = len > 0.05 ? [a.dx / len, a.dy / len] : [Math.SQRT1_2, -Math.SQRT1_2];
      const raw = [[ox, oy, ex, ey], ...letterSegments(a.name, ex + ux * 0.8 * s, ey + uy * 0.8 * s, s)];
      const segments = [];
      for (const [x1, y1, x2, y2] of raw) {
        const c = clipSegment(x1, y1, x2, y2, cw, ch);
        if (c) segments.push({ x1: c[0] - cw / 2, y1: c[1] - ch / 2, x2: c[2] - cw / 2, y2: c[3] - ch / 2 });
      }
      if (segments.length) groups.push({ kind: 'axis-' + a.name, color: AXIS_COLORS[a.name], width: h.axes.width * perPt, segments });
    }
  }
  return groups.length ? { groups, grid } : null;
}

/** The helpers as SVG <line> elements in the panel's coordinates (from helperDrawing), marked data-view3d-helper. */
export function helpersSVG(drawn) {
  if (!drawn) return '';
  const n = v => String(Math.round(v * 10000) / 10000);
  return drawn.groups.map(g => g.segments.map(s => `<line data-view3d-helper="${g.kind}" x1="${n(s.x1)}" y1="${n(s.y1)}" x2="${n(s.x2)}" y2="${n(s.y2)}" stroke="${g.color}" stroke-width="${n(g.width)}" stroke-linecap="round" fill="none" />\n`).join('')).join('');
}
