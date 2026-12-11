/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Orthogonal views of a Z stack (P5-T11), without Fabric or the DOM, so they are tested in Node.
   One panel shows three views of the stack's raw planes, as in Fiji: XY at slice Z (top left), XZ at row Y below
   it, YZ at column X on its right; the bottom-right corner and the gap between the views are 0 (black).
     layout: width W + gap + D, height H + gap + D (source px), D = the stack's depth to scale: sizeZ × spacing
             (spacing = Z step ÷ pixel size, 1 when either is not set), rounded.
   Every pixel of a view is one voxel of the stack, never interpolated: a side view's row (or column) d shows the
   slice whose depth contains it; a side view thicker than one plane shows the maximum over `thickness` rows (XZ)
   or columns (YZ) centred on Y (or X).
   Zoom (1 = the whole stack) magnifies the three views together, each showing a window of its plane: centred on
   `center` = [cx, cy, cz] (source px and slices), kept inside the stack. Each source pixel then covers zoom × zoom
   pixels of the view (nearest), so the views stay exact.
   The crosshair is never in the pixels: crosshairSegments gives its lines (vector, drawn by the panel and the
   exports): X through XY and XZ, Y through XY and YZ, Z across XZ and YZ, through the middle of their voxels.
   P6-T7: the gap and the empty corner have one colour, `gapColor` (black by default). The pixels there stay 0: the
   colour is drawn over them like the crosshair (gapRects, panelGapFill), and written as vector rectangles in SVG
   and PDF (gapSVG), so the views stay exact.
   P6-T7b: or the gap and corner are transparent (`gapTransparent`, off by default; the colour is kept for when it is
   turned off): nothing is drawn over them and the panel's picture is transparent there (gapMask, the composite's
   alpha), so what is behind the panel shows; the pixels stay 0. */

export const ORTHO_ZOOM_MIN = 1, ORTHO_ZOOM_MAX = 32, GAP_MAX = 500, THICKNESS_MAX = 999, DEPTH_MAX = 8192, WIDTH_PT_MAX = 20;
export const ORTHO_DEFAULTS = Object.freeze({ gap: 10, thickness: 1, zoom: 1, crosshair: Object.freeze({ show: true, color: '#ffff00', width: 0.5 }), gapColor: '#000000', gapTransparent: false });

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, fallback) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : fallback);
const int = (v, fallback, lo, hi) => clamp(Math.round(num(v, fallback)), lo, hi);
const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Complete, checked settings. `dims` ({ width, height, sizeZ, sizeT }), when given, keeps X, Y, Z, the time point
 * and the centre inside the stack (X, Y and Z default to its middle).
 * @returns {{x:number,y:number,z:number,tIndex:number,thickness:number,crosshair:{show:boolean,color:string,width:number},gap:number,gapColor:string,gapTransparent:boolean,zoom:number,center:number[]}}
 */
export function normalizeOrtho(o = {}, dims = null) {
  const W = dims ? Math.max(1, dims.width | 0) : Infinity, H = dims ? Math.max(1, dims.height | 0) : Infinity;
  const Z = dims ? Math.max(1, dims.sizeZ | 0) : Infinity, T = dims ? Math.max(1, dims.sizeT | 0) : Infinity;
  const mid = (n, fallback) => (Number.isFinite(n) ? Math.floor(n / 2) : fallback);
  const c = o.crosshair || {};
  const zoom = clamp(num(o.zoom, 1), ORTHO_ZOOM_MIN, ORTHO_ZOOM_MAX);
  const out = {
    x: int(o.x, mid(W, 0), 0, W - 1), y: int(o.y, mid(H, 0), 0, H - 1), z: int(o.z, mid(Z, 0), 0, Z - 1),
    tIndex: int(o.tIndex, 0, 0, T - 1), thickness: int(o.thickness, ORTHO_DEFAULTS.thickness, 1, THICKNESS_MAX),
    crosshair: { show: c.show !== false, color: HEX.test(c.color || '') ? c.color.toLowerCase() : ORTHO_DEFAULTS.crosshair.color,
      width: clamp(num(c.width, ORTHO_DEFAULTS.crosshair.width), 0.05, WIDTH_PT_MAX) },
    gap: int(o.gap, ORTHO_DEFAULTS.gap, 0, GAP_MAX), gapColor: HEX.test(o.gapColor || '') ? o.gapColor.toLowerCase() : ORTHO_DEFAULTS.gapColor,
    gapTransparent: o.gapTransparent === true, zoom, center: null
  };
  const centre = Array.isArray(o.center) ? o.center : [];
  // The window (the stack ÷ zoom) stays inside the stack: at zoom 1 the centre is the stack's middle.
  const keep = (v, n) => (Number.isFinite(n) ? clamp(num(v, n / 2), n / (2 * zoom), n - n / (2 * zoom)) : num(v, 0));
  out.center = [keep(centre[0], W), keep(centre[1], H), keep(centre[2], Z)];
  return out;
}

