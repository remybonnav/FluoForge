// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* P6-T8: the spatial helpers of a 3D view (js/image/view3d-helpers-model.js), in Node:
   - they follow the renderer exactly: a uniform stack rendered by renderView is seen only inside the box's outline
     (the hull of its 8 projected corners), and everywhere inside it, for turns, tilts, rolls, zooms, pans, frames and
     depth spacings; a single bright voxel renders brightest where its centre projects; in the front view at zoom 1
     the box is the frame's edges;
   - the panel's coordinates: preview scale, crop and centre; lines cut to the crop; widths in points;
   - the axes: X right, Y down and Z away in the front view (Z seen end-on, so only its letter), Z up the frame in
     the top view, the farthest drawn first, their size following the panel;
   - the floor grid: the automatic spacing (1, 2 or 5 × 10ⁿ, at most 10 squares), a typed one, one too fine,
     pixels without calibration, its lines on the bottom face;
   - settings: what is missing is off, a new view shows the box and the axes, values kept in range, saved and read
     back the same.
   Run alone: node tests/view3d-helpers-model-regression.mjs */
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export async function runView3DHelpersModelRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const V = await import(pathToFileURL(join(ROOT, 'js/image/volume-model.js')).href);
  const H = await import(pathToFileURL(join(ROOT, 'js/image/view3d-helpers-model.js')).href);
  const q = e => V.quatFromEuler(e);

  // ---- settings ----
  const off = V.normalizeHelpers(undefined), fresh = V.normalizeHelpers(V.VIEW3D_HELPERS_NEW);
  assert('What is missing is off (a view saved before P6-T8 has no helpers)', !off.box.show && !off.axes.show && !off.grid.show && !V.normalizeView3D({}).helpers.box.show);
  assert('A new view: box (white, 0.5 pt) and axes (1 pt) on, floor grid off (grey, 0.25 pt, automatic)', fresh.box.show && fresh.box.color === '#ffffff' && fresh.box.width === 0.5 &&
    fresh.axes.show && fresh.axes.width === 1 && !fresh.grid.show && fresh.grid.color === '#808080' && fresh.grid.width === 0.25 && fresh.grid.spacing === null, JSON.stringify(fresh));
  const wild = V.normalizeHelpers({ box: { show: 'yes', color: 'red', width: 99 }, axes: { show: true, width: -1 }, grid: { show: true, color: '#ABCDEF', width: 'a', spacing: -3 } });
  assert('Settings are kept in range: show only for true, colours #rrggbb (lower case), widths 0.05 to 20 pt, a spacing > 0 or automatic',
    !wild.box.show && wild.box.color === '#ffffff' && wild.box.width === 20 && wild.axes.show && wild.axes.width === 0.05 && wild.grid.color === '#abcdef' && wild.grid.width === 0.25 && wild.grid.spacing === null, JSON.stringify(wild));
  const typed = V.normalizeHelpers({ ...fresh, grid: { ...fresh.grid, show: true, spacing: 2.5 } });
  assert('Saved settings come back the same', JSON.stringify(V.normalizeHelpers(JSON.parse(JSON.stringify(typed)))) === JSON.stringify(typed) && typed.grid.spacing === 2.5);
  assert('Nothing is drawn when every helper is off', H.helperDrawing({ helpers: off }, 1, [0, 0, 10, 10], [1, 1], 300) === null);

  // ---- the box follows the renderer ----
  const hull = pts => {
    const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [], upper = [];
    for (const v of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], v) <= 0) lower.pop(); lower.push(v); }
    for (const v of p.reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], v) <= 0) upper.pop(); upper.push(v); }
    return lower.slice(0, -1).concat(upper.slice(0, -1)); // counter-clockwise (y down: clockwise on screen)
  };
  // Signed distance of (x, y) inside the convex polygon (positive inside).
  const inside = (poly, x, y) => {
    let d = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length], len = Math.hypot(bx - ax, by - ay);
      d = Math.min(d, ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / len);
    }
    return d;
  };
  const W = 20, Hh = 14, Z = 6;
  const uniform = Array.from({ length: Z }, () => new Uint16Array(W * Hh).fill(1000));
  const cameras = [
    { rotation: q({ turn: 30, tilt: 20 }), zoom: 1, pan: [0, 0], frame: [40, 36], spacing: 2.5 },
    { rotation: q({ turn: -63, tilt: 41, roll: 17 }), zoom: 1.7, pan: [2.25, -1.5], frame: [48, 40], spacing: 1 },
    { rotation: q({ turn: 145, tilt: -28, roll: -95 }), zoom: 0.8, pan: [-3, 4], frame: [33, 29], spacing: 3.2 },
    { rotation: q({ turn: 90, tilt: 0 }), zoom: 1.3, pan: [0.5, 0], frame: [30, 24], spacing: 2 },
    { rotation: q({ turn: 12, tilt: 90 }), zoom: 1.1, pan: [0, 0], frame: [30, 34], spacing: 1.5 }
  ];
  let outsideSeen = 0, insideMissed = 0, tested = 0;
  for (const c of cameras) {
    const vol = { width: W, height: Hh, sizeZ: Z, spacing: c.spacing }, project = H.projector(vol, c);
    const corners = [0, W].flatMap(x => [0, Hh].flatMap(y => [0, Z * c.spacing].map(z => project(x, y, z))));
    const poly = hull(corners);
    const out = V.renderView(uniform, W, Hh, { spacing: c.spacing, rotation: c.rotation, zoom: c.zoom, pan: c.pan, frame: c.frame, mode: 'max' });
    // Rays only sample planes of voxel centres, so a shell of half a voxel along the ray may be missed inside.
    const margin = 0.5 * Math.max(1, c.spacing) * c.zoom + 0.01;
    for (let v = 0; v < c.frame[1]; v++) for (let u = 0; u < c.frame[0]; u++) {
      const d = inside(poly, u + 0.5, v + 0.5), seen = out[v * c.frame[0] + u] === 1000;
      tested++;
      if (seen && d < -1e-9) outsideSeen++;
      if (!seen && d > margin) insideMissed++;
    }
  }
  assert(`A uniform stack is seen only inside the box's outline, and everywhere inside it, for 5 cameras (turns, tilts, rolls, zooms, pans, frames, depth spacings; ${tested} pixels)`,
    outsideSeen === 0 && insideMissed === 0, `outside but seen: ${outsideSeen}, inside but missed: ${insideMissed}`);

  let worst = 0;
  for (const c of cameras) {
    const vol = { width: W, height: Hh, sizeZ: Z, spacing: c.spacing }, project = H.projector(vol, { ...c, zoom: c.zoom * 1.5, frame: c.frame.map(n => n * 2) });
    for (const [x, y, z] of [[5, 4, 2], [13, 9, 3], [9, 6, 1]]) {
      const planes = Array.from({ length: Z }, () => new Uint16Array(W * Hh));
      planes[z][y * W + x] = 60000;
      const frame = c.frame.map(n => n * 2), out = V.renderView(planes, W, Hh, { spacing: c.spacing, rotation: c.rotation, zoom: c.zoom * 1.5, pan: c.pan, frame, mode: 'max' });
      let best = -1, at = 0;
      out.forEach((v, i) => { if (v > best) { best = v; at = i; } });
      const [pu, pv] = project(x + 0.5, y + 0.5, (z + 0.5) * c.spacing);
      worst = Math.max(worst, Math.hypot((at % frame[0]) + 0.5 - pu, Math.floor(at / frame[0]) + 0.5 - pv));
    }
  }
  assert('A single bright voxel renders brightest where its centre projects (within the pixel, 15 voxels and cameras)', worst <= Math.SQRT1_2 + 1e-9, worst);

  const front = { rotation: q({}), zoom: 1, pan: [0, 0], frame: [W, Hh] }, vol = { width: W, height: Hh, sizeZ: Z, spacing: 2 };
  const pf = H.projector(vol, front);
  assert('Front view, zoom 1, the frame the plane\'s size: the box is the frame\'s edges', [[0, 0, 0], [W, Hh, 12], [W, 0, 5]].every(([x, y, z]) => { const [u, v] = pf(x, y, z); return u === x && v === y; }));
  const panned = H.projector(vol, { ...front, zoom: 2, pan: [1.5, -2], frame: [50, 30] });
  assert('…zoom and pan as the renderer: u = (x − W/2 + pan) × zoom + frame/2', panned(0, 0, 0)[0] === (-10 + 1.5) * 2 + 25 && panned(0, 0, 0)[1] === (-7 - 2) * 2 + 15);
  assert('The box has 12 edges', H.boxEdges(vol).length === 12);

  // ---- in the panel's coordinates ----
  const helpers = V.normalizeHelpers({ box: { show: true, width: 0.5 } });
  const view = { camera: { ...front, frame: [W, Hh] }, volume: vol, pixelSizeUm: null, helpers };
  const whole = H.helperDrawing(view, 1, [0, 0, W, Hh], [1, 1], 300);
  const box = whole.groups.find(g => g.kind === 'box');
  assert('Front view: the 8 edges seen side-on drawn from the panel\'s centre (the 4 seen end-on left out)', whole.groups.length === 1 && box.segments.length === 8 &&
    box.segments.every(s => [s.x1, s.x2].every(x => x === -W / 2 || x === W / 2 || Math.abs(x) <= W / 2) && [s.y1, s.y2].every(y => Math.abs(y) <= Hh / 2)), JSON.stringify(box.segments.slice(0, 2)));
  assert('A width in points on the page: 0.5 pt at 300 dpi, the panel printed at 2 document px per preview px', Math.abs(H.helperDrawing(view, 1, [0, 0, W, Hh], [2, 2], 300).groups[0].width - 0.5 / 72 * 300 / 2) < 1e-12);
  // Preview 2 px per frame px (40 × 28), cropped to [6, 4, 30, 20]: the box's left and top edges (x = 0, y = 0) are outside, the right one (x = 40) too.
  const cropped = H.helperDrawing({ ...view, camera: { ...view.camera, zoom: 0.5 } }, 2, [6, 4, 30, 20], [1, 1], 300).groups[0];
  // Zoom 0.5: the box spans frame x 5…15, y 3.5…10.5 → preview 10…30, 7…21 → in the crop 4…24, 3…17 → from its centre −11…9, −7…7 (cut at 10 down).
  const xs = cropped.segments.flatMap(s => [s.x1, s.x2]), ys = cropped.segments.flatMap(s => [s.y1, s.y2]);
  assert('Preview scale and crop: lines at preview px, from the crop\'s centre, cut to it', Math.min(...xs) === -11 && Math.max(...xs) === 9 && Math.min(...ys) === -7 && Math.max(...ys) === 7 &&
    cropped.segments.length === 8, JSON.stringify({ xs, ys }));
  const cut = H.helperDrawing({ ...view, camera: { ...view.camera, zoom: 0.5 } }, 2, [12, 0, 30, 14], [1, 1], 300).groups[0];
  assert('…a line leaving the crop stops at its edge', Math.min(...cut.segments.flatMap(s => [s.x1, s.x2])) === -15 && Math.max(...cut.segments.flatMap(s => [s.y1, s.y2])) === 7, JSON.stringify(cut.segments));
  const c1 = H.clipSegment(-5, 5, 15, 5, 10, 10), c2 = H.clipSegment(-5, -5, -1, -1, 10, 10);
  assert('Lines are cut to the panel (Liang–Barsky): partly inside → its inside part; outside → nothing', c1.join() === '0,5,10,5' && c2 === null);

  // ---- axes ----
  const axesOnly = V.normalizeHelpers({ axes: { show: true, width: 1 } });
  const ax = H.helperDrawing({ ...view, helpers: axesOnly }, 1, [0, 0, 200, 100], [1, 1], 300);
  const byKind = k => ax.groups.find(g => g.kind === k);
  const L = 0.12 * 100, xLine = byKind('axis-x').segments[0], yLine = byKind('axis-y').segments[0], zLine = byKind('axis-z').segments[0];
  assert('Front view: X points right and Y down, 12 % of the panel\'s shorter side long, from a point in the bottom-left corner',
    Math.abs(xLine.x2 - xLine.x1 - L) < 1e-9 && Math.abs(xLine.y2 - xLine.y1) < 1e-9 && Math.abs(yLine.y2 - yLine.y1 - L) < 1e-9 && Math.abs(yLine.x2 - yLine.x1) < 1e-9 &&
    xLine.x1 < -50 && xLine.y1 > 0, JSON.stringify([xLine, yLine]));
  assert('…Z goes straight away from the viewer: a point (its letter only), drawn first (the farthest)', zLine.x1 === zLine.x2 && zLine.y1 === zLine.y2 && ax.groups[0].kind === 'axis-z');
  assert('Axes are red, green and blue, X with 2 strokes for its letter, Y and Z with 3', byKind('axis-x').color === H.AXIS_COLORS.x && byKind('axis-y').color === H.AXIS_COLORS.y && byKind('axis-z').color === H.AXIS_COLORS.z &&
    byKind('axis-x').segments.length === 3 && byKind('axis-y').segments.length === 4 && byKind('axis-z').segments.length === 4);
  const top = H.helperDrawing({ ...view, camera: { ...view.camera, rotation: q(V.VIEW3D_PRESETS.top) }, helpers: axesOnly }, 1, [0, 0, 200, 100], [1, 1], 300);
  const zTop = top.groups.find(g => g.kind === 'axis-z').segments[0];
  assert('Top view: Z points up the frame (the depth up, as the Top button says)', Math.abs(zTop.y2 - zTop.y1 + L) < 1e-9 && Math.abs(zTop.x2 - zTop.x1) < 1e-9, JSON.stringify(zTop));
  const turned = H.helperDrawing({ ...view, camera: { ...view.camera, rotation: q({ turn: 30, tilt: 20 }) }, helpers: axesOnly }, 1, [0, 0, 200, 100], [1, 1], 300);
  const depthOf = k => V.matrixOf(q({ turn: 30, tilt: 20 }))[6 + 'xyz'.indexOf(k.slice(-1))];
  assert('The axes are drawn farthest first, so the nearest is on top', turned.groups.every((g, i, a) => i === 0 || depthOf(a[i - 1].kind) >= depthOf(g.kind)));
  const wide = H.helperDrawing({ ...view, helpers: axesOnly }, 1, [0, 0, 400, 200], [1, 1], 300).groups.find(g => g.kind === 'axis-x').segments[0];
  assert('…their size follows the panel, not the zoom', Math.abs(wide.x2 - wide.x1 - 2 * L) < 1e-9 &&
    Math.abs(H.helperDrawing({ ...view, camera: { ...view.camera, zoom: 3 }, helpers: axesOnly }, 1, [0, 0, 200, 100], [1, 1], 300).groups.find(g => g.kind === 'axis-x').segments[0].x2 - xLine.x2) < 1e-9);

  // ---- floor grid ----
  assert('Automatic spacing: 1, 2 or 5 × 10ⁿ, at most 10 squares', H.niceStep(32) === 5 && H.niceStep(10) === 1 && H.niceStep(0.37) === 0.05 && H.niceStep(100) === 10 && H.niceStep(19) === 2);
  const floor = { width: 64, height: 30, sizeZ: 20, spacing: 2 }; // 64 × 40 px floor
  const g1 = H.gridSpacing(floor, 0.5), g2 = H.gridSpacing(floor, 0.5, 2), g3 = H.gridSpacing(floor, 0.5, 0.01), g4 = H.gridSpacing(floor, null, 3);
  assert('Floor grid: automatic 5 µm on a 32 µm floor; typed 2 µm; 0.01 µm (3200 squares) too fine → automatic; without calibration automatic in px',
    g1.um === 5 && g1.px === 10 && g1.auto && g2.um === 2 && g2.px === 4 && !g2.auto && g3.um === 5 && g3.limited && g4.um === null && g4.px === 10 && g4.auto, JSON.stringify([g1, g2, g3, g4]));
  const lines = H.gridEdges(floor, 10);
  assert('Grid lines every step from the corner, on the bottom face (y = height): 7 along Z, 5 across X', lines.length === 12 && lines.every(([a, b]) => a[1] === 30 && b[1] === 30) &&
    lines.slice(0, 7).map(([a]) => a[0]).join() === '0,10,20,30,40,50,60' && lines.slice(7).map(([a]) => a[2]).join() === '0,10,20,30,40');
  const gridView = { camera: { rotation: q({ turn: 30, tilt: 20 }), zoom: 1, pan: [0, 0], frame: [90, 80] }, volume: floor, pixelSizeUm: 0.5, helpers: V.normalizeHelpers({ grid: { show: true } }) };
  const gd = H.helperDrawing(gridView, 1, [0, 0, 90, 80], [1, 1], 300);
  const pg = H.projector(floor, gridView.camera);
  assert('The grid is drawn where its lines project (the first line along Z)', gd.grid.um === 5 && gd.groups[0].kind === 'grid' && gd.groups[0].segments.length === 12 &&
    Math.abs(gd.groups[0].segments[0].x1 - (pg(0, 30, 0)[0] - 45)) < 1e-9 && Math.abs(gd.groups[0].segments[0].y2 - (pg(0, 30, 40)[1] - 40)) < 1e-9);

  // ---- SVG ----
  const svg = H.helpersSVG(H.helperDrawing({ ...gridView, helpers: V.normalizeHelpers(V.VIEW3D_HELPERS_NEW) }, 1, [0, 0, 90, 80], [1, 1], 300));
  assert('SVG: one <line> per segment, marked by helper, in its colour and width', (svg.match(/<line /g) || []).length === (svg.match(/data-view3d-helper="(box|axis-[xyz])"/g) || []).length &&
    /data-view3d-helper="box"[^>]*stroke="#ffffff" stroke-width="2.0833"/.test(svg) && /data-view3d-helper="axis-x"[^>]*stroke="#ff5050"/.test(svg) && !/data-view3d-helper="grid"/.test(svg));
  return checks;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const checks = await runView3DHelpersModelRegressions();
  console.log(`view3d-helpers-model-regression: ${checks.length} checks passed`);
}
