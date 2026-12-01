// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* PI-T15: the 3D view camera and CPU renderer (js/image/volume-model.js), in Node:
   - the front view (no rotation, fitted zoom 1, no pan) is the maximum intensity projection, value for value (8-bit,
     16-bit, float); turned 180° it is mirrored; rolled 90° it is the projection turned a quarter;
   - zoom and pan: a pan of whole pixels shifts the projection exactly; zoom 2 samples between pixels, bilinearly;
   - depth to scale: a bright voxel seen from the side lands where its slice is, spacing px per slice; seen from the
     top too; the fitted zoom shows the whole turned volume;
   - blending: front-to-back alpha compositing checked against values worked out by hand; what is below min is
     transparent, the front hides the back, and the same depth lets the same light through face-on and from the side;
   - reproducible: the same input gives the same bytes; bands of rows rendered apart and put together give the whole;
   - rotations: turn, tilt and roll to a quaternion and back; the presets are exact; settings normalised (and the
     first PI-T15 build's axis and angle read as the same rotation); slice spacing from the Z step and pixel size.
   Run alone: node tests/volume-render-regression.mjs */
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export async function runVolumeRenderRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const V = await import(pathToFileURL(join(ROOT, 'js/image/volume-model.js')).href);
  const C = await import(pathToFileURL(join(ROOT, 'js/image/composite-core.js')).href);
  const same = (a, b) => a.length === b.length && Array.prototype.every.call(a, (v, i) => Object.is(v, b[i]));
  let seed = 4242;
  const random = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
  const stack = (Type, W, H, n, top) => Array.from({ length: n }, () => Type.from({ length: W * H }, () => (top ? Math.floor(random() * top) : (random() - 0.5) * 1000)));
  const q = e => V.quatFromEuler(e);
  const render = (planes, W, H, o) => {
    const rotation = o.rotation || q(o), spacing = o.spacing ?? 1, frame = o.frame || [W, H];
    const zoom = o.zoom ?? V.fitZoom({ width: W, height: H, sizeZ: planes.length, spacing }, rotation, frame);
    return V.renderView(planes, W, H, { ...o, rotation, spacing, frame, zoom }, o.rows || null);
  };

  // ---- the front view is the maximum intensity projection; turned and rolled ----
  for (const [Type, top] of [[Uint8Array, 256], [Uint16Array, 65536], [Float32Array, 0]]) {
    const W = 17, H = 11, planes = stack(Type, W, H, 6, top), mip = C.projectPlanes(planes, 'max');
    const front = render(planes, W, H, { spacing: 3.7 });
    if (!(same(front, mip) && front.constructor === Type)) throw new Error(`${Type.name}: the front view differs from the maximum projection`);
    const at = (x, y) => mip[y * W + x];
    const turned = render(planes, W, H, { turn: 180, spacing: 3.7 }), tilted = render(planes, W, H, { tilt: 180, spacing: 3.7 });
    if (!same(turned, Type.from({ length: W * H }, (_, i) => at(W - 1 - (i % W), Math.floor(i / W))))) throw new Error(`${Type.name}: turned 180° is not mirrored left-right`);
    if (!same(tilted, Type.from({ length: W * H }, (_, i) => at(i % W, H - 1 - Math.floor(i / W))))) throw new Error(`${Type.name}: tilted 180° is not mirrored top-bottom`);
    const rolled = render(planes, W, H, { roll: 90, spacing: 3.7, frame: [H, W] });
    if (!same(rolled, Type.from({ length: W * H }, (_, i) => { const u = i % H, v = Math.floor(i / H); return at(v, H - 1 - u); }))) throw new Error(`${Type.name}: rolled 90° is not the projection turned a quarter`);
  }
  assert('The front view (no rotation, fitted zoom 1, no pan) is the maximum intensity projection, value for value and of the same type (8-bit, 16-bit, float)', true);
  assert('Turned or tilted 180° it is mirrored (left-right, top-bottom); rolled 90° in a frame turned too, it is the projection turned a quarter', true);

  // ---- zoom and pan ----
  {
    const W = 16, H = 10, planes = stack(Uint16Array, W, H, 4, 4096), mip = C.projectPlanes(planes, 'max');
    const panned = render(planes, W, H, { pan: [3, -2], zoom: 1 });
    const expected = Uint16Array.from({ length: W * H }, (_, i) => { const x = (i % W) - 3, y = Math.floor(i / W) + 2; return x >= 0 && x < W && y < H ? mip[y * W + x] : 0; });
    assert('A pan of whole pixels moves the projection by them exactly (right and up), and what comes in from outside is black (0)', same(panned, expected));
    const plane = [Float32Array.from({ length: W * H }, () => random() * 100)];
    const zoomed = render(plane, W, H, { zoom: 2 });
    const bilinear = (x, y) => {
      const cx = Math.min(Math.max(x, 0), W - 1), cy = Math.min(Math.max(y, 0), H - 1), x0 = Math.floor(cx), y0 = Math.floor(cy), x1 = Math.min(x0 + 1, W - 1), y1 = Math.min(y0 + 1, H - 1), fx = cx - x0, fy = cy - y0;
      const p = plane[0], top = p[y0 * W + x0] + (p[y0 * W + x1] - p[y0 * W + x0]) * fx, bottom = p[y1 * W + x0] + (p[y1 * W + x1] - p[y1 * W + x0]) * fx;
      return top + (bottom - top) * fy;
    };
    let worst = 0;
    for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) worst = Math.max(worst, Math.abs(zoomed[v * W + u] - bilinear(W / 2 - 0.5 + (u + 0.5 - W / 2) / 2, H / 2 - 0.5 + (v + 0.5 - H / 2) / 2)));
    assert('Zoom 2 shows the middle of the plane twice as large, sampled bilinearly between pixels', worst < 1e-4, worst);
  }

  // ---- depth to scale, from the side and the top ----
  {
    const W = 40, H = 30, Z = 5, spacing = 4;
    const centre = (data, w, h, horizontal) => { let s = 0, sv = 0; for (let i = 0; i < w * h; i++) { const c = horizontal ? i % w : Math.floor(i / w); s += data[i]; sv += data[i] * c; } return sv / s; };
    let ok = true, detail = '';
    for (let z = 1; z < Z - 1; z++) { // inner slices (the first and last extend to the volume's faces)
      const planes = Array.from({ length: Z }, () => new Float32Array(W * H));
      planes[z][12 * W + 7] = 1000;
      // From the side (turn 90°, the right face toward the viewer): screen x runs along the depth, slice 1 on the left.
      const side = render(planes, W, H, { turn: 90, spacing, zoom: 1 });
      const at = centre(side.map(v => (v === v ? v : 0)), W, H, true), expected = W / 2 - Z * spacing / 2 + (z + 0.5) * spacing - 0.5;
      const row = centre(side.map(v => (v === v ? v : 0)), W, H, false);
      // From the top (tilt 90°): screen y runs along the depth, slice 1 at the bottom.
      const topView = render(planes, W, H, { tilt: 90, spacing, zoom: 1 });
      const atTop = centre(topView.map(v => (v === v ? v : 0)), W, H, false), expectedTop = H / 2 + Z * spacing / 2 - (z + 0.5) * spacing - 0.5;
      if (Math.abs(at - expected) > 1e-6 || Math.abs(row - 12) > 1e-6 || Math.abs(atTop - expectedTop) > 1e-6) { ok = false; detail = `slice ${z + 1}: side ${at} vs ${expected}, top ${atTop} vs ${expectedTop}`; }
    }
    assert('Depth to scale: a bright voxel of an inner slice seen from the side (turn 90°) is at its slice\'s depth, 4 px per slice (slice 1 on the left), at its own row; from the top (tilt 90°) likewise (slice 1 at the bottom)', ok, detail);
    const rotation = q({ turn: 37, tilt: -24, roll: 11 }), frame = [50, 35], zoom = V.fitZoom({ width: W, height: H, sizeZ: Z, spacing }, rotation, frame);
    const m = V.matrixOf(rotation), centreVol = [W / 2, H / 2, Z * spacing / 2];
    let fits = true, touches = false;
    for (const cx of [0, W]) for (const cy of [0, H]) for (const cz of [0, Z * spacing]) {
      const d = [cx - centreVol[0], cy - centreVol[1], cz - centreVol[2]], sx = (m[0] * d[0] + m[1] * d[1] + m[2] * d[2]) * zoom, sy = (m[3] * d[0] + m[4] * d[1] + m[5] * d[2]) * zoom;
      if (Math.abs(sx) > frame[0] / 2 + 1e-9 || Math.abs(sy) > frame[1] / 2 + 1e-9) fits = false;
      if (Math.abs(Math.abs(sx) - frame[0] / 2) < 1e-9 || Math.abs(Math.abs(sy) - frame[1] / 2) < 1e-9) touches = true;
    }
    assert('The fitted zoom shows the whole turned volume, touching the frame', fits && touches && V.fitZoom({ width: W, height: H, sizeZ: Z, spacing }, q({}), [W, H]) === 1);
  }

  // ---- blending ----
  {
    const one = vals => vals.map(v => Float32Array.of(v));
    const blend = (vals, extra = {}) => render(one(vals), 1, 1, { mode: 'blend', min: 0, max: 100, opacity: 0.5, ...extra })[0];
    const hand = vals => { let colour = 0, light = 1; for (const v of vals) { const a = 0.5 * Math.min(1, Math.max(0, v / 100)); colour += light * a * v; light *= 1 - a; } return colour; };
    const close = (a, b) => Math.abs(a - b) < 1e-3 * Math.max(1, Math.abs(b));
    assert('Blending: front-to-back alpha compositing, opacity in proportion to the display range (worked out by hand)', close(blend([80, 40, 100]), hand([80, 40, 100])) && close(blend([100, 100]), 75));
    assert('…what is below min is transparent; what is in front hides what is behind; turned 180° it looks from the other side',
      blend([0, 0, 60]) === hand([60]) && close(blend([100, 50]), 56.25) && close(blend([50, 100]), 50) &&
      close(blend([80, 40, 100], { turn: 180 }), hand([100, 40, 80])));
    // A uniform block, 8 × 8 px and 4 slices of 2 px (8 px deep): face-on 4 samples, from the side 8 samples of 1 px.
    const planes = Array.from({ length: 4 }, () => new Float32Array(64).fill(60));
    const face = render(planes, 8, 8, { mode: 'blend', min: 0, max: 100, opacity: 0.5, spacing: 2 }), side = render(planes, 8, 8, { mode: 'blend', min: 0, max: 100, opacity: 0.5, spacing: 2, turn: 90, zoom: 1 });
    const expected = 60 * (1 - Math.pow(1 - 0.3, 4));
    assert('…the opacity is per slice thickness: the same depth lets the same light through face-on and from the side (8 px deep either way)',
      close(face[27], expected) && close(side[27], expected), `${face[27]} ${side[27]} ${expected}`);
    assert('…and gives float planes; rays that miss the volume are NaN (black)', face instanceof Float32Array && Number.isNaN(render(planes, 8, 8, { mode: 'blend', min: 0, max: 100, spacing: 2, zoom: 0.5 })[0]));
  }

  // ---- reproducible; bands ----
  {
    const W = 33, H = 21, planes = stack(Uint16Array, W, H, 7, 4096);
    const o = { turn: 41, tilt: 17, roll: -8, spacing: 2.5, frame: [37, 29], mode: 'max' };
    const whole = render(planes, W, H, o), again = render(planes, W, H, o);
    const parts = V.rowBands(29, 4).map(rows => render(planes, W, H, { ...o, rows }));
    const joined = new Uint16Array(37 * 29); let at = 0; for (const p of parts) { joined.set(p, at); at += p.length; }
    const blendWhole = render(planes, W, H, { ...o, mode: 'blend', min: 100, max: 3000 }), blendParts = V.rowBands(29, 3).map(rows => render(planes, W, H, { ...o, mode: 'blend', min: 100, max: 3000, rows }));
    const blendJoined = new Float32Array(37 * 29); at = 0; for (const p of blendParts) { blendJoined.set(p, at); at += p.length; }
    assert('Reproducible: the same input gives the same values; bands of rows rendered apart and put together are exactly the whole (maximum and blending)',
      same(whole, again) && same(whole, joined) && same(blendWhole, blendJoined) && whole.some(v => v > 0) && whole.some(v => v === 0));
  }

  // ---- rotations and settings ----
  {
    let worst = 0;
    for (let i = 0; i < 200; i++) {
      const e = { turn: (random() - 0.5) * 359.8, tilt: (random() - 0.5) * 179.8, roll: (random() - 0.5) * 359.8 }, back = V.eulerOf(q(e));
      worst = Math.max(worst, Math.abs(back.turn - e.turn), Math.abs(back.tilt - e.tilt), Math.abs(back.roll - e.roll));
    }
    assert('Turn, tilt and roll to a quaternion and back give the same angles', worst < 1e-9, worst);
    const exact = (e, m) => same(V.matrixOf(q(e)), m);
    assert('The views of the toolbar are exact: front, top (tilt 90°), side (turn 90°)', exact(V.VIEW3D_PRESETS.front, [1, 0, 0, 0, 1, 0, 0, 0, 1]) &&
      exact(V.VIEW3D_PRESETS.top, [1, 0, 0, 0, 0, -1, 0, 1, 0]) && exact(V.VIEW3D_PRESETS.side, [0, 0, 1, 0, 1, 0, -1, 0, 0]) &&
      JSON.stringify(V.eulerOf(q(V.VIEW3D_PRESETS.top))) === JSON.stringify({ turn: 0, tilt: 90, roll: 0 }));
    const drag = V.quatMultiply(V.quatAxisAngle([0, 1, 0], -10), q({}));
    assert('Rotations compose (a drag turns the view about the screen\'s axes)', Math.abs(V.eulerOf(drag).turn + 10) < 1e-9);
    const n = V.normalizeView3D({ mode: 'nope', rotation: [0, 0, 0, -2], zoom: 1e9, pan: [1, 'x'], frame: [10, 20], opacity: 7, tIndex: -1 });
    const unit = V.quatFromEuler({ turn: 37.3, tilt: -12.9, roll: 4.1 });
    assert('A unit quaternion is kept bit for bit (saving and reopening a view changes nothing)', same(V.normalizeQuat(unit), unit) && same(V.normalizeView3D({ rotation: unit }).rotation, unit));
    assert('Settings are normalised: unknown mode → maximum; a quaternion made unit (w ≥ 0); zoom within 1 % to 10 000 %; bad pan, frame, opacity and frame index → defaults',
      n.mode === 'max' && same(n.rotation, [0, 0, 0, 1]) && n.zoom === 100 && same(n.pan, [0, 0]) && n.frame === null && n.opacity === 1 && n.tIndex === 0, JSON.stringify(n));
    const d = V.normalizeView3D({});
    assert('By default: maximum intensity, turned 30° and tilted 20°, zoom fitted, no pan, the stack\'s plane size, opacity 50 %',
      d.mode === 'max' && Math.abs(V.eulerOf(d.rotation).turn - 30) < 1e-9 && Math.abs(V.eulerOf(d.rotation).tilt - 20) < 1e-9 && d.zoom === null && d.frame === null && d.opacity === 0.5);
    const legacyY = V.normalizeView3D({ axis: 'y', angle: 30 }), legacyX = V.normalizeView3D({ axis: 'x', angle: 25 });
    assert('Settings of the first PI-T15 build (an axis and an angle) are read as the same rotation', same(legacyY.rotation, q({ turn: 30 })) && same(legacyX.rotation, q({ tilt: -25 })));
    const a = V.sliceSpacing(2, 0.5), b = V.sliceSpacing(null, 0.5), c = V.sliceSpacing(2, 0);
    assert('Slice spacing: Z step ÷ pixel size when both are set (to scale), else 1 px (not to scale)', a.spacing === 4 && a.toScale && b.spacing === 1 && !b.toScale && !c.toScale);
  }
  return checks;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runVolumeRenderRegressions().then(checks => { checks.forEach(c => console.log('PASS', c)); console.log(`${checks.length} checks passed`); })
    .catch(error => { console.error('FAIL', error.message); process.exit(1); });
}
