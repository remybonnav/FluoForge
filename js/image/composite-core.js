/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The compositor: raw channel planes -> 8-bit RGBA. Pure functions on typed arrays, with no DOM,
   canvas or Fabric, so the same code runs in the compositing worker (js/image/composite-worker.js)
   and, when workers are unavailable, on the main thread.

   The display model is the one Fiji/ImageJ and QuPath use:
     raw value --(min, max, gamma, invert)--> index 0..255 --(channel LUT, 256 x 3)--> RGB,
   and channels are added together, each colour component clamped at 255. Raw data is never
   changed: only the displayed and exported colours are computed here.

   Resizing: when the output is smaller than the source region, each output pixel is the area
   average of the raw values it covers (a box filter with partial-pixel weights), so a fine
   pattern does not alias (moiré). When the output is the same size or larger, the nearest
   source pixel is used, so pixels stay honest. Averaging happens on raw values, before the
   display mapping, which is why a resampled plane can be cached and reused while the display
   settings change. */

import { PRESETS, namedLUT, channelLUT } from './luts.js';
export { PRESETS };

/** A single-colour preset as its 256 x 3 LUT (kept for the tests; every table is in js/image/luts.js). */
export function presetLUT(name) { return namedLUT(PRESETS[name] ? name : 'grey'); }

/**
 * Lookup from every possible raw value (0..2^bitDepth - 1) to its display index 0..255:
 * norm = (v - min) / (max - min), clamped to 0..1; then norm^gamma; then 1 - that if inverted.
 * With gamma 1 and no invert this is exactly the rounding FluoForge always used.
 */
export function levelTable({ min, max, gamma = 1, invert = false }, bitDepth) {
  const size = bitDepth > 8 ? 65536 : 256;
  const table = new Uint8ClampedArray(size);
  const range = (max - min) || 1;
  const g = gamma > 0 && Number.isFinite(gamma) ? gamma : 1;
  for (let v = 0; v < size; v++) {
    let norm = (v - min) / range;
    if (norm < 0) norm = 0; else if (norm > 1) norm = 1;
    if (g !== 1) norm = Math.pow(norm, g);
    if (invert) norm = 1 - norm;
    table[v] = norm * 255;
  }
  return table;
}

/**
 * Display levels (0..255) of a floating-point plane: the levelTable formula applied to each value
 * (norm = (v - min) / (max - min), clamped, then gamma, then invert). NaN counts as below min.
 */
export function floatLevels(plane, { min, max, gamma = 1, invert = false }) {
  const n = plane.length, out = new Uint8Array(n), level = new Uint8ClampedArray(1);
  const range = (max - min) || 1, g = gamma > 0 && Number.isFinite(gamma) ? gamma : 1;
  for (let i = 0; i < n; i++) {
    let norm = (plane[i] - min) / range;
    if (!(norm > 0)) norm = 0; else if (norm > 1) norm = 1;
    if (g !== 1) norm = Math.pow(norm, g);
    if (invert) norm = 1 - norm;
    level[0] = norm * 255; // rounds as the Uint8ClampedArray of levelTable does
    out[i] = level[0];
  }
  return out;
}

/** A channel's raw value -> packed colour (R << 20 | G << 10 | B), from its level table and LUT. */
export function colourTable(table, lut) {
  const colour = new Uint32Array(table.length);
  for (let v = 0; v < table.length; v++) { const l = table[v] * 3; colour[v] = (lut[l] << 20) | (lut[l + 1] << 10) | lut[l + 2]; }
  return colour;
}

// Colour tables by display settings, so a change to one channel rebuilds only that channel's table.
const colourCache = new Map();
function cachedColour(ch, bitDepth) {
  const key = [bitDepth > 8 ? 16 : 8, ch.min, ch.max, ch.gamma ?? 1, !!ch.invert, ch.color, ch.color === 'file' ? ch.lut : ''].join('|');
  let colour = colourCache.get(key);
  if (colour) { colourCache.delete(key); colourCache.set(key, colour); return colour; }
  colour = colourTable(levelTable(ch, bitDepth), channelLUT(ch.color, ch.lut));
  colourCache.set(key, colour);
  if (colourCache.size > 32) colourCache.delete(colourCache.keys().next().value);
  return colour;
}

/**
 * The colours of a calibration bar: 256 entries (R, G, B interleaved) from the channel's min (entry 0)
 * to its max (entry 255), through the same gamma, invert and LUT as the image.
 */
