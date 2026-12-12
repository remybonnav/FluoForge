/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* 3D views of a Z stack (PI-T15), the pure part: the camera and the CPU renderer. No DOM, so the same code runs
   in Node (tests/volume-render-regression.mjs), in the compositing workers and on the main thread; the WebGL
   viewer (js/image/volume-gl.js) takes its geometry from viewGeometry() here, so both follow one rule, and the
   viewer of browsers without WebGL2 (js/image/volume-cpu.js) draws with renderView() itself (viewerRows()).

   The volume is in source pixels: a plane is `width` × `height`, and slice k sits at depth (k + 0.5) × spacing,
   spacing being the Z step divided by the pixel size, so the depth is to scale. The camera is orthographic:
     - `rotation`, a unit quaternion [x, y, z, w], turns the volume (about its centre) into view space: x to the
       right, y down, t away from the viewer. At the identity the view is the plane as usual, slice 1 in front;
     - the view is a `frame` of W × H pixels, black where no ray meets the volume; `zoom` frame pixels per source
       pixel, `pan` (source pixels) moves the content: frame pixel (u, v) looks along the ray through
       sx = (u + 0.5 − W/2) / zoom − pan[0], sy = (v + 0.5 − H/2) / zoom − pan[1].
   In the user's words the rotation is turn (about the vertical axis), tilt (about the horizontal axis) and roll
   (in the screen): R = Rz(roll) · Rx(tilt) · Ry(turn). A positive turn brings the right side toward the viewer,
   a positive tilt the top.

   Sampling (the same on the CPU and in WebGL): every ray goes along the view direction; of the volume's three
   axes the one the ray runs along most (in voxels) is the "march" axis, and the ray is sampled where it crosses
   each plane of voxel centres across it, by bilinear interpolation in that plane (edge pixels repeat to the
   volume's faces). So at the identity, zoom 1 and no pan, every ray meets each slice exactly on a pixel, and the
   maximum view is the maximum intensity projection itself, value for value.
   Rendering:
     - 'max': the largest sample (maximum intensity). Integer data keeps its type (rounded); NaN is skipped.
     - 'blend': alpha compositing, front to back, over black: a sample v has opacity
       a = opacity × clamp((v − min) / (max − min)) per slice thickness (corrected for the distance between
       samples: 1 − (1 − a)^(step / spacing)), min and max being the channel's display range, so what is below
       min is transparent. The result, Σ T·a·v (T the light still passing), is a float plane.
   Rays that miss the volume are 0 for integer data and NaN (black) for float data. */

export const VIEW3D_MODES = { max: 'Maximum intensity', blend: 'Blending' };
export const ZOOM_MIN = 0.01, ZOOM_MAX = 100, FRAME_MIN = 16, FRAME_MAX = 8192;
/** The views of the toolbar: turn, tilt and roll in degrees. */
export const VIEW3D_PRESETS = {
  reset: { turn: 30, tilt: 20, roll: 0 },
  front: { turn: 0, tilt: 0, roll: 0 },
  top: { turn: 0, tilt: 90, roll: 0 },
  side: { turn: 90, tilt: 0, roll: 0 }
};

const isFloatArray = a => a instanceof Float32Array || a instanceof Float64Array;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const RAD = Math.PI / 180;

// ---- rotations ----
/** A unit quaternion [x, y, z, w] with w ≥ 0 (q and −q are the same rotation), or null. */
export function normalizeQuat(q) {
  if (!Array.isArray(q) || q.length !== 4 || !q.every(Number.isFinite)) return null;
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!(n > 1e-12)) return null;
  const s = (q[3] < 0 ? -1 : 1) / (Math.abs(n - 1) < 1e-12 ? 1 : n); // a unit quaternion is kept as it is (saving and reopening change no bit)
  return q.map(v => (v * s === 0 ? 0 : v * s)); // no −0
}
/** cos and sin of half an angle in degrees, exact at multiples of 90° (so the axis views are exact). */
function half(deg) {
  const a = (((deg % 360) + 360) % 360) / 2;
  if (a === 0) return [1, 0];
  if (a === 45) return [Math.SQRT1_2, Math.SQRT1_2];
  if (a === 90) return [0, 1];
  if (a === 135) return [-Math.SQRT1_2, Math.SQRT1_2];
  return [Math.cos(a * RAD), Math.sin(a * RAD)];
}
/** The rotation of `deg` degrees about a unit axis [x, y, z]. */
export function quatAxisAngle(axis, deg) { const [c, s] = half(deg); return normalizeQuat([axis[0] * s, axis[1] * s, axis[2] * s, c]); }
/** a ⊗ b: the rotation b, then a. */
export function quatMultiply(a, b) {
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  return normalizeQuat([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]);
}
/** The rotation R = Rz(roll) · Rx(tilt) · Ry(turn) (degrees) as a quaternion. */
export function quatFromEuler({ turn = 0, tilt = 0, roll = 0 } = {}) {
  return quatMultiply(quatAxisAngle([0, 0, 1], roll), quatMultiply(quatAxisAngle([1, 0, 0], tilt), quatAxisAngle([0, 1, 0], turn)));
}
/** The 3 × 3 matrix of a rotation, row-major, entries within 1e-12 of 0 or ±1 made exact (so the axis views are). */
export function matrixOf(q) {
  const [x, y, z, w] = normalizeQuat(q) || [0, 0, 0, 1];
  const m = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
  return m.map(v => (Math.abs(v) < 1e-12 ? 0 : Math.abs(v - 1) < 1e-12 ? 1 : Math.abs(v + 1) < 1e-12 ? -1 : v));
}
/** Turn, tilt and roll (degrees) of a rotation, as quatFromEuler takes them (tilt in −90…90). */
export function eulerOf(q) {
  const m = matrixOf(q), deg = v => { const d = v / RAD; return Math.abs(d) < 1e-9 ? 0 : d; };
  const tilt = Math.asin(clamp(m[7], -1, 1));
  if (Math.abs(Math.cos(tilt)) < 1e-9) return { turn: 0, tilt: deg(tilt), roll: deg(Math.atan2(m[3], m[0])) };
  return { turn: deg(Math.atan2(-m[6], m[8])), tilt: deg(tilt), roll: deg(Math.atan2(-m[1], m[4])) };
}