/**
 * Where the three views are in the panel's planes (source px): { W, H, D, gap, width, height, xy, xz, yz, toScale,
 * capped }, each view { x, y, width, height }. `spacing` is the depth of one slice in pixels.
 */
export function orthoLayout({ width, height, sizeZ, spacing = 1, toScale = true }, gap = ORTHO_DEFAULTS.gap) {
  const W = Math.max(1, width | 0), H = Math.max(1, height | 0), Z = Math.max(1, sizeZ | 0), g = int(gap, ORTHO_DEFAULTS.gap, 0, GAP_MAX);
  const full = Math.max(1, Math.round(Z * (spacing > 0 ? spacing : 1))), D = Math.min(DEPTH_MAX, full);
  return { W, H, D, sizeZ: Z, gap: g, width: W + g + D, height: H + g + D, spacing: D / Z, toScale: toScale && D === full, capped: D < full,
    xy: { x: 0, y: 0, width: W, height: H }, xz: { x: 0, y: H + g, width: W, height: D }, yz: { x: W + g, y: 0, width: D, height: H } };
}

/** The windows the views show for these settings: x0, y0 (source px) and d0 (slices) at the views' left or top edge, and the zoom. */
export function orthoWindow(layout, o) {
  const zoom = o.zoom, [cx, cy, cz] = o.center;
  return { zoom, x0: cx - layout.W / (2 * zoom), y0: cy - layout.H / (2 * zoom), d0: cz - layout.sizeZ / (2 * zoom) };
}

/** The source column, row or slice of each pixel along a view's axis: n pixels from `start` (source units), `per` view px per unit. */
function axisMap(n, start, per, size) {
  const out = new Int32Array(n);
  for (let i = 0; i < n; i++) out[i] = clamp(Math.floor(start + (i + 0.5) / per), 0, size - 1);
  return out;
}