export function calibrationColours(ch) {
  const lut = channelLUT(ch.color, ch.lut), out = new Uint8Array(768), level = new Uint8ClampedArray(1);
  const g = ch.gamma > 0 && Number.isFinite(ch.gamma) ? ch.gamma : 1;
  for (let k = 0; k < 256; k++) {
    let norm = k / 255;
    if (g !== 1) norm = Math.pow(norm, g);
    if (ch.invert) norm = 1 - norm;
    level[0] = norm * 255;
    out.set(lut.subarray(level[0] * 3, level[0] * 3 + 3), k * 3);
  }
  return out;
}

/** Floating-point planes (32-bit float files, and signed or 32-bit integer data decoded as float). */
export const isFloatPlane = plane => plane instanceof Float32Array || plane instanceof Float64Array;

/** Maximum or mean intensity projection of a list of Z planes (all the same length and type). */
export function projectPlanes(zs, mode) {
  const n = zs[0].length, out = new (zs[0].constructor)(n), float = isFloatPlane(out);
  if (mode === 'max') {
    out.set(zs[0]);
    for (let z = 1; z < zs.length; z++) { const p = zs[z]; for (let i = 0; i < n; i++) if (p[i] > out[i]) out[i] = p[i]; }
  } else {
    const sum = new Float64Array(n);
    for (const p of zs) for (let i = 0; i < n; i++) sum[i] += p[i];
    for (let i = 0; i < n; i++) out[i] = float ? sum[i] / zs.length : Math.round(sum[i] / zs.length);
  }
  return out;
}

// ---- Despeckle (PI-T14) ----
// ImageJ's Process ▸ Noise ▸ Despeckle, reproduced exactly (checked against ImageJ 1.54p, whose bytecode
// was read for it; tests/despeckle-model-regression.mjs compares with outputs recorded from ImageJ):
// - the menu command is RankFilters("despeckle"), which RankFilters.showDialog turns into MEDIAN with
//   radius 1. Radius 1 is the 3 × 3 square (makeLineRadii: r² = 1² + 1 = 2, so the diagonals are in);
// - pixels beyond the edge repeat the nearest edge pixel (readLineToCacheOrPad);
// - 8- and 16-bit images: the median of the 9 values (RankFilters.getMedian);
// - 32-bit float images: RankFilters.getNaNAwareMedian, with the pixel's own value as its guess: NaN values
//   are left out (infinities are kept). With n values left and half = ⌊n / 2⌋: if more than half are
//   above the guess, the result is the (n − half)-th smallest; if more than half are below, the
//   (half + 1)-th smallest; otherwise the guess itself. So a NaN pixel stays NaN, an odd n gives the
//   median, and an even n gives one of the two middle values (or the pixel's own, between them).

// The median-of-9 exchange network (Paeth; as Devillard's opt_med9): 19 pairs (a, b), each put in order,
// after which the middle value v[4] is the median. Integers only: a NaN would stop the network from sorting.
const NETWORK9 = [1, 2, 4, 5, 7, 8, 0, 1, 3, 4, 6, 7, 1, 2, 4, 5, 7, 8, 0, 3, 5, 8, 4, 7, 3, 6, 1, 4, 2, 5, 4, 7, 4, 2, 6, 4, 4, 2];

/**
 * ImageJ's Despeckle (see above) of a plane of w × h pixels. Returns a new plane of the same type: the
 * input is never changed.
 */
export function despeckle(plane, w, h) {
  const out = new (plane.constructor)(plane.length);
  if (!(w > 0 && h > 0) || plane.length < w * h) { out.set(plane); return out; }
  const v = new Float64Array(9), float = isFloatPlane(plane);
  for (let y = 0; y < h; y++) {
    const up = (y > 0 ? y - 1 : 0) * w, mid = y * w, down = (y < h - 1 ? y + 1 : y) * w;
    for (let x = 0; x < w; x++) {
      const l = x > 0 ? x - 1 : 0, r = x < w - 1 ? x + 1 : x;
      v[0] = plane[up + l]; v[1] = plane[up + x]; v[2] = plane[up + r];
      v[3] = plane[mid + l]; v[4] = plane[mid + x]; v[5] = plane[mid + r];
      v[6] = plane[down + l]; v[7] = plane[down + x]; v[8] = plane[down + r];
      if (float) { out[mid + x] = nanAwareMedian(v, plane[mid + x]); continue; }
      for (let k = 0; k < NETWORK9.length; k += 2) {
        const a = NETWORK9[k], b = NETWORK9[k + 1];
        if (v[a] > v[b]) { const t = v[a]; v[a] = v[b]; v[b] = t; }
      }
      out[mid + x] = v[4];
    }
  }
  return out;
}
/** RankFilters.getNaNAwareMedian of 9 values (rows top to bottom, each left to right, as ImageJ reads its
    kernel) with the guess `own` (the pixel's value): see above. */