// ---- settings ----
/* The spatial helpers drawn over a view (P6-T8; js/image/view3d-helpers-model.js draws them): a wireframe box around
   the stack, an X/Y/Z axes symbol in the bottom-left corner and a grid on the stack's floor (its bottom face, X by Z).
   Widths are in points on the page; the grid's spacing is in µm (null: automatic). A view saved before P6-T8 has
   none of them; a new view shows the box and the axes. */
export const HELPER_WIDTH_MIN = 0.05, HELPER_WIDTH_MAX = 20, GRID_SPACING_MAX = 1e6;
export const VIEW3D_HELPERS_NEW = Object.freeze({
  box: Object.freeze({ show: true, color: '#ffffff', width: 0.5 }),
  axes: Object.freeze({ show: true, width: 1 }),
  grid: Object.freeze({ show: false, color: '#808080', width: 0.25, spacing: null })
});
const HEX = /^#[0-9a-f]{6}$/i;
/** The helpers' settings, complete and in range: { box: { show, color, width }, axes: { show, width }, grid: { show, color, width, spacing } }. What is missing is off. */
export function normalizeHelpers(h = {}) {
  const part = key => (h && typeof h[key] === 'object' && h[key]) || {}, d = VIEW3D_HELPERS_NEW;
  const width = (v, fallback) => { const n = Number(v); return Number.isFinite(n) && v !== null && v !== '' ? Math.min(HELPER_WIDTH_MAX, Math.max(HELPER_WIDTH_MIN, n)) : fallback; };
  const color = (v, fallback) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : fallback);
  const box = part('box'), axes = part('axes'), grid = part('grid'), spacing = Number(grid.spacing);
  return {
    box: { show: box.show === true, color: color(box.color, d.box.color), width: width(box.width, d.box.width) },
    axes: { show: axes.show === true, width: width(axes.width, d.axes.width) },
    grid: { show: grid.show === true, color: color(grid.color, d.grid.color), width: width(grid.width, d.grid.width),
      spacing: grid.spacing !== null && grid.spacing !== undefined && grid.spacing !== '' && spacing > 0 && Number.isFinite(spacing) ? Math.min(GRID_SPACING_MAX, spacing) : null }
  };
}