/**
 * The panel's plane of one channel: `planes` are the channel's Z planes (each width × height, rows from the top),
 * `o` normalized settings for this stack. Returns an array of the planes' type, layout.width × layout.height.
 * `previous` ({ planes, layout, o, out }: the last render of this channel) lets only the moved views be cut again.
*/
export function renderOrtho(planes, layout, o, previous = null) {
  const { W, H, D, sizeZ } = layout, TW = layout.width, TH = layout.height;
  // A render of the same planes, layout, window and thickness: only the views whose plane moved are cut again (a
  // new array all the same, so what keeps the old one is not changed).
  const p0 = previous && previous.planes === planes && previous.layout.width === TW && previous.layout.height === TH && previous.layout.D === D &&
    previous.layout.gap === layout.gap && previous.o.zoom === o.zoom && previous.o.thickness === o.thickness && previous.o.center.every((v, i) => v === o.center[i]) ? previous.o : null;
  const out = p0 ? previous.out.slice() : new (planes[0].constructor)(TW * TH);
  const doXY = !p0 || p0.z !== o.z, doXZ = !p0 || p0.y !== o.y, doYZ = !p0 || p0.x !== o.x;
  const win = orthoWindow(layout, o), zoom = win.zoom, perSlice = zoom * D / sizeZ;
  const xs = axisMap(W, win.x0, zoom, W), ys = axisMap(H, win.y0, zoom, H), zs = axisMap(D, win.d0, perSlice, sizeZ);
  const n = o.thickness, half = Math.floor((n - 1) / 2);
  // XY at Z.
  const plane = planes[clamp(o.z, 0, sizeZ - 1)];
  if (doXY) for (let r = 0; r < H; r++) { const from = ys[r] * W, to = r * TW; for (let c = 0; c < W; c++) out[to + c] = plane[from + xs[c]]; }
  // XZ at Y (rows y0…y1 when thicker), below.
  const ylo = clamp(o.y - half, 0, H - 1), yhi = clamp(o.y - half + n - 1, 0, H - 1);
  if (doXZ) for (let r = 0; r < D; r++) {
    const p = planes[zs[r]], to = (layout.xz.y + r) * TW;
    if (ylo === yhi) { const from = ylo * W; for (let c = 0; c < W; c++) out[to + c] = p[from + xs[c]]; continue; }
    for (let c = 0; c < W; c++) {
      const x = xs[c]; let best = p[ylo * W + x];
      for (let y = ylo + 1; y <= yhi; y++) { const v = p[y * W + x]; if (v > best) best = v; }
      out[to + c] = best;
    }
  }
  // YZ at X (columns x0…x1 when thicker), on the right.
  const xlo = clamp(o.x - half, 0, W - 1), xhi = clamp(o.x - half + n - 1, 0, W - 1), left = layout.yz.x;
  if (doYZ) for (let c = 0; c < D; c++) {
    const p = planes[zs[c]];
    for (let r = 0; r < H; r++) {
      const from = ys[r] * W; let best = p[from + xlo];
      for (let x = xlo + 1; x <= xhi; x++) { const v = p[from + x]; if (v > best) best = v; }
      out[r * TW + left + c] = best;
    }
  }
  return out;
}

/**
 * The crosshair's lines in the panel's planes (source px, continuous): [{ x1, y1, x2, y2, axis }], axis 'x' (the
 * line at X, vertical), 'y' (at Y, horizontal) or 'z' (at Z: horizontal in XZ, vertical in YZ). A line whose voxel
 * is outside its view's window (zoomed in) is left out. Empty when the crosshair is off.
 */
export function crosshairSegments(layout, o) {
  if (!o.crosshair || !o.crosshair.show) return [];
  const { W, H, D, sizeZ } = layout, win = orthoWindow(layout, o), zoom = win.zoom, out = [];
  const inside = (v, n) => v >= 0 && v <= n;
  const u = (o.x + 0.5 - win.x0) * zoom, v = (o.y + 0.5 - win.y0) * zoom, p = (o.z + 0.5 - win.d0) * zoom * D / sizeZ;
  if (inside(u, W)) out.push({ axis: 'x', x1: u, y1: 0, x2: u, y2: H }, { axis: 'x', x1: u, y1: layout.xz.y, x2: u, y2: layout.xz.y + D });
  if (inside(v, H)) out.push({ axis: 'y', x1: 0, y1: v, x2: W, y2: v }, { axis: 'y', x1: layout.yz.x, y1: v, x2: layout.yz.x + D, y2: v });
  if (inside(p, D)) out.push({ axis: 'z', x1: 0, y1: layout.xz.y + p, x2: W, y2: layout.xz.y + p }, { axis: 'z', x1: layout.yz.x + p, y1: 0, x2: layout.yz.x + p, y2: H });
  return out;
}

/** The view under a point of the panel's planes (source px): 'xy', 'xz', 'yz' or null (the gap, the empty corner). */
export function viewAt(layout, px, py) {
  for (const name of ['xy', 'xz', 'yz']) { const r = layout[name]; if (px >= r.x && px < r.x + r.width && py >= r.y && py < r.y + r.height) return name; }
  return null;
}

/**
 * The voxel under a point (source px of the panel's planes) of `view`, the point kept inside that view (a drag
 * that leaves it keeps moving along its axes): { x, y, z }, each null when the view does not set it.
 */