const aboveBuf = new Float64Array(9), belowBuf = new Float64Array(9);
function nanAwareMedian(v, own) {
  let n = 0, above = 0, below = 0;
  for (let i = 0; i < 9; i++) {
    const x = v[i];
    if (Number.isNaN(x)) continue;
    n++;
    if (x > own) aboveBuf[above++] = x; else if (x < own) belowBuf[below++] = x;
  }
  if (n === 0) return NaN;
  const half = n >> 1;
  if (above > half) return findNthLowestNumber(aboveBuf, above, above - half - 1);
  if (below > half) return findNthLowestNumber(belowBuf, below, half);
  return own;
}
/** RankFilters.findNthLowestNumber: Wirth's selection of the n-th lowest (0-based) of buf[0 .. length),
    step for step as ImageJ does it, so even which of two equal values (0 and −0) is returned is the same. */
function findNthLowestNumber(buf, length, n) {
  let l = 0, m = length - 1, med = buf[n];
  while (l < m) {
    let i = l, j = m;
    do {
      while (buf[i] < med) i++;
      while (med < buf[j]) j--;
      const t = buf[j]; buf[j] = buf[i]; buf[i] = t;
      i++; j--;
    } while (j >= n && i <= n);
    if (j < n) l = i;
    if (n < i) m = j;
    med = buf[n];
  }
  return med;
}

/**
 * How each output column (or row) samples the source along one axis.
 * Returns { averaging, first[], count[], index[], weight[] }: output position k reads
 * index[first[k] .. first[k] + count[k]) with the matching weights (summing to the in-bounds
 * part of the footprint). Nearest-neighbour when the output is not smaller than the region.
 */
function axisSamples(start, length, dst, srcSize) {
  const step = length / dst;
  const first = new Int32Array(dst), count = new Int32Array(dst);
  if (step <= 1) {
    // Nearest neighbour: the same formula as before, so 1:1 and enlarged panels are unchanged.
    const index = new Int32Array(dst), weight = new Float64Array(dst);
    for (let k = 0; k < dst; k++) {
      const s = Math.floor(start + k * length / dst);
      first[k] = k; count[k] = s >= 0 && s < srcSize ? 1 : 0; index[k] = s; weight[k] = 1;
    }
    return { averaging: false, first, count, index, weight };
  }
  const index = [], weight = [];
  for (let k = 0; k < dst; k++) {
    const a = start + k * step, b = a + step;
    first[k] = index.length;
    for (let s = Math.floor(a); s < b; s++) {
      if (s < 0 || s >= srcSize) continue;
      const w = Math.min(b, s + 1) - Math.max(a, s);
      if (w > 1e-12) { index.push(s); weight.push(w / step); }
    }
    count[k] = index.length - first[k];
  }
  return { averaging: true, first, count, index: Int32Array.from(index), weight: Float64Array.from(weight) };
}

/** The source rows that output rows [y0, y1) read, as [first, last + 1), clamped to the image. */
export function sourceRows(region, dstH, srcH, y0, y1) {
  const ys = axisSamples(region.y, region.height, dstH, srcH);
  let lo = srcH, hi = 0;
  for (let y = y0; y < y1; y++) for (let j = ys.first[y], end = j + ys.count[y]; j < end; j++) {
    const s = ys.index[j]; if (s >= 0 && s < srcH) { if (s < lo) lo = s; if (s + 1 > hi) hi = s + 1; }
  }
  return lo < hi ? [lo, hi] : [0, 0];
}

/**
 * Resamples one plane (srcW x srcH) to dstW x dstH over `region` (source pixels).
 * Returns the resampled plane, of the same type (integer averages are rounded to the nearest raw value),
 * and `coverage`: null when every output pixel lies inside the image, otherwise a Uint8ClampedArray
 * of 0..255 giving the part of each output pixel that does.
 * `rows` = [y0, y1) computes only those output rows (a band); `data` may then hold only source
 * rows from `dataRow0` on (see sourceRows). The band is exactly those rows of the full result.
 */