/**
 * A view's settings, complete and in range: { mode, rotation, zoom (null: fit the frame), pan, frame (null: the
 * stack's plane size), opacity (0.01 to 1), tIndex, helpers (normalizeHelpers) }. Settings saved by the first
 * PI-T15 build ({ axis, angle }) become the same rotation.
 */
export function normalizeView3D(v = {}) {
  let rotation = normalizeQuat(v.rotation);
  if (!rotation && Number.isFinite(Number(v.angle)) && v.angle !== null) {
    const angle = Number(v.angle);
    rotation = v.axis === 'x' ? quatFromEuler({ tilt: -angle }) : quatFromEuler({ turn: angle }); // 'x': the bottom came toward the viewer
  }
  const zoom = Number(v.zoom), opacity = Number(v.opacity);
  const pan = Array.isArray(v.pan) && v.pan.length === 2 && v.pan.every(n => Number.isFinite(Number(n)) && n !== null) ? v.pan.map(n => clamp(Number(n), -1e6, 1e6) || 0) : [0, 0];
  const frame = Array.isArray(v.frame) && v.frame.length === 2 && v.frame.every(n => Number.isInteger(n) && n >= FRAME_MIN && n <= FRAME_MAX) ? [v.frame[0], v.frame[1]] : null;
  return {
    mode: VIEW3D_MODES[v.mode] ? v.mode : 'max',
    rotation: rotation || quatFromEuler(VIEW3D_PRESETS.reset),
    zoom: v.zoom !== null && v.zoom !== undefined && zoom > 0 ? clamp(zoom, ZOOM_MIN, ZOOM_MAX) : null,
    pan, frame,
    opacity: Number.isFinite(opacity) && v.opacity !== null ? Math.min(1, Math.max(0.01, Math.round(opacity * 100) / 100)) : 0.5,
    tIndex: Number.isInteger(v.tIndex) && v.tIndex >= 0 ? v.tIndex : 0,
    helpers: normalizeHelpers(v.helpers)
  };
}

/**
 * Slices apart, in pixels: Z step ÷ pixel size when both are known (depth to scale), else 1 pixel per slice.
 * Returns { spacing, toScale }.
 */
export function sliceSpacing(zStepUm, pixelSizeUm) {
  const z = Number(zStepUm), p = Number(pixelSizeUm);
  if (z > 0 && p > 0 && Number.isFinite(z) && Number.isFinite(p)) return { spacing: Math.min(1000, Math.max(0.001, z / p)), toScale: true };
  return { spacing: 1, toScale: false };
}

/** The zoom at which the whole turned volume just fits the frame (exactly 1 for the front view of a frame the plane's size). */
export function fitZoom({ width, height, sizeZ, spacing = 1 }, rotation, frame) {
  const m = matrixOf(rotation), e = [width / 2, height / 2, sizeZ * spacing / 2];
  const hx = Math.abs(m[0]) * e[0] + Math.abs(m[1]) * e[1] + Math.abs(m[2]) * e[2];
  const hy = Math.abs(m[3]) * e[0] + Math.abs(m[4]) * e[1] + Math.abs(m[5]) * e[2];
  return clamp(Math.min(frame[0] / (2 * hx), frame[1] / (2 * hy)), ZOOM_MIN, ZOOM_MAX);
}