export function voxelAt(layout, o, view, px, py) {
  const win = orthoWindow(layout, o), r = layout[view], zoom = win.zoom, perSlice = zoom * layout.D / layout.sizeZ;
  const lx = clamp(px - r.x, 0, r.width - 1e-9), ly = clamp(py - r.y, 0, r.height - 1e-9);
  const X = a => clamp(Math.floor(win.x0 + a / zoom), 0, layout.W - 1), Y = a => clamp(Math.floor(win.y0 + a / zoom), 0, layout.H - 1);
  const Z = a => clamp(Math.floor(win.d0 + a / perSlice), 0, layout.sizeZ - 1);
  if (view === 'xy') return { x: X(lx), y: Y(ly), z: null };
  if (view === 'xz') return { x: X(lx), y: null, z: Z(ly) };
  return { x: null, y: Y(ly), z: Z(lx) };
}

/** Moves the centre by a drag of (dx, dy) panel-plane px in `view` (the picture follows the pointer); returns the new centre (not yet kept inside). */
export function panBy(layout, o, view, dx, dy) {
  const [cx, cy, cz] = o.center, zoom = o.zoom, perSlice = zoom * layout.D / layout.sizeZ;
  if (view === 'xz') return [cx - dx / zoom, cy, cz - dy / perSlice];
  if (view === 'yz') return [cx, cy - dy / zoom, cz - dx / perSlice];
  return [cx - dx / zoom, cy - dy / zoom, cz];
}

/**
 * The centre after zooming to `zoom` about a point of the panel's planes (px, py): the voxel under it stays under
 * it (along the axes of the view it is in; the third axis keeps its centre). Without a point, about the middle.
 */
export function zoomAbout(layout, o, zoom, px = null, py = null) {
  const z1 = clamp(zoom, ORTHO_ZOOM_MIN, ORTHO_ZOOM_MAX), z0 = o.zoom, view = px == null ? null : viewAt(layout, px, py);
  let [cx, cy, cz] = o.center;
  const r = view ? layout[view] : null, k = layout.sizeZ / layout.D;
  // A coordinate at view offset a stays: centre' = centre + (a − n/2)·(1/z0 − 1/z1) in source units.
  const keep = (c, a, n, unit = 1) => c + (a - n / 2) * unit * (1 / z0 - 1 / z1);
  if (view === 'xy') { cx = keep(cx, px - r.x, r.width); cy = keep(cy, py - r.y, r.height); }
  else if (view === 'xz') { cx = keep(cx, px - r.x, r.width); cz = keep(cz, py - r.y, r.height, k); }
  else if (view === 'yz') { cy = keep(cy, py - r.y, r.height); cz = keep(cz, px - r.x, r.width, k); }
  return { zoom: z1, center: [cx, cy, cz] };
}

/** The settings as saved (display.ortho, schema 12; gapColor since schema 14, gapTransparent since schema 15). */
export function orthoToJSON(o) {
  return { x: o.x, y: o.y, z: o.z, tIndex: o.tIndex, thickness: o.thickness,
    crosshair: { show: !!o.crosshair.show, color: o.crosshair.color, width: o.crosshair.width }, gap: o.gap, gapColor: o.gapColor, gapTransparent: !!o.gapTransparent, zoom: o.zoom, center: o.center.slice() };
}

/**
 * What is not a view, in the panel's planes (source px): the gap between XY and YZ, the gap between XY and XZ, and
 * the bottom-right corner with the gap where the two cross: [{ x, y, width, height }] (P6-T7). No gap: the corner only.
 */
export function gapRects(layout) {
  const { W, H, D, gap: g } = layout, out = [];
  if (g > 0) out.push({ x: W, y: 0, width: g, height: H }, { x: 0, y: H, width: W, height: g });
  out.push({ x: W, y: H, width: g + D, height: g + D });
  return out;
}

/**
 * The panel's alpha plane when its gap and corner are transparent (P6-T7b): `layout.width` × `layout.height` bytes,
 * 0 over every gap rectangle and the corner (gapRects), 255 over the three views.
 */
export function gapMask(layout) {
  const mask = new Uint8Array(layout.width * layout.height).fill(255);
  for (const r of gapRects(layout)) for (let y = r.y; y < r.y + r.height; y++) mask.fill(0, y * layout.width + r.x, y * layout.width + r.x + r.width);
  return mask;
}

/**
 * The gap and corner in a panel's own coordinates, for drawing them (on the page and in exports), with the same
 * arguments as panelCrosshair (`docScale` and `dpi` are not needed: a rectangle has no line width). Returns
 * { color, rects: [{ x, y, width, height }] } from the panel's centre, cut to the crop; null when nothing shows (also when they are transparent).
 */