export function resamplePlane(data, srcW, srcH, region, dstW, dstH, rows = null, dataRow0 = 0) {
  const [y0, y1] = rows || [0, dstH], bandH = y1 - y0;
  // 1:1 on whole pixels inside the image: the plane itself, or its rows, unchanged.
  if (dstW === region.width && dstH === region.height && Number.isInteger(region.x) && Number.isInteger(region.y) &&
      region.x >= 0 && region.y >= 0 && region.x + dstW <= srcW && region.y + dstH <= srcH) {
    if (dstW === srcW && !rows && dataRow0 === 0 && dstH === srcH) return { data, coverage: null };
    const out = new (data.constructor)(dstW * bandH);
    for (let y = y0; y < y1; y++) {
      const start = (region.y + y - dataRow0) * srcW + region.x;
      out.set(data.subarray(start, start + dstW), (y - y0) * dstW);
    }
    return { data: out, coverage: null };
  }
  const xs = axisSamples(region.x, region.width, dstW, srcW), ys = axisSamples(region.y, region.height, dstH, srcH);
  const out = new (data.constructor)(dstW * bandH);
  let coverage = null;
  const needCoverage = () => (coverage ||= new Uint8ClampedArray(dstW * bandH).fill(255));
  if (!xs.averaging && !ys.averaging) {
    // Nearest neighbour (enlarged): one read per output pixel.
    for (let y = y0; y < y1; y++) {
      const rowInside = ys.count[y] === 1, base = (ys.index[y] - dataRow0) * srcW, o = (y - y0) * dstW;
      for (let x = 0; x < dstW; x++) {
        if (rowInside && xs.count[x] === 1) out[o + x] = data[base + xs.index[x]];
        else needCoverage()[o + x] = 0;
      }
    }
    return { data: out, coverage };
  }
  // Area average, separable: each output row sums its source rows (horizontally resampled).
  const { first: xf, count: xc, index: xi, weight: xw } = xs;
  const xCover = new Float64Array(dstW);
  for (let x = 0; x < dstW; x++) { let c = 0; for (let j = xf[x], end = j + xc[x]; j < end; j++) c += xw[j]; xCover[x] = c; }
  const acc = new Float64Array(dstW), float = isFloatPlane(data);
  for (let y = y0; y < y1; y++) {
    acc.fill(0);
    let yCover = 0;
    for (let j = ys.first[y], end = j + ys.count[y]; j < end; j++) {
      const base = (ys.index[j] - dataRow0) * srcW, wy = ys.weight[j];
      yCover += wy;
      for (let x = 0; x < dstW; x++) {
        let sum = 0;
        for (let k = xf[x], kend = k + xc[x]; k < kend; k++) sum += data[base + xi[k]] * xw[k];
        acc[x] += sum * wy;
      }
    }
    const o = (y - y0) * dstW;
    for (let x = 0; x < dstW; x++) {
      const c = xCover[x] * yCover;
      if (c < 1 - 1e-9) needCoverage()[o + x] = c * 255;
      out[o + x] = c > 0 ? (float ? acc[x] / c : Math.round(acc[x] / c)) : 0;
    }
  }
  return { data: out, coverage };
}

// The hot loop, once per pixel type: engines optimise a loop for the array types it has seen, and
// one loop fed both 8-bit and 16-bit planes (a PNG and a TIFF in one figure) runs about half as fast.
function addChannel16(acc, colour, plane, n) { for (let i = 0; i < n; i++) acc[i] += colour[plane[i]]; }
function addChannel8(acc, colour, plane, n) { for (let i = 0; i < n; i++) acc[i] += colour[plane[i]]; }
function addChannelAny(acc, colour, plane, n) { for (let i = 0; i < n; i++) acc[i] += colour[plane[i]]; }

/**
 * Composites resampled planes (all dstW x dstH) into RGBA.
 * channels: [{ plane, table (levelTable), lut (256 x 3) }] for the enabled channels, in order.
 * alpha: optional plane of 0..255 (PNG transparency); coverage: optional mask from resamplePlane.
 */