/**
 * How rays cross the volume, for the CPU renderer and the WebGL viewer alike. `dims` [nx, ny, nz] voxels of
 * `voxel` [vx, vy, vz] source pixels each (the CPU: [width, height, sizeZ] and [1, 1, spacing]; the viewer's
 * smaller copy of a large stack has bigger voxels). Returns, in voxel index units (voxel i's centre at i):
 *   axis (0, 1, 2: the march axis x, y, z), b1 and b2 (the two others), forward (the front is plane 0),
 *   p1, p2: { g, f, fu, fv }: at frame position (uc, vc) (pixel centres at + 0.5) the ray crosses march plane k at
 *     coordinate f + uc·fu + vc·fv + k·g along b1 (p1) and b2 (p2);
 *   step: source pixels between two samples along a ray.
 */
export function viewGeometry({ dims, voxel = [1, 1, 1], rotation, zoom, pan = [0, 0], frame }) {
  const m = matrixOf(rotation);
  const r0 = [m[0], m[1], m[2]], r1 = [m[3], m[4], m[5]], r2 = [m[6], m[7], m[8]]; // view axes in volume space
  const B = dims.map(n => n / 2 - 0.5), A0 = r0.map((v, i) => v / voxel[i]), A1 = r1.map((v, i) => v / voxel[i]), D = r2.map((v, i) => v / voxel[i]);
  const ad = D.map(Math.abs);
  const axis = ad[2] >= ad[0] && ad[2] >= ad[1] ? 2 : ad[0] >= ad[1] ? 0 : 1;
  const [b1, b2] = axis === 2 ? [0, 1] : axis === 0 ? [1, 2] : [0, 2];
  const ox = -frame[0] / 2 / zoom - pan[0], oy = -frame[1] / 2 / zoom - pan[1];
  const across = b => {
    const g = D[b] / D[axis], Eu = A0[b] - A0[axis] * g, Ev = A1[b] - A1[axis] * g, E = B[b] - B[axis] * g;
    return { g, fu: Eu / zoom, fv: Ev / zoom, f: E + Eu * ox + Ev * oy };
  };
  return { dims: dims.slice(), axis, b1, b2, forward: D[axis] > 0, p1: across(b1), p2: across(b2), step: 1 / ad[axis] };
}

/** The geometry for drawing the frame pixels `region` [x, y, w, h] as `size` [W', H'] pixels: output pixel (x', y')
    looks where frame position (x + (x' + 0.5)·w / W', y + (y' + 0.5)·h / H') does (as the WebGL viewer's fragments). */
function inRegion(geo, [rx, ry, rw, rh], [w, h]) {
  const kx = rw / w, ky = rh / h, at = p => ({ g: p.g, f: p.f + rx * p.fu + ry * p.fv, fu: p.fu * kx, fv: p.fv * ky });
  return { ...geo, p1: at(geo.p1), p2: at(geo.p2) };
}

/** The pixels u in [0, out) where base + u·step stays inside [lo, hi]: [first, last] (empty when first > last). */
function span(base, step, lo, hi, out) {
  if (step === 0) return base >= lo && base <= hi ? [0, out - 1] : [1, 0];
  const a = (lo - base) / step, b = (hi - base) / step;
  return [Math.max(0, Math.ceil(Math.min(a, b) - 1e-9)), Math.min(out - 1, Math.floor(Math.max(a, b) + 1e-9))];
}

/**
 * Renders a view of one channel. `planes`: its Z planes (width × height each, one time frame). options: { spacing,
 * rotation, zoom (a number), pan, frame [W, H], mode, min, max, opacity }. `rows` [r0, r1): only those rows of the
 * frame (the workers render bands). Returns the rows' values, W per row: 'max' keeps the planes' type (integers
 * rounded), 'blend' gives a Float32Array.
 * The viewer without WebGL (js/image/volume-cpu.js) also passes: `voxel` (source pixels per voxel, its smaller copy
 * of a large stack; default [1, 1, spacing]), `region` [x, y, w, h] of the frame drawn at `size` [W', H'] (the
 * output is then W' × H', as the WebGL viewer draws a cropped panel), and `integer` (float planes holding integer
 * data: 'max' rounds and misses are 0, as for the integer planes themselves).
 * The loops run along the frame's rows: for each row, march plane by march plane in front-to-back order, over the
 * pixels whose rays cross that plane inside the volume; each pixel so sees its samples in ray order, and the
 * memory is read along rows of the planes.
 */
