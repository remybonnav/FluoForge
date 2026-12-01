/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* 3D views of a Z stack (PI-T15), the pure part: no DOM, so the same code runs in Node (tests/volume-render-
   regression.mjs), in the compositing workers and on the main thread.

   A 3D view is an orthographic projection of one channel's Z planes (one time frame), turned by an angle about
   the vertical axis ('y': the stack turns left or right) or the horizontal axis ('x': it tilts up or down).
   The volume is in source pixels: a plane is `width` × `height`, and slice i sits at depth (i + 0.5) × spacing,
   spacing being the Z step divided by the pixel size, so the depth is to scale. Positive angles turn the right
   side ('y') or the bottom ('x') of the stack toward the viewer; at 0° slice 1 is in front.

   Each output pixel is a ray through the volume, sampled where it crosses the volume's planes, with linear
   interpolation between the two nearest values:
     - mostly face-on (|cos| ≥ |sin|): where it crosses each slice, between neighbouring pixels of that slice;
     - mostly edge-on: where it crosses each column of pixels (each row for 'x'), between neighbouring slices.
   At 0° every ray meets each slice exactly on a pixel, so the maximum view is the maximum intensity projection
   itself, value for value; at 180° its mirror image. At ±90° the view is the side of the stack, its slices
   `spacing` pixels apart, filled in between by interpolation.
   Rendering:
     - 'max': the largest sample (maximum intensity). Integer data keeps its type (rounded); NaN is skipped.
     - 'blend': alpha compositing, front to back, over black: a sample v has opacity
       opacity × clamp((v − min) / (max − min)), min and max being the channel's display range, so what is
       below min is transparent. The result, Σ T·α·v (T the light still passing), is a float plane.
   Rays that miss the volume (the corners of a turned stack) are 0 for integer data and NaN for float data.

   For the workers the volume is cut into bands across the rotation: rows for 'y', columns for 'x'. A band holds
   every slice's part in a "canonical" layout, [b × along + a]: `a` runs along the turned axis (x for 'y', y for
   'x') and `b` across it, so the same loop renders both axes. Bands render independently; put together they
   are exactly the whole render. */

export const VIEW3D_MODES = { max: 'Maximum intensity', blend: 'Blending' };
export const VIEW3D_AXES = { y: 'vertical axis', x: 'horizontal axis' };
export const DEFAULT_VIEW3D = { mode: 'max', axis: 'y', angle: 30, opacity: 0.5, tIndex: 0 };

const isFloatArray = a => a instanceof Float32Array || a instanceof Float64Array;

/** A view's settings, complete and in range: mode, axis, angle (−180 to 180°, 0.1° steps), opacity (0.01 to 1), tIndex. */
export function normalizeView3D(v = {}) {
  let angle = Number(v.angle);
  angle = Number.isFinite(angle) ? ((angle % 360) + 540) % 360 - 180 : DEFAULT_VIEW3D.angle; // into [-180, 180)
  if (angle === -180) angle = 180;
  angle = Math.round(angle * 10) / 10;
  const opacity = Number(v.opacity);
  return {
    mode: VIEW3D_MODES[v.mode] ? v.mode : DEFAULT_VIEW3D.mode,
    axis: VIEW3D_AXES[v.axis] ? v.axis : DEFAULT_VIEW3D.axis,
    angle: Object.is(angle, -0) ? 0 : angle,
    opacity: Number.isFinite(opacity) ? Math.min(1, Math.max(0.01, Math.round(opacity * 100) / 100)) : DEFAULT_VIEW3D.opacity,
    tIndex: Number.isInteger(v.tIndex) && v.tIndex >= 0 ? v.tIndex : 0
  };
}