export function compositeRGBA({ width, height, channels, brightness = 0, contrast = 0, alpha = null, coverage = null }) {
  const n = width * height;
  const out = new Uint8ClampedArray(n * 4);
  if (new Uint8Array(new Uint32Array([1]).buffer)[0] !== 1) throw new Error('The compositor needs a little-endian machine.');
  // Each channel's raw value -> packed colour (R, G, B in 10-bit fields), so the inner loop is two
  // array reads (raw value, colour) and one add. Channels are added as integers and each colour
  // clamped at 255, as in Fiji's and QuPath's additive composite. The fields hold up to 1023, so
  // the sums are clamped every few channels; min(255, a + b) after clamping a is min(255, sum).
  const acc = new Uint32Array(n);
  const clampAll = () => {
    for (let i = 0; i < n; i++) {
      const v = acc[i], r = v >>> 20, g = (v >>> 10) & 1023, b = v & 1023;
      acc[i] = ((r > 255 ? 255 : r) << 20) | ((g > 255 ? 255 : g) << 10) | (b > 255 ? 255 : b);
    }
  };
  let room = 4; // four channels of at most 255 fit in 10 bits; after a clamp, three more
  channels.forEach(({ plane, table, lut, colour: given }, c) => {
    if (room === 0) { clampAll(); room = 3; } // only when another channel is still to come
    const colour = given || colourTable(table, lut);
    (plane instanceof Uint16Array ? addChannel16 : plane instanceof Uint8Array ? addChannel8 : addChannelAny)(acc, colour, plane, n);
    room--;
  });
  // One 32-bit store per pixel: R, G, B clamped at 255, opaque. Canvas pixels are RGBA in memory,
  // so on a little-endian machine (every platform browsers run on) the word is A<<24 | B<<16 | G<<8 | R.
  const words = new Uint32Array(out.buffer);
  for (let i = 0; i < n; i++) {
    const v = acc[i];
    let r = v >>> 20, g = (v >>> 10) & 1023, b = v & 1023;
    if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
    words[i] = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
  }
  // Whole-image brightness/contrast tone curve, after the channels are added (unchanged).
  if (brightness !== 0 || contrast !== 0) {
    const contrastFactor = (100 + contrast) / 100, brightnessOffset = brightness * 2.55;
    for (let i = 0; i < out.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        const v = (out[i + c] - 128) * contrastFactor + 128 + brightnessOffset;
        out[i + c] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
    }
  }
  if (alpha) for (let i = 0; i < n; i++) out[i * 4 + 3] = alpha[i];
  // Outside the image (a region past its edge) is transparent, as it always was; partly outside
  // (only when averaging) is partly transparent.
  if (coverage && (channels.length || alpha)) {
    for (let i = 0; i < n; i++) if (coverage[i] < 255) out[i * 4 + 3] = alpha ? Math.min(out[i * 4 + 3], coverage[i]) : coverage[i];
  }
  return out;
}

/**
 * The whole pipeline for one image: resample every enabled channel (and the alpha plane), map
 * and add them. job: { srcW, srcH, region, dstW, dstH, brightness, contrast, alpha (Uint8Array|null),
 * channels: [{ data, enabled, color, min, max, gamma, invert, bitDepth }] }.
 * `resample(data)` may be supplied to reuse cached resampled planes.
 */
export function compositeImage(job, resample = data => resamplePlane(data, job.srcW, job.srcH, job.region, job.dstW, job.dstH, job.rows, job.dataRow0 || 0)) {
  let coverage = null;
  const channels = [];
  for (const ch of job.channels) {
    if (!ch.enabled) continue;
    const r = resample(ch.data);
    coverage = coverage || r.coverage;
    // Float planes cannot index a table: each pixel goes through the same formula as levelTable.
    if (isFloatPlane(r.data)) channels.push({ plane: floatLevels(r.data, ch), colour: cachedColour({ ...ch, min: 0, max: 255, gamma: 1, invert: false }, 8) });
    else channels.push({ plane: r.data, colour: cachedColour(ch, ch.bitDepth) });
  }
  let alpha = null;
  if (job.alpha) { const r = resample(job.alpha); alpha = r.data; coverage = coverage || r.coverage; }
  else if (!channels.length && coverage) coverage = null;
  const height = job.rows ? job.rows[1] - job.rows[0] : job.dstH;
  return compositeRGBA({ width: job.dstW, height, channels, brightness: job.brightness || 0, contrast: job.contrast || 0, alpha, coverage });
}

// ---- Histograms and display ranges (P2-T3) ----

/** Number of bins for a float plane's histogram (integer planes get one bin per value). */
export const FLOAT_BINS = 4096;

/**
 * Histogram of one raw plane. Integer planes (Uint8Array, Uint16Array) get one bin per possible
 * value, so percentiles are exact: { counts, lo: 0, binWidth: 1 }. Float planes get FLOAT_BINS
 * bins over their data range; NaN and infinite values are left out.
 * Also returns { min, max, n } of the counted values (n = 0 for an empty or all-NaN plane).
 */