export function renderView(planes, width, height, options = {}, rows = null) {
  const { spacing = 1, mode = 'max', min = 0, max = 1, opacity = 0.5 } = options;
  const frame = options.frame || [width, height], [Wf, Hf] = options.size || frame;
  let geo = viewGeometry({ dims: [width, height, planes.length], voxel: options.voxel || [1, 1, spacing], rotation: options.rotation, zoom: options.zoom, pan: options.pan || [0, 0], frame });
  if (options.size) geo = inRegion(geo, options.region || [0, 0, frame[0], frame[1]], options.size);
  const r0 = rows ? rows[0] : 0, r1 = rows ? rows[1] : Hf;
  const blend = mode === 'blend', floatIn = isFloatArray(planes[0]), rounded = !blend && (options.integer ?? !floatIn);
  const out = blend ? new Float32Array(Wf * (r1 - r0)) : new (planes[0].constructor)(Wf * (r1 - r0));
  const empty = rounded ? 0 : NaN, range = max - min || 1, exponent = geo.step / spacing, stop = 1 / 4096;
  const na = geo.dims[geo.axis], n1 = geo.dims[geo.b1], n2 = geo.dims[geo.b2], last1 = n1 - 1, last2 = n2 - 1;
  const { g: g1, f: f1, fu: fu1, fv: fv1 } = geo.p1, { g: g2, f: f2, fu: fu2, fv: fv2 } = geo.p2;
  const face = geo.axis === 2, forward = geo.forward;
  // Edge-on (march along x or y): the sample's plane is a slice b2 = z; along b1 the index steps by s1, along k by sK.
  const sK = geo.axis === 0 ? 1 : width, s1 = geo.axis === 0 ? width : 1;
  const best = new Float64Array(Wf), seen = new Uint8Array(Wf), colour = new Float64Array(Wf), light = new Float64Array(Wf);
  for (let v = r0; v < r1; v++) {
    const vc = v + 0.5, c1 = f1 + vc * fv1 + 0.5 * fu1, c2 = f2 + vc * fv2 + 0.5 * fu2; // at pixel u: c + u·fu (+ k·g)
    best.fill(-Infinity); seen.fill(0); colour.fill(0); light.fill(1);
    for (let s = 0; s < na; s++) {
      const k = forward ? s : na - 1 - s, base1 = c1 + k * g1, base2 = c2 + k * g2;
      const [a1, z1] = span(base1, fu1, -0.5, n1 - 0.5, Wf);
      if (a1 > z1) continue;
      const [a2, z2] = span(base2, fu2, -0.5, n2 - 0.5, Wf);
      const first = Math.max(a1, a2), lastU = Math.min(z1, z2);
      const plane = face ? planes[k] : null, kOff = k * sK;
      for (let u = first; u <= lastU; u++) {
        if (blend && light[u] < stop) continue; // this ray is opaque
        const p = base1 + u * fu1, q = base2 + u * fu2;
        let i0 = ((p + 1) | 0) - 1, j0 = ((q + 1) | 0) - 1; // floor: p and q are at least −0.5
        const fp = p - i0, fq = q - j0;
        let i1 = i0 + 1, j1 = j0 + 1;
        if (i0 < 0) i0 = 0; else if (i0 > last1) i0 = last1;
        if (i1 > last1) i1 = last1; else if (i1 < 0) i1 = 0;
        if (j0 < 0) j0 = 0; else if (j0 > last2) j0 = last2;
        if (j1 > last2) j1 = last2; else if (j1 < 0) j1 = 0;
        let val;
        if (fp === 0 && fq === 0) val = face ? plane[j0 * width + i0] : planes[j0][kOff + i0 * s1]; // on a voxel centre
        else {
          let v00, v10, v01, v11;
          if (face) {
            const a = j0 * width, b = j1 * width;
            v00 = plane[a + i0]; v10 = plane[a + i1]; v01 = plane[b + i0]; v11 = plane[b + i1];
          } else {
            const lower = planes[j0], upper = planes[j1], x0 = kOff + i0 * s1, x1 = kOff + i1 * s1;
            v00 = lower[x0]; v10 = lower[x1]; v01 = upper[x0]; v11 = upper[x1];
          }
          if (!floatIn || (v00 === v00 && v10 === v10 && v01 === v01 && v11 === v11)) {
            const top = v00 + (v10 - v00) * fp, bottom = v01 + (v11 - v01) * fp;
            val = top + (bottom - top) * fq;
          } else val = fq < 0.5 ? (fp < 0.5 ? v00 : v10) : (fp < 0.5 ? v01 : v11); // next to NaN: the nearest value
        }
        if (val !== val) continue; // NaN: no data
        seen[u] = 1;
        if (blend) {
          let t = (val - min) / range;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          let alpha = opacity * t;
          if (alpha > 0) {
            if (exponent !== 1) alpha = 1 - Math.pow(1 - alpha, exponent);
            colour[u] += light[u] * alpha * val; light[u] *= 1 - alpha;
          }
        } else if (val > best[u]) best[u] = val;
      }
    }
    const o = (v - r0) * Wf;
    for (let u = 0; u < Wf; u++) out[o + u] = !seen[u] ? empty : blend ? colour[u] : rounded ? Math.round(best[u]) : best[u];
  }
  return out;
}