export function panelGapFill(info, scale, crop) {
  if (!info || !info.settings || !info.layout || info.settings.gapTransparent) return null;
  const [cx0, cy0, cw, ch] = crop, [kx, ky] = Array.isArray(scale) ? scale : [scale, scale], out = [];
  for (const r of gapRects(info.layout)) {
    const x1 = clamp(r.x * kx - cx0, 0, cw), y1 = clamp(r.y * ky - cy0, 0, ch);
    const x2 = clamp((r.x + r.width) * kx - cx0, 0, cw), y2 = clamp((r.y + r.height) * ky - cy0, 0, ch);
    if (x2 - x1 > 0 && y2 - y1 > 0) out.push({ x: x1 - cw / 2, y: y1 - ch / 2, width: x2 - x1, height: y2 - y1 });
  }
  return out.length ? { color: info.settings.gapColor || ORTHO_DEFAULTS.gapColor, rects: out } : null;
}

/** The gap and corner as SVG <rect> elements in the panel's coordinates (from panelGapFill), marked data-ortho-gap. */
export function gapSVG(fill) {
  if (!fill) return '';
  const n = v => String(Math.round(v * 10000) / 10000);
  return fill.rects.map(r => `<rect data-ortho-gap="1" x="${n(r.x)}" y="${n(r.y)}" width="${n(r.width)}" height="${n(r.height)}" fill="${fill.color}" stroke="none" />
`).join('');
}

/**
 * The crosshair in a panel's own coordinates, for drawing it (on the page and in exports): `info` the panel's
 * raw.orthoInfo, `scale` preview px per source px (the panel's working scale; [x, y] or one number), `crop` [x, y, width, height] of the
 * panel in preview px, `docScale` [x, y] document px per preview px (the panel's transform), `dpi` the document's.
 * Returns { color, segments: [{x1,y1,x2,y2,width}] } from the panel's centre, each width (preview px) the crosshair's
 * width in points on the page; the segments are cut to the crop. Null when there is nothing to draw.
 */
export function panelCrosshair(info, scale, crop, docScale, dpi) {
  if (!info || !info.settings || !info.settings.crosshair.show) return null;
  const [cx0, cy0, cw, ch] = crop, ptPx = info.settings.crosshair.width / 72 * (dpi || 300), out = [];
  const [kx, ky] = Array.isArray(scale) ? scale : [scale, scale];
  for (const s of crosshairSegments(info.layout, info.settings)) {
    let x1 = s.x1 * kx - cx0, y1 = s.y1 * ky - cy0, x2 = s.x2 * kx - cx0, y2 = s.y2 * ky - cy0;
    const vertical = x1 === x2;
    if (vertical) { if (x1 < 0 || x1 > cw) continue; y1 = clamp(y1, 0, ch); y2 = clamp(y2, 0, ch); if (y2 - y1 <= 0) continue; }
    else { if (y1 < 0 || y1 > ch) continue; x1 = clamp(x1, 0, cw); x2 = clamp(x2, 0, cw); if (x2 - x1 <= 0) continue; }
    // Its width across the line: a vertical line is as wide as the panel is scaled horizontally.
    const width = ptPx / Math.max(1e-9, vertical ? docScale[0] : docScale[1]);
    out.push({ x1: x1 - cw / 2, y1: y1 - ch / 2, x2: x2 - cw / 2, y2: y2 - ch / 2, width, axis: s.axis });
  }
  return out.length ? { color: info.settings.crosshair.color, segments: out } : null;
}

/** The crosshair as SVG <line> elements in the panel's coordinates (from panelCrosshair). */
export function crosshairSVG(drawn) {
  if (!drawn) return '';
  const n = v => String(Math.round(v * 10000) / 10000);
  return drawn.segments.map(s => `<line x1="${n(s.x1)}" y1="${n(s.y1)}" x2="${n(s.x2)}" y2="${n(s.y2)}" stroke="${drawn.color}" stroke-width="${n(s.width)}" stroke-linecap="butt" fill="none" />\n`).join('');
}