export function planeHistogram(plane) {
  if (plane instanceof Uint8Array || plane instanceof Uint16Array) {
    const counts = new Uint32Array(plane instanceof Uint8Array ? 256 : 65536);
    for (let i = 0; i < plane.length; i++) counts[plane[i]]++;
    let min = 0, max = counts.length - 1;
    while (min < counts.length && !counts[min]) min++;
    while (max >= 0 && !counts[max]) max--;
    return plane.length ? { counts, lo: 0, binWidth: 1, min, max, n: plane.length, integer: true }
      : { counts, lo: 0, binWidth: 1, min: 0, max: 0, n: 0, integer: true };
  }
  let min = Infinity, max = -Infinity, n = 0;
  for (let i = 0; i < plane.length; i++) { const v = plane[i]; if (Number.isFinite(v)) { n++; if (v < min) min = v; if (v > max) max = v; } }
  const counts = new Uint32Array(FLOAT_BINS);
  if (!n) return { counts, lo: 0, binWidth: 1, min: 0, max: 0, n: 0, integer: false };
  const binWidth = max > min ? (max - min) / FLOAT_BINS : 1;
  for (let i = 0; i < plane.length; i++) {
    const v = plane[i];
    if (Number.isFinite(v)) counts[Math.min(FLOAT_BINS - 1, Math.floor((v - min) / binWidth))]++;
  }
  return { counts, lo: min, binWidth, min, max, n, integer: false };
}

/**
 * Display range that saturates `saturated` percent of the pixels, as ImageJ's Process > Enhance
 * Contrast (and the B&C "Auto" default, saturated=0.35) computes it in ContrastEnhancer: half of
 * it at each end, threshold = n * saturated / 200 pixels, and the first bin from each end whose
 * running count exceeds the threshold. Falls back to the data range when that gives min == max.
 * Checked against ImageJ 1.54p on 8- and 16-bit planes (tests/histogram-display-regression.js).
 */
export function autoRange(hist, saturated = 0.35) {
  const { counts, lo, binWidth, n } = hist;
  if (!n) return null;
  const threshold = Math.floor(n * saturated / 200);
  let i = -1, count = 0;
  do { i++; count += counts[i]; } while (count <= threshold && i < counts.length - 1);
  const hmin = i;
  i = counts.length; count = 0;
  do { i--; count += counts[i]; } while (count <= threshold && i > 0);
  const hmax = i;
  let min = lo + hmin * binWidth, max = lo + hmax * binWidth;
  if (hmax < hmin || min === max) { min = hist.min; max = hist.max; }
  if (max <= min) max = min + (hist.integer ? 1 : Math.max(binWidth, 1e-6));
  return { min, max };
}

/**
 * Limits of a channel's min and max sliders. Integer data: the range of its bit depth, narrowed to
 * the bits the data actually uses, so 12-bit camera data stored in 16-bit files gets 0..4095
 * (8, 10, 12, 14 or 16 bits; `values` are other values that must fit, such as the current range).
 * Float data: the data range.
 */
export function sliderLimits(hist, bitDepth, values = []) {
  if (hist && !hist.integer) {
    const lo = Math.min(hist.min, ...values), hi = Math.max(hist.max, ...values);
    return { lo, hi: hi > lo ? hi : lo + 1, integer: false };
  }
  if (!(bitDepth > 8)) return { lo: 0, hi: 255, integer: true };
  const top = Math.max(hist ? hist.max : 65535, ...values);
  const bits = [10, 12, 14, 16].find(b => top <= 2 ** b - 1) || 16;
  return { lo: 0, hi: 2 ** bits - 1, integer: true };
}

/**
 * Display histogram for drawing: `bins` bars over [lo, hi], each the log of 1 + its count,
 * scaled so the tallest bar is 1 (an empty plane gives all zeros).
 */
export function logBins(hist, lo, hi, bins) {
  const out = new Float32Array(bins), sums = new Float64Array(bins);
  const { counts, binWidth } = hist;
  const span = hi - lo || 1;
  for (let i = 0; i < counts.length; i++) {
    if (!counts[i]) continue;
    const v = hist.lo + i * binWidth;
    if (v < lo || v > hi) continue;
    sums[Math.min(bins - 1, Math.floor((v - lo) / span * bins))] += counts[i];
  }
  let top = 0;
  for (let b = 0; b < bins; b++) { out[b] = Math.log1p(sums[b]); if (out[b] > top) top = out[b]; }
  if (top) for (let b = 0; b < bins; b++) out[b] /= top;
  return out;
}