/** The camera of a view with everything resolved: { rotation, zoom, pan, frame } (zoom null fits the frame). */
export function resolveCamera(view, { width, height, sizeZ, spacing }) {
  const v = normalizeView3D(view), frame = v.frame || [width, height];
  return { rotation: v.rotation, zoom: v.zoom ?? fitZoom({ width, height, sizeZ, spacing }, v.rotation, frame), pan: v.pan, frame };
}

/** Bands of rows [[r0, r1], …] splitting `rows` into `count` near-equal parts. */
export function rowBands(rows, count) {
  const n = Math.max(1, Math.min(rows, count)), out = [];
  for (let i = 0; i < n; i++) out.push([Math.round(i * rows / n), Math.round((i + 1) * rows / n)]);
  return out;
}

// ---- the viewer without WebGL (js/image/volume-cpu.js): its smaller copy and its pictures ----
/**
 * One plane of a viewer's reduced copy (P5-T1): planes [z0, z1) of `planes` (each `width` × `height`) grouped
 * into one, then averaged over `f` × `f` pixels. `pool` 'mean' averages every value of the block; 'max' keeps each
 * pixel's brightest value over the slices first (so a maximum-intensity view keeps its brightness), then averages
 * over the pixels. NaN values are left out; a block without any value is NaN. Returns a Float32Array, row by row.
 */
export function groupPlane(planes, z0, z1, width, height, f = 1, pool = 'mean') {
  const nx = Math.ceil(width / f), ny = Math.ceil(height / f), sum = new Float64Array(nx * ny), count = new Uint32Array(nx * ny);
  if (pool === 'max') {
    const top = new Float32Array(width * height).fill(NaN);
    for (let z = z0; z < z1; z++) { const p = planes[z]; for (let i = 0; i < top.length; i++) { const v = p[i]; if (v === v && !(v <= top[i])) top[i] = v; } }
    planes = [top]; z0 = 0; z1 = 1;
  }
  for (let z = z0; z < z1; z++) {
    const p = planes[z];
    for (let y = 0; y < height; y++) {
      const row = Math.floor(y / f) * nx, src = y * width;
      for (let x = 0; x < width; x++) { const v = p[src + x]; if (v === v) { const i = row + Math.floor(x / f); sum[i] += v; count[i]++; } }
    }
  }
  return Float32Array.from(sum, (s, i) => (count[i] ? s / count[i] : NaN));
}