/** cos and sin of an angle in degrees, exact at multiples of 90° (so 0°, 90° and 180° views are exact). */
export function trig(angleDeg) {
  const a = ((angleDeg % 360) + 360) % 360;
  if (a === 0) return { cos: 1, sin: 0 };
  if (a === 90) return { cos: 0, sin: 1 };
  if (a === 180) return { cos: -1, sin: 0 };
  if (a === 270) return { cos: 0, sin: -1 };
  const r = angleDeg * Math.PI / 180;
  return { cos: Math.cos(r), sin: Math.sin(r) };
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

/** The length of the view along the turned axis: along·|cos| + depth·|sin|, at least 1 (exactly `along` at 0° and 180°). */
export function outLength(along, sizeZ, spacing, angle) {
  const { cos, sin } = trig(angle);
  return Math.max(1, Math.ceil(along * Math.abs(cos) + sizeZ * spacing * Math.abs(sin) - 1e-6));
}

/** The view's size in pixels: { width, height }. */
export function viewSize({ width, height, sizeZ, spacing, axis = 'y', angle = 0 }) {
  return axis === 'x' ? { width, height: outLength(height, sizeZ, spacing, angle) } : { width: outLength(width, sizeZ, spacing, angle), height };
}

/** The output pixels j in [0, out) whose position base + j × step lies in [lo, hi]: [first, last], or null. */
function span(base, step, lo, hi, out) {
  if (step === 0) return base >= lo && base <= hi ? [0, out - 1] : null;
  const a = (lo - base) / step, b = (hi - base) / step;
  const first = Math.max(0, Math.ceil(Math.min(a, b) - 1e-9)), last = Math.min(out - 1, Math.floor(Math.max(a, b) + 1e-9));
  return first <= last ? [first, last] : null;
}

/**
 * Renders a band. `slices`: one array per slice, each `band` × `along` values in the canonical layout.
 * options: { spacing, angle, mode, min, max, opacity }. Returns the band's view, `band` × outLength values,
 * canonical: [b × out + j]. 'max' keeps the slices' type (integers rounded); 'blend' gives a Float32Array.
 * The loops run along rows: for each row, slice by slice (or column by column) in front-to-back order, over the
 * output pixels whose rays cross that slice (or column); each output pixel so sees its samples in ray order.
 * Along a row a sample's place is linear in j: base + j × step (pixel-centre units in the slice, or slice-centre
 * units in the column), exact at 0° and 180°, where step is ±1 and base a whole number.
 */
export function renderBand(slices, along, band, { spacing = 1, angle = 0, mode = 'max', min = 0, max = 1, opacity = 0.5 } = {}) {
  const n = slices.length, { cos, sin } = trig(angle), out = outLength(along, n, spacing, angle);
  const blend = mode === 'blend', type = slices[0] ? slices[0].constructor : Float32Array;
  const floatOut = blend || isFloatArray(slices[0]);
  const result = blend ? new Float32Array(band * out) : new type(band * out);
  const empty = floatOut ? NaN : 0, range = max - min || 1, faceOn = Math.abs(cos) >= Math.abs(sin);
  const ca = along / 2, cz = n * spacing / 2, stop = 1 / 4096, u0 = 0.5 - out / 2;
  // The order of the samples along a ray, front first (see the header).
  const count = faceOn ? n : along, forward = faceOn ? cos > 0 : sin < 0;
  const best = new Float64Array(out), seen = new Uint8Array(out), colour = new Float64Array(out), light = new Float64Array(out);
  const column = new Float64Array(n);
  // Where along a ray the samples lie: in the slice (p, pixel units) when face-on, in the column (q, slice units) when edge-on.
  const step = faceOn ? 1 / cos : 1 / (sin * spacing), len = faceOn ? along : n;
  for (let b = 0; b < band; b++) {
    const row = b * along;
    best.fill(-Infinity); seen.fill(0); colour.fill(0); light.fill(1);
    for (let s = 0; s < count; s++) {
      const k = forward ? s : count - 1 - s;
      let data, off, base;
      if (faceOn) { data = slices[k]; off = row; base = ca + (u0 - ((k + 0.5) * spacing - cz) * sin) / cos - 0.5; }
      else { for (let i = 0; i < n; i++) column[i] = slices[i][row + k]; data = column; off = 0; base = (cz + (u0 - (k + 0.5 - ca) * cos) / sin) / spacing - 0.5; }
      const js = span(base, step, -0.5, len - 0.5, out);
      if (!js) continue;
      for (let j = js[0]; j <= js[1]; j++) {
        if (blend && light[j] < stop) continue; // this ray is already opaque
        const p = base + j * step;
        if (p < -0.5 || p > len - 0.5) continue;
        const i0 = Math.floor(p);
        let v;
        if (i0 < 0) v = data[off];
        else if (i0 >= len - 1) v = data[off + len - 1];
        else {
          const f = p - i0, v0 = data[off + i0];
          if (f === 0) v = v0;
          else { const v1 = data[off + i0 + 1]; v = v0 === v0 && v1 === v1 ? v0 + (v1 - v0) * f : f < 0.5 ? v0 : v1; } // next to NaN: the nearer value
        }
        if (v !== v) continue; // NaN: no data
        seen[j] = 1;
        if (blend) {
          let t = (v - min) / range;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const alpha = opacity * t;
          if (alpha > 0) { colour[j] += light[j] * alpha * v; light[j] *= 1 - alpha; }
        } else if (v > best[j]) best[j] = v;
      }
    }
    const o = b * out;
    for (let j = 0; j < out; j++) result[o + j] = !seen[j] ? empty : blend ? colour[j] : floatOut ? best[j] : Math.round(best[j]);
  }
  return result;
}

/** The canonical band [b0, b1) of a plane: rows of the plane for 'y', columns (transposed) for 'x'. */
export function bandOfPlane(plane, width, height, axis, b0, b1) {
  if (axis !== 'x') return plane.slice(b0 * width, b1 * width);
  const out = new (plane.constructor)((b1 - b0) * height);
  for (let b = b0; b < b1; b++) for (let y = 0; y < height; y++) out[(b - b0) * height + y] = plane[y * width + b];
  return out;
}

/** Puts a rendered canonical band [b0, b1) into the view `view` (viewWidth wide). */
export function placeBand(view, viewWidth, bandOut, axis, b0, b1, out) {
  if (axis !== 'x') { view.set(bandOut, b0 * out); return; }
  for (let b = b0; b < b1; b++) for (let j = 0; j < out; j++) view[j * viewWidth + b] = bandOut[(b - b0) * out + j];
}

/**
 * The whole view of one channel: `planes` are its Z planes (width × height each). options as renderBand plus
 * `axis`. Returns { data, width, height }. The workers render the same bands; this is the main-thread path.
 */
export function renderVolume(planes, width, height, options = {}) {
  const axis = options.axis === 'x' ? 'x' : 'y', along = axis === 'x' ? height : width, across = axis === 'x' ? width : height;
  const size = viewSize({ width, height, sizeZ: planes.length, spacing: options.spacing ?? 1, axis, angle: options.angle ?? 0 });
  const out = axis === 'x' ? size.height : size.width;
  const blend = options.mode === 'blend';
  const view = blend ? new Float32Array(size.width * size.height) : new (planes[0].constructor)(size.width * size.height);
  const slices = planes.map(p => bandOfPlane(p, width, height, axis, 0, across));
  placeBand(view, size.width, renderBand(slices, along, across, options), axis, 0, across, out);
  return { data: view, width: size.width, height: size.height };
}

/** Bands of at most `maxBytes` of input each (all slices of a band together): [[b0, b1], …] across `across`. */
export function bands(across, along, sizeZ, bytesPerValue, maxBytes = 64 * 1024 * 1024) {
  const perB = Math.max(1, along * sizeZ * bytesPerValue), step = Math.max(1, Math.floor(maxBytes / perB));
  const out = [];
  for (let b = 0; b < across; b += step) out.push([b, Math.min(across, b + step)]);
  return out;
}
