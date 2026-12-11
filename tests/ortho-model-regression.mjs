// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* P5-T11: orthogonal views of a Z stack (js/image/ortho-model.js), in Node, on a synthetic stack whose voxel
   value encodes where it is: value = x + 32·y + 1024·z. Every pixel of the three views is checked exactly: the
   layout (XY, XZ below, YZ on the right, the gap and the corner 0), the depth to scale, a thicker side view (the
   maximum over its rows or columns), the zoom and pan windows, the edges of the stack, the crosshair's lines and
   the voxel under the pointer. Run alone: node tests/ortho-model-regression.mjs */
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export async function runOrthoModelRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const M = await import(pathToFileURL(join(ROOT, 'js/image/ortho-model.js')).href);
  const W = 24, H = 20, Z = 12;
  const code = (x, y, z) => x + 32 * y + 1024 * z;
  const decode = v => ({ x: v % 32, y: Math.floor(v / 32) % 32, z: Math.floor(v / 1024) });
  const planes = Array.from({ length: Z }, (_, z) => { const p = new Uint16Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) p[y * W + x] = code(x, y, z); return p; });
  const dims = { width: W, height: H, sizeZ: Z, sizeT: 3 };
  const at = (out, layout, px, py) => out[py * layout.width + px];

  // ---- settings ----
  const d = M.normalizeOrtho({}, dims);
  assert('Defaults: the middle of the stack, one plane, crosshair on (yellow, 0.5 pt), gap 10 px, zoom 1', d.x === 12 && d.y === 10 && d.z === 6 && d.tIndex === 0 && d.thickness === 1 &&
    d.crosshair.show && d.crosshair.color === '#ffff00' && d.crosshair.width === 0.5 && d.gap === 10 && d.zoom === 1 && d.center.join() === '12,10,6', JSON.stringify(d));
  const wild = M.normalizeOrtho({ x: 99, y: -4, z: 40.6, tIndex: 9, thickness: 0, gap: -3, zoom: 900, crosshair: { color: 'red', width: 'a' }, center: [0, 1e9, 'x'] }, dims);
  assert('Out-of-range settings are kept inside the stack', wild.x === W - 1 && wild.y === 0 && wild.z === Z - 1 && wild.tIndex === 2 && wild.thickness === 1 && wild.gap === 0 &&
    wild.zoom === M.ORTHO_ZOOM_MAX && wild.crosshair.color === '#ffff00' && wild.crosshair.width === 0.5, JSON.stringify(wild));
  assert('…and the window inside the stack at any zoom', wild.center[0] === W / (2 * wild.zoom) && wild.center[1] === H - H / (2 * wild.zoom) && wild.center[2] === Z / 2);
  assert('At zoom 1 the centre is the stack\'s middle, whatever was saved', M.normalizeOrtho({ center: [3, 3, 3] }, dims).center.join() === '12,10,6');
  assert('Saved settings come back the same', JSON.stringify(M.normalizeOrtho(M.orthoToJSON(wild), dims)) === JSON.stringify(wild));

  // ---- layout, depth to scale ----
  const L = M.orthoLayout({ width: W, height: H, sizeZ: Z, spacing: 2.5 }, 3);
  assert('Layout: W + gap + D by H + gap + D, D = slices × spacing (12 × 2.5 = 30)', L.D === 30 && L.width === W + 3 + 30 && L.height === H + 3 + 30 && L.toScale);
  assert('…XY top left, XZ below it, YZ on its right', L.xy.x === 0 && L.xy.y === 0 && L.xz.x === 0 && L.xz.y === H + 3 && L.xz.height === 30 && L.yz.x === W + 3 && L.yz.y === 0 && L.yz.width === 30);
  assert('Not to scale (spacing 1) gives one row per slice', M.orthoLayout({ width: W, height: H, sizeZ: Z, spacing: 1, toScale: false }, 0).D === Z);
  const liver = M.orthoLayout({ width: 900, height: 900, sizeZ: 316, spacing: 0.3 / 0.295 }, 10);
  assert('The liver stack (900 × 900, 316 slices, 0.3 µm ÷ 0.295 µm): a panel of 1231 × 1231, 321 px deep', liver.D === 321 && liver.width === 1231 && liver.height === 1231);

  // ---- every pixel at zoom 1 ----
  const check = (o, layout, label) => {
    const out = M.renderOrtho(planes, layout, o), bad = [];
    const n = o.thickness, half = Math.floor((n - 1) / 2);
    const sliceOfRow = r => Math.min(Z - 1, Math.floor((r + 0.5) * Z / layout.D)); // zoom 1: the slice whose depth holds the row
    for (let py = 0; py < layout.height; py++) for (let px = 0; px < layout.width; px++) {
      const v = at(out, layout, px, py), view = M.viewAt(layout, px, py);
      let want = 0;
      if (view === 'xy') want = code(px, py, o.z);
      else if (view === 'xz') { const z = sliceOfRow(py - layout.xz.y); want = code(px, Math.min(H - 1, Math.max(0, o.y - half + n - 1)), z); if (want < code(px, Math.max(0, o.y - half), z)) want = code(px, Math.max(0, o.y - half), z); }
      else if (view === 'yz') { const z = sliceOfRow(px - layout.yz.x); want = code(Math.min(W - 1, Math.max(0, o.x - half + n - 1)), py, z); }
      if (v !== want && bad.length < 3) bad.push(`(${px},${py}) ${view}: ${v} ≠ ${want}`);
    }
    assert(label, !bad.length, bad.join('; '));
    return out;
  };
  const o1 = M.normalizeOrtho({ x: 5, y: 13, z: 7, gap: 3 }, dims);
  const out1 = check(o1, L, 'Zoom 1, one plane: XY is slice Z, XZ is row Y of every slice, YZ is column X, the gap and corner 0 (every pixel)');
  assert('…XY at Z: the voxel (x, y, Z)', JSON.stringify(decode(at(out1, L, 17, 4))) === JSON.stringify({ x: 17, y: 4, z: 7 }));
  assert('…XZ at Y: the voxel (x, Y, z), depth going down', JSON.stringify(decode(at(out1, L, 9, L.xz.y + 29))) === JSON.stringify({ x: 9, y: 13, z: 11 }) && decode(at(out1, L, 9, L.xz.y)).z === 0);
  assert('…YZ at X: the voxel (X, y, z), depth going right', JSON.stringify(decode(at(out1, L, L.yz.x + 29, 2))) === JSON.stringify({ x: 5, y: 2, z: 11 }) && decode(at(out1, L, L.yz.x, 2)).z === 0);
  assert('…each slice 2 or 3 rows deep (2.5 px)', [0, 1, 2, 3, 4].map(r => decode(at(out1, L, 0, L.xz.y + r)).z).join() === '0,0,1,1,1');
  check(M.normalizeOrtho({ x: 0, y: H - 1, z: 0, gap: 3 }, dims), L, 'At the edges of the stack (X 0, Y last, Z 0): every pixel');
  check(M.normalizeOrtho({ x: 5, y: 13, z: 7, gap: 0 }, dims), M.orthoLayout({ width: W, height: H, sizeZ: Z, spacing: 1 }, 0), 'Gap 0 and one row per slice: every pixel');

  // ---- thickness: the maximum over N rows / columns ----
  // The value grows with x and y, so the maximum over a band is its last row or column (inside the stack).
  check(M.normalizeOrtho({ x: 5, y: 13, z: 7, gap: 3, thickness: 5 }, dims), L, 'Thickness 5: the side views are the maximum over 5 rows (XZ) and 5 columns (YZ) centred on Y and X');
  const t5 = M.renderOrtho(planes, L, M.normalizeOrtho({ x: 5, y: 13, z: 7, thickness: 5, gap: 3 }, dims));
  assert('…XZ at Y 13 over rows 11–15 shows row 15, YZ at X 5 over columns 3–7 shows column 7', decode(at(t5, L, 4, L.xz.y + 10)).y === 15 && decode(at(t5, L, L.yz.x + 10, 4)).x === 7);
  assert('…XY stays the one plane Z', JSON.stringify(decode(at(t5, L, 3, 3))) === JSON.stringify({ x: 3, y: 3, z: 7 }));
  const edge = M.renderOrtho(planes, L, M.normalizeOrtho({ x: W - 1, y: H - 2, z: 0, thickness: 6, gap: 3 }, dims));
  assert('…cut at the stack\'s edge (no row past the last)', decode(at(edge, L, 0, L.xz.y)).y === H - 1 && decode(at(edge, L, L.yz.x, 0)).x === W - 1);
  // A minimum-valued stack: the maximum must not just take the last row.
  const flipped = planes.map(p => p.map(v => 65535 - v));
  const tf = M.renderOrtho(flipped, L, M.normalizeOrtho({ x: 5, y: 13, z: 7, thickness: 5, gap: 3 }, dims));
  assert('…the maximum, whichever row holds it (values falling with y: row 11)', 65535 - at(tf, L, 4, L.xz.y + 10) === code(4, 11, 4));

  // ---- zoom and pan ----
  const oz = M.normalizeOrtho({ x: 9, y: 6, z: 3, zoom: 4, center: [8, 5, 3], gap: 3 }, dims);
  const outz = M.renderOrtho(planes, L, oz);
  const win = M.orthoWindow(L, oz);
  assert('Zoom 4 about (8, 5, slice 3): XY shows x 5…11, y 2.5…7.5', win.x0 === 5 && win.y0 === 2.5 && win.d0 === 1.5);
  let zoomOk = true;
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const v = decode(at(outz, L, px, py));
    if (v.x !== Math.floor(5 + (px + 0.5) / 4) || v.y !== Math.floor(2.5 + (py + 0.5) / 4) || v.z !== 3) zoomOk = false;
  }
  assert('…each source pixel covers 4 × 4 pixels of XY, nearest, never interpolated (every pixel)', zoomOk);
  let sideOk = true;
  for (let r = 0; r < L.D; r++) for (let c = 0; c < W; c++) {
    const v = decode(at(outz, L, c, L.xz.y + r));
    if (v.x !== Math.floor(5 + (c + 0.5) / 4) || v.y !== 6 || v.z !== Math.floor(1.5 + (r + 0.5) / (4 * 2.5))) sideOk = false;
  }
  assert('…XZ magnified the same way in X and in depth (slices 1.5…4.5)', sideOk);
  const panned = M.normalizeOrtho({ ...oz, center: M.panBy(L, oz, 'xy', 8, -4) }, dims);
  assert('Dragging the picture 8 px right and 4 up at zoom 4 moves the centre 2 px left and 1 down', panned.center[0] === 6 && panned.center[1] === 6 && panned.center[2] === 3);
  const pz = M.panBy(L, oz, 'xz', 0, 10);
  assert('…in XZ, dragging down moves the depth (10 px ÷ (4 × 2.5) = 1 slice)', pz[2] === 2 && pz[0] === 8);
  const before = M.voxelAt(L, oz, 'xy', 13, 9), z2 = M.zoomAbout(L, oz, 8, 13, 9), after = M.voxelAt(L, M.normalizeOrtho({ ...oz, ...z2 }, dims), 'xy', 13, 9);
  assert('Zooming about the pointer keeps the voxel under it', before.x === after.x && before.y === after.y, `${JSON.stringify(before)} → ${JSON.stringify(after)}`);

  // ---- the crosshair ----
  const seg = M.crosshairSegments(L, o1);
  const byAxis = a => seg.filter(s => s.axis === a);
  assert('Crosshair: X through XY and XZ, Y through XY and YZ, Z across XZ and YZ (6 lines)', seg.length === 6 && byAxis('x').length === 2 && byAxis('y').length === 2 && byAxis('z').length === 2);
  assert('…through the middle of their voxels (X 5 → 5.5, Y 13 → 13.5, Z 7 → depth 18.75)', byAxis('x').every(s => s.x1 === 5.5 && s.x2 === 5.5) &&
    byAxis('y').every(s => s.y1 === 13.5) && byAxis('z')[0].y1 === L.xz.y + 18.75 && byAxis('z')[1].x1 === L.yz.x + 18.75);
  assert('…from edge to edge of their views', byAxis('x')[0].y2 === H && byAxis('x')[1].y1 === L.xz.y && byAxis('x')[1].y2 === L.xz.y + L.D && byAxis('y')[1].x1 === L.yz.x && byAxis('y')[1].x2 === L.yz.x + L.D);
  assert('…none when it is off', !M.crosshairSegments(L, { ...o1, crosshair: { ...o1.crosshair, show: false } }).length);
  const far = M.normalizeOrtho({ x: 20, y: 6, z: 3, zoom: 4, center: [8, 5, 3] }, dims);
  assert('…zoomed in, a line whose voxel is outside the window is left out (X 20 not in x 5…11)', !M.crosshairSegments(L, far).some(s => s.axis === 'x') && M.crosshairSegments(L, far).some(s => s.axis === 'y'));
  const lines = M.panelCrosshair({ layout: L, settings: o1 }, 0.5, [0, 0, L.width * 0.5, L.height * 0.5], [2, 4], 144);
  assert('In the panel: at its preview scale, from its centre, its width 0.5 pt at 144 dpi (1 doc px) ÷ the panel\'s scale', lines.segments.length === 6 &&
    lines.segments[0].x1 === 5.5 * 0.5 - L.width * 0.25 && lines.segments[0].width === 0.5 && lines.segments.find(s => s.axis === 'y').width === 0.25);
  const cropped = M.panelCrosshair({ layout: L, settings: o1 }, 1, [0, 0, W, H], [1, 1], 72);
  assert('…cut to the panel\'s crop (XY alone: the X and Y lines only, inside it)', cropped.segments.length === 2 &&
    cropped.segments.every(s => s.x1 >= -W / 2 && s.x2 <= W / 2 && s.y1 >= -H / 2 && s.y2 <= H / 2), JSON.stringify(cropped.segments));
  assert('…as SVG lines', /^<line x1="[-\d.]+" y1="[-\d.]+" x2="[-\d.]+" y2="[-\d.]+" stroke="#ffff00" stroke-width="0\.5"/.test(M.crosshairSVG(lines)) && M.crosshairSVG(lines).split('<line').length === 7);

  // ---- the gap and corner colour (P6-T7) ----
  assert('Gap and corner colour: black by default; a colour is kept (lower case), anything else is black, and it is saved',
    d.gapColor === '#000000' && M.normalizeOrtho({ gapColor: '#FF00FF' }, dims).gapColor === '#ff00ff' && ['red', 12, null, '#12345'].every(c => M.normalizeOrtho({ gapColor: c }, dims).gapColor === '#000000') &&
    M.orthoToJSON(M.normalizeOrtho({ gapColor: '#ff00ff' }, dims)).gapColor === '#ff00ff' && wild.gapColor === '#000000');
  const gaps = M.gapRects(L), key = r => [r.x, r.y, r.width, r.height].join();
  assert('Gap rectangles: between XY and YZ, between XY and XZ, and the corner with the gap where they cross: all of the panel but its views, nothing over a view',
    gaps.map(key).join(' | ') === [[W, 0, L.gap, H], [0, H, W, L.gap], [W, H, L.gap + L.D, L.gap + L.D]].map(r => r.join()).join(' | ') &&
    gaps.reduce((a, r) => a + r.width * r.height, 0) === L.width * L.height - (W * H + W * L.D + L.D * H) &&
    gaps.every(r => [[r.x, r.y], [r.x + r.width - 1, r.y + r.height - 1]].every(([x, y]) => M.viewAt(L, x + 0.5, y + 0.5) === null)), gaps.map(key).join(' | '));
  const L0 = M.orthoLayout({ width: W, height: H, sizeZ: Z, spacing: 2.5 }, 0);
  assert('…with no gap, the corner only', M.gapRects(L0).map(key).join(' | ') === [W, H, L0.D, L0.D].join());
  const fill = M.panelGapFill({ layout: L, settings: M.normalizeOrtho({ gapColor: '#ff00ff' }, dims) }, 0.5, [0, 0, L.width * 0.5, L.height * 0.5]);
  assert('In the panel: at its preview scale, from its centre, in its colour', fill.color === '#ff00ff' && fill.rects.length === 3 && fill.rects[0].x === W * 0.5 - L.width * 0.25 && fill.rects[0].y === -L.height * 0.25 &&
    fill.rects[2].width === (L.gap + L.D) * 0.5, JSON.stringify(fill));
  assert('…cut to the crop: none when the panel shows XY alone', M.panelGapFill({ layout: L, settings: o1 }, 1, [0, 0, W, H]) === null &&
    M.panelGapFill({ layout: L, settings: o1 }, 1, [W - 2, H - 2, 6, 6]).rects.every(r => r.x >= -3 && r.y >= -3 && r.x + r.width <= 3 && r.y + r.height <= 3));
  assert('…as SVG rectangles marked data-ortho-gap, filled, no stroke', M.gapSVG(fill).split('<rect').length === 4 && /^<rect data-ortho-gap="1" x="[-\d.]+" y="[-\d.]+" width="[\d.]+" height="[\d.]+" fill="#ff00ff" stroke="none" \/>/.test(M.gapSVG(fill)) && M.gapSVG(null) === '');

  // ---- a transparent gap and corner (P6-T7b) ----
  assert('Transparent gap and corner: off by default; only true turns it on; saved, and the colour is kept with it',
    d.gapTransparent === false && wild.gapTransparent === false && M.normalizeOrtho({ gapTransparent: true }, dims).gapTransparent === true &&
    ['true', 1, 'yes', null].every(v => M.normalizeOrtho({ gapTransparent: v }, dims).gapTransparent === false) &&
    JSON.stringify(M.orthoToJSON(M.normalizeOrtho({ gapTransparent: true, gapColor: '#ff00ff' }, dims))).includes('"gapColor":"#ff00ff","gapTransparent":true'));
  assert('…nothing is drawn over them (no rectangles, no SVG)', M.panelGapFill({ layout: L, settings: M.normalizeOrtho({ gapTransparent: true, gapColor: '#ff00ff' }, dims) }, 0.5, [0, 0, L.width * 0.5, L.height * 0.5]) === null);
  const maskOk = layout => {
    const mask = M.gapMask(layout), inGap = (x, y) => M.gapRects(layout).some(r => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height);
    if (mask.length !== layout.width * layout.height) return 'size ' + mask.length;
    for (let y = 0; y < layout.height; y++) for (let x = 0; x < layout.width; x++) {
      const want = inGap(x, y) ? 0 : 255;
      if (mask[y * layout.width + x] !== want || (want === 255) !== (M.viewAt(layout, x + 0.5, y + 0.5) !== null)) return `(${x}, ${y}) ${mask[y * layout.width + x]}`;
    }
    return '';
  };
  assert('The panel\'s alpha plane: 0 exactly over the gaps and the corner, 255 exactly over the three views', maskOk(L) === '', maskOk(L));
  assert('…with no gap, 0 over the corner only', maskOk(L0) === '' && M.gapMask(L0).filter(v => v === 0).length === L0.D * L0.D, maskOk(L0));

  // ---- the voxel under the pointer ----
  assert('Pointer in XY sets X and Y', JSON.stringify(M.voxelAt(L, o1, 'xy', 17.2, 4.9)) === JSON.stringify({ x: 17, y: 4, z: null }) && M.viewAt(L, 17, 4) === 'xy');
  assert('…in XZ, X and Z', JSON.stringify(M.voxelAt(L, o1, 'xz', 3, L.xz.y + 26)) === JSON.stringify({ x: 3, y: null, z: 10 }) && M.viewAt(L, 3, L.xz.y + 26) === 'xz');
  assert('…in YZ, Y and Z', JSON.stringify(M.voxelAt(L, o1, 'yz', L.yz.x + 5, 8)) === JSON.stringify({ x: null, y: 8, z: 2 }) && M.viewAt(L, L.yz.x + 5, 8) === 'yz');
  assert('…the gap and the corner are no view', M.viewAt(L, W + 1, 5) === null && M.viewAt(L, W + 5, H + 5) === null);
  assert('…a drag past the view\'s edge stays at its last voxel', JSON.stringify(M.voxelAt(L, o1, 'xy', 500, -20)) === JSON.stringify({ x: W - 1, y: 0, z: null }));

  // ---- moving one plane cuts only the views it changes ----
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  let prev = { planes, layout: L, o: o1, out: out1 };
  for (const change of [{ x: 20 }, { x: 21 }, { y: 2 }, { z: 0 }, { x: 1, y: 19, z: 11 }, { thickness: 3 }, { x: 15 }, { thickness: 30 }, { zoom: 2, center: [10, 9, 5] }]) {
    const o = M.normalizeOrtho({ ...prev.o, ...change }, dims), part = M.renderOrtho(planes, L, o, prev);
    assert(`Changing ${JSON.stringify(change)} from the last render gives exactly the full render`, same(part, M.renderOrtho(planes, L, o)) && part !== prev.out);
    prev = { planes, layout: L, o, out: part };
  }
  assert('…the last render is left as it was', same(out1, M.renderOrtho(planes, L, o1)));

  // ---- fast enough on the liver stack's size (warmed up first) ----
  const big = Array.from({ length: 316 }, (_, z) => new Uint16Array(900 * 900).fill(z));
  const ob = M.normalizeOrtho({ thickness: 1 }, { width: 900, height: 900, sizeZ: 316, sizeT: 1 });
  const time = (fn, n = 3) => { fn(); let best = Infinity; for (let i = 0; i < n; i++) { const s = performance.now(); fn(); best = Math.min(best, performance.now() - s); } return best; };
  const base = { planes: big, layout: liver, o: ob, out: M.renderOrtho(big, liver, ob) };
  const one = time(() => M.renderOrtho(big, liver, ob)), nine = time(() => M.renderOrtho(big, liver, { ...ob, thickness: 9 }));
  const moveZ = time(() => M.renderOrtho(big, liver, { ...ob, z: 10 }, base)), moveY = time(() => M.renderOrtho(big, liver, { ...ob, y: 10 }, base));
  assert('One channel of the liver stack (1231 × 1231): all three views in under 150 ms, thickness 9 under 400 ms', one < 150 && nine < 400, `${one.toFixed(1)} ms, ${nine.toFixed(1)} ms`);
  const moveX = time(() => M.renderOrtho(big, liver, { ...ob, x: ob.x + 3 }, base));
  assert('…moving Z or Y alone (one view cut again) in under 40 ms; X (YZ reads one voxel of every row of every plane) under 150 ms', moveZ < 40 && moveY < 40 && moveX < 150,
    `Z ${moveZ.toFixed(1)} ms, Y ${moveY.toFixed(1)} ms, X ${moveX.toFixed(1)} ms`);
  checks.timings = { all: one, thickness9: nine, moveZ, moveY, moveX };
  return checks;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const checks = await runOrthoModelRegressions();
  console.log(`ortho-model-regression: ${checks.length} checks passed`, Object.fromEntries(Object.entries(checks.timings).map(([k, v]) => [k, v.toFixed(1) + ' ms'])));
}