/**
 * The viewer's copy of a stack: spec { key, width, height, sizeZ, spacing, channels: [{ planes, integer }] }, every
 * f × f pixels of fz slices reduced into one voxel by groupPlane() (`pool` 'mean': averaged; 'max': each pixel's
 * brightest slice, then averaged over the pixels; NaN left out, NaN where all are). Returns { key, dims, voxel
 * (source pixels a voxel spans), spacing, channels (Float32Array planes per channel), integer (per channel) }.
 */
export function reduceVolume({ key, width, height, sizeZ, spacing, channels }, { f = 1, fz = 1, pool = 'mean' } = {}) {
  const nx = Math.ceil(width / f), ny = Math.ceil(height / f), nz = Math.ceil(sizeZ / fz);
  const copies = channels.map(ch => {
    if (f === 1 && fz === 1) return ch.planes.map(p => new Float32Array(p));
    return Array.from({ length: nz }, (_, z) => groupPlane(ch.planes, z * fz, Math.min(sizeZ, z * fz + fz), width, height, f, pool));
  });
  return { key, dims: [nx, ny, nz], voxel: [width / nx, height / ny, spacing * sizeZ / nz], spacing, channels: copies, integer: channels.map(ch => !!ch.integer) };
}

/**
 * Rows [r0, r1) of the viewer's picture without WebGL, from a reduceVolume() copy: RGBA, size[0] pixels a row.
 * display: the channels shown, [{ index, min, max, gamma, invert, lut (256 × 3) }]; view: { rotation, zoom, pan,
 * frame, mode, opacity }; `region` [x, y, w, h] of the frame drawn at `size` [w', h']. Each channel is rendered as
 * renderView() does and coloured as the page is (composite-core.js: (v − min) / (max − min) clamped, NaN as below
 * min, then gamma, then invert, rounded as a Uint8ClampedArray; its LUT; the channels added, clamped at 255). So
 * without averaging (f = fz = 1) the picture of the whole frame is the page's picture of the exact render.
 */
export function viewerRows(volume, display, view, region, size, rows = null) {
  const [r0, r1] = rows || [0, size[1]], n = size[0] * (r1 - r0), sum = new Uint16Array(n * 3), level = new Uint8ClampedArray(1);
  for (const ch of display) {
    const planes = volume.channels[ch.index];
    if (!planes) continue;
    const values = renderView(planes, volume.dims[0], volume.dims[1], { spacing: volume.spacing, voxel: volume.voxel, integer: volume.integer[ch.index],
      rotation: view.rotation, zoom: view.zoom, pan: view.pan, frame: view.frame, region, size, mode: view.mode, min: ch.min, max: ch.max, opacity: view.opacity }, [r0, r1]);
    const lut = ch.lut, min = ch.min, range = (ch.max - ch.min) || 1, g = ch.gamma > 0 && Number.isFinite(ch.gamma) ? ch.gamma : 1, invert = !!ch.invert;
    for (let i = 0; i < n; i++) {
      let norm = (values[i] - min) / range;
      if (!(norm > 0)) norm = 0; else if (norm > 1) norm = 1;
      if (g !== 1) norm = Math.pow(norm, g);
      if (invert) norm = 1 - norm;
      level[0] = norm * 255;
      const l = level[0] * 3, o = i * 3;
      sum[o] += lut[l]; sum[o + 1] += lut[l + 1]; sum[o + 2] += lut[l + 2];
    }
  }
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0, o = 0; i < n; i++, o += 4) { out[o] = sum[i * 3]; out[o + 1] = sum[i * 3 + 1]; out[o + 2] = sum[i * 3 + 2]; out[o + 3] = 255; }
  return out;
}
