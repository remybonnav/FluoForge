// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* PI-T15: the 3D view renderer (js/image/volume-model.js), in Node:
   - at 0° the maximum view is the maximum intensity projection, value for value (8-bit, 16-bit, float, both
     axes), and at 180° its mirror image;
   - depth to scale: a bright voxel seen from the side (±90°) lands where its slice is, spacing px per slice;
     the view's size is along·|cos| + depth·|sin|; turning about the horizontal axis is the vertical case transposed;
   - blending: front-to-back alpha compositing checked against values worked out by hand; what is below min is
     transparent, the front hides the back, and turning by 180° looks from the other side;
   - reproducible: the same input gives the same bytes; bands rendered apart and put together give the whole;
   - settings and calibration: angles normalised, slice spacing from the Z step and pixel size (or 1, not to scale).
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

  // ---- 0° is the maximum intensity projection; 180° its mirror ----
  for (const [Type, top] of [[Uint8Array, 256], [Uint16Array, 65536], [Float32Array, 0]]) {
    const W = 17, H = 11, planes = stack(Type, W, H, 6, top), mip = C.projectPlanes(planes, 'max');
    for (const axis of ['y', 'x']) {
      const v0 = V.renderVolume(planes, W, H, { axis, angle: 0, spacing: 3.7 });
      const v180 = V.renderVolume(planes, W, H, { axis, angle: 180, spacing: 3.7 });
      const mirror = Type.from({ length: W * H }, (_, i) => { const x = i % W, y = (i - x) / W; return axis === 'y' ? mip[y * W + (W - 1 - x)] : mip[(H - 1 - y) * W + x]; });
      if (!(v0.width === W && v0.height === H && same(v0.data, mip) && v0.data.constructor === Type)) throw new Error(`${Type.name} ${axis}: 0° differs from the maximum projection`);
      if (!(v180.width === W && v180.height === H && same(v180.data, mirror))) throw new Error(`${Type.name} ${axis}: 180° is not the mirrored projection`);
    }
  }
  assert('At 0° the maximum view is the maximum intensity projection, value for value and of the same type (8-bit, 16-bit, float; both axes)', true);
  assert('At 180° it is the projection mirrored (left-right about the vertical axis, top-bottom about the horizontal)', true);

  // ---- depth to scale, sizes, the horizontal axis ----
  const W = 20, H = 6, n = 5, spacing = 2.5;
  const point = Array.from({ length: n }, () => new Uint16Array(W * H));
  point[3][2 * W + 4] = 1000; // a bright voxel: slice 4, x 4, y 2
  const side = V.renderVolume(point, W, H, { axis: 'y', angle: 90, spacing });
  // Where along the depth the voxel is seen: the brightness-weighted centre of the view's pixels, each at depth
  // z = depth/2 ± u (u its offset from the view's centre), as the voxel is spread over about 2 spacings by interpolation.
  const depthOf = (view, sign) => { let sum = 0, at = 0, row = -1;
    view.data.forEach((v, i) => { if (v > 0) { const x = i % view.width, u = x + 0.5 - view.width / 2; sum += v; at += v * (n * spacing / 2 + sign * u); row = (i - x) / view.width; } });
    return { z: at / sum, row }; };
  const seen = depthOf(side, 1);
  assert('Seen from the side (90°), the view is as wide as the stack is deep (slices × Z step ÷ pixel size)', side.width === Math.ceil(n * spacing) && side.height === H, `${side.width} × ${side.height}`);
  assert('…and a bright voxel of slice 4 is seen at its depth, 2.5 px per slice (its row kept)', seen.row === 2 && Math.abs(seen.z - (3 + 0.5) * spacing) < 0.01, JSON.stringify(seen));
  const back = V.renderVolume(point, W, H, { axis: 'y', angle: -90, spacing }), behind = depthOf(back, -1);
  assert('At −90° the side is seen from the other side: the same depth, mirrored on the view', Math.abs(behind.z - (3 + 0.5) * spacing) < 0.01 && behind.row === 2, JSON.stringify(behind));
  for (const angle of [0, 15, 30, 45, 60, 75, 90, 120, 180, -30]) {
    const { cos, sin } = V.trig(angle), want = Math.max(1, Math.ceil(W * Math.abs(cos) + n * spacing * Math.abs(sin) - 1e-6));
    const view = V.renderVolume(point, W, H, { axis: 'y', angle, spacing });
    if (view.width !== want || view.height !== H) throw new Error(`size at ${angle}°: ${view.width} × ${view.height}, want ${want} × ${H}`);
  }
  assert('The view\'s size is along·|cos| + depth·|sin| at every angle (0° to 180° and negative), height kept', true);
  const T = (plane, w, h) => Uint16Array.from({ length: w * h }, (_, i) => { const x = i % h, y = (i - x) / h; return plane[x * w + y]; }); // transpose w × h → h × w
  const planes = stack(Uint16Array, 13, 9, 7, 4000);
  for (const angle of [0, 25, 60, 90, 145]) {
    const vy = V.renderVolume(planes.map(p => T(p, 13, 9)), 9, 13, { axis: 'y', angle, spacing: 1.5 });
    const vx = V.renderVolume(planes, 13, 9, { axis: 'x', angle, spacing: 1.5 });
    if (!(vx.width === vy.height && vx.height === vy.width && same(vx.data, T(vy.data, vy.width, vy.height)))) throw new Error(`horizontal axis at ${angle}° is not the vertical case transposed`);
  }
  assert('Turning about the horizontal axis is turning the transposed stack about the vertical axis, transposed (0° to 145°)', true);

  // ---- blending ----
  const one = (values, opts) => V.renderVolume(values.map(v => Float32Array.of(v)), 1, 1, { axis: 'y', angle: 0, spacing: 1, mode: 'blend', min: 0, max: 100, ...opts }).data[0];
  const near = (a, b) => Math.abs(a - b) < 1e-4;
  assert('Blending, one slice: opacity × its normalised value × the value (50 % of 100 at opacity 0.5)', near(one([100], { opacity: 0.5 }), 50) && near(one([40], { opacity: 0.5 }), 0.2 * 40));
  assert('Blending, two slices front to back: C = α₁v₁ + (1 − α₁)α₂v₂ (worked out by hand)', near(one([100, 60], { opacity: 0.5 }), 50 + 0.5 * 0.3 * 60) && near(one([60, 100], { opacity: 0.5 }), 0.3 * 60 + 0.7 * 0.5 * 100));
  assert('Values at or below min are transparent: they add nothing and hide nothing', near(one([0, 100], { opacity: 1 }), 100) && near(one([-5, 0, 100], { opacity: 1, min: 0 }), 100));
  assert('An opaque front hides the back; turned by 180° the other side is in front', near(one([100, 30], { opacity: 1 }), 100) &&
    near(V.renderVolume([Float32Array.of(100), Float32Array.of(30)], 1, 1, { axis: 'y', angle: 180, spacing: 1, mode: 'blend', min: 0, max: 100, opacity: 1 }).data[0], 0.3 * 30 + 0.7 * 100));
  const blended = V.renderVolume(planes, 13, 9, { axis: 'y', angle: 30, spacing: 2, mode: 'blend', min: 500, max: 3500, opacity: 0.4 });
  const maxed = V.renderVolume(planes, 13, 9, { axis: 'y', angle: 30, spacing: 2 });
  assert('Blending gives a float plane, never brighter than the brightest value along the ray', blended.data instanceof Float32Array && [...blended.data].every((v, i) => !(v > maxed.data[i] + 1)));

  // ---- reproducible, bands ----
  const big = stack(Uint16Array, 37, 23, 9, 65536);
  for (const [axis, opts] of [['y', { angle: 33.3, spacing: 2.2 }], ['x', { angle: -71, spacing: 0.7 }], ['y', { angle: 60, spacing: 4, mode: 'blend', min: 1000, max: 50000, opacity: 0.3 }]]) {
    const whole = V.renderVolume(big, 37, 23, { axis, ...opts }), again = V.renderVolume(big, 37, 23, { axis, ...opts });
    const along = axis === 'x' ? 23 : 37, across = axis === 'x' ? 37 : 23, out = axis === 'x' ? whole.height : whole.width;
    const view = new (whole.data.constructor)(whole.data.length);
    for (const [b0, b1] of V.bands(across, along, 9, 2, 3 * along * 9 * 2)) { // bands of 3 rows (columns)
      V.placeBand(view, whole.width, V.renderBand(big.map(p => V.bandOfPlane(p, 37, 23, axis, b0, b1)), along, b1 - b0, opts), axis, b0, b1, out);
    }
    if (!same(whole.data, again.data)) throw new Error(`${axis} ${JSON.stringify(opts)}: two renders differ`);
    if (!same(whole.data, view)) throw new Error(`${axis} ${JSON.stringify(opts)}: bands put together differ from the whole`);
  }
  assert('The same stack and settings give the same bytes; bands rendered apart and put together give exactly the whole (both axes, both modes)', true);
  assert('Bands keep each worker\'s input under the limit', V.bands(2048, 2048, 100, 2).every(([b0, b1]) => (b1 - b0) * 2048 * 100 * 2 <= 64 * 1024 * 1024) && V.bands(5, 4, 3, 1, 1).length === 5);

  // ---- settings, calibration, edges ----
  const n0 = V.normalizeView3D({ mode: 'x', axis: 'z', angle: 190, opacity: 7, tIndex: -1 });
  assert('Settings are normalised: unknown mode and axis to the defaults, angle into −180…180 (190° → −170°), opacity 0.01 to 1, frame ≥ 0',
    n0.mode === 'max' && n0.axis === 'y' && n0.angle === -170 && n0.opacity === 1 && n0.tIndex === 0 && V.normalizeView3D({ angle: -180 }).angle === 180 && V.normalizeView3D({ angle: 12.345 }).angle === 12.3);
  assert('Slice spacing is the Z step over the pixel size (depth to scale), else 1 px, not to scale',
    V.sliceSpacing(2, 0.5).spacing === 4 && V.sliceSpacing(2, 0.5).toScale && V.sliceSpacing(null, 0.5).spacing === 1 && !V.sliceSpacing(null, 0.5).toScale && !V.sliceSpacing(2, 0).toScale);
  assert('cos and sin are exact at multiples of 90°', [0, 90, 180, 270, -90].every(a => { const t = V.trig(a); return Number.isInteger(t.cos) && Number.isInteger(t.sin); }));
  const corners = V.renderVolume([Uint16Array.from({ length: 16 }, () => 500)], 4, 4, { axis: 'y', angle: 45, spacing: 1 });
  const floatCorners = V.renderVolume([Float32Array.from({ length: 16 }, () => 500)], 4, 4, { axis: 'y', angle: 45, spacing: 1 });
  assert('Rays that miss a turned stack are 0 (integer data) or NaN (float data)', corners.data.includes(0) && corners.data.includes(500) && [...floatCorners.data].some(Number.isNaN));
  const withNaN = [Float32Array.of(NaN, 5), Float32Array.of(7, NaN)];
  assert('NaN values are skipped by the maximum', same(V.renderVolume(withNaN, 2, 1, { angle: 0, spacing: 1 }).data, Float32Array.of(7, 5)));
  return checks;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { const checks = await runVolumeRenderRegressions(); console.log(`PASS volume-render-regression: ${checks.length} checks`); }
  catch (error) { console.error('FAIL ' + error.message); process.exit(1); }
}
