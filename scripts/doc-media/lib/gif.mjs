// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* An animated GIF encoder for the manual's short recordings (scripts/doc-media). Development tool only: not part of the app.

   - One palette for the whole animation: median cut over a 6-bit-per-channel histogram of every frame (254 colours,
     each the mean of the real pixels it stands for), index 255 kept for "unchanged". So the interface's flat colours
     keep their exact values and stay the same from frame to frame (no flicker).
   - Each frame after the first stores only the rectangle that changed, with unchanged pixels transparent, and identical
     frames are merged into one longer frame: a cursor moving over a still interface costs a few hundred bytes a frame.
   - LZW as in the GIF89a specification (the code-size and clear-code rules of omggif's writer). */

const BITS = 6, SHIFT = 8 - BITS, KEYS = 1 << (3 * BITS), TRANSPARENT = 255, COLOURS = 254;

const keyOf = (r, g, b) => ((r >> SHIFT) << (2 * BITS)) | ((g >> SHIFT) << BITS) | (b >> SHIFT);

/** Median cut over the histogram: up to `n` colours, as [r, g, b] in 0–255, each the mean of the real pixels of its box
    (`sums`: the summed r, g and b of each histogram key), so a flat interface colour keeps its exact value. */
function medianCut(hist, sums, n) {
  const keys = [];
  for (let k = 0; k < KEYS; k++) if (hist[k]) keys.push(k);
  const ch = (k, c) => (k >> ((2 - c) * BITS)) & ((1 << BITS) - 1);
  const boxOf = list => {
    let count = 0; const lo = [99, 99, 99], hi = [-1, -1, -1];
    for (const k of list) { count += hist[k]; for (let c = 0; c < 3; c++) { const v = ch(k, c); if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; } }
    const range = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    return { list, count, lo, hi, range };
  };
  const boxes = [boxOf(keys)];
  while (boxes.length < n) {
    let best = -1, score = 0;
    boxes.forEach((b, i) => { const s = b.range > 0 ? b.range * Math.sqrt(b.count) : 0; if (s > score) { score = s; best = i; } });
    if (best < 0) break;
    const b = boxes[best], dims = [0, 1, 2].map(c => b.hi[c] - b.lo[c]), c = dims.indexOf(Math.max(...dims));
    b.list.sort((x, y) => ch(x, c) - ch(y, c));
    let acc = 0, cut = 0;
    for (; cut < b.list.length - 1; cut++) { acc += hist[b.list[cut]]; if (acc >= b.count / 2) break; }
    cut = Math.min(Math.max(cut + 1, 1), b.list.length - 1);
    boxes.splice(best, 1, boxOf(b.list.slice(0, cut)), boxOf(b.list.slice(cut)));
  }
  return boxes.map(b => {
    let r = 0, g = 0, bl = 0;
    for (const k of b.list) { r += sums[3 * k]; g += sums[3 * k + 1]; bl += sums[3 * k + 2]; }
    return [Math.round(r / b.count), Math.round(g / b.count), Math.round(bl / b.count)];
  });
}

/** LZW-compressed image data (with the minimum code size byte and the sub-blocks). */
function lzw(indices, minCodeSize = 8) {
  const clear = 1 << minCodeSize, eoi = clear + 1, out = [];
  let codeSize = minCodeSize + 1, next = eoi + 1, cur = 0, shift = 0;
  const emit = (code) => { cur |= code << shift; shift += codeSize; while (shift >= 8) { out.push(cur & 255); cur >>>= 8; shift -= 8; } };
  // The table: key (prefix code << 8 | index) → code, with a generation stamp instead of clearing it.
  const table = new Int32Array(1 << 20), stamp = new Int32Array(1 << 20);
  let gen = 1;
  emit(clear);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i], key = (prefix << 8) | k;
    if (stamp[key] === gen) { prefix = table[key]; continue; }
    emit(prefix);
    if (next === 4096) { emit(clear); next = eoi + 1; codeSize = minCodeSize + 1; gen++; }
    else { if (next >= (1 << codeSize)) codeSize++; table[key] = next++; stamp[key] = gen; }
    prefix = k;
  }
  emit(prefix); emit(eoi);
  if (shift > 0) out.push(cur & 255);
  const blocks = [minCodeSize];
  for (let i = 0; i < out.length; i += 255) { const part = out.slice(i, i + 255); blocks.push(part.length, ...part); }
  blocks.push(0);
  return blocks;
}

/**
 * An animated GIF (Buffer) from frames { data: RGBA Uint8Array, delay: ms } of one size. Loops forever.
 * Returns { buffer, frames (written after merging), colours }.
 */
export function encodeGIF(frames, width, height) {
  const hist = new Uint32Array(KEYS), sums = new Float64Array(3 * KEYS);
  for (const f of frames) {
    const d = f.data;
    for (let i = 0; i < d.length; i += 4) { const k = keyOf(d[i], d[i + 1], d[i + 2]); hist[k]++; sums[3 * k] += d[i]; sums[3 * k + 1] += d[i + 1]; sums[3 * k + 2] += d[i + 2]; }
  }
  const palette = medianCut(hist, sums, COLOURS);
  const lut = new Int16Array(KEYS).fill(-1);
  const nearest = (key) => {
    const n = hist[key] || 1, r = sums[3 * key] / n, g = sums[3 * key + 1] / n, b = sums[3 * key + 2] / n;
    let best = 0, dist = Infinity;
    for (let i = 0; i < palette.length; i++) {
      const p = palette[i], dr = p[0] - r, dg = p[1] - g, db = p[2] - b, d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
      if (d < dist) { dist = d; best = i; }
    }
    return best;
  };
  const indexed = frames.map(f => {
    const d = f.data, idx = new Uint8Array(width * height);
    for (let i = 0, j = 0; j < idx.length; i += 4, j++) { const k = keyOf(d[i], d[i + 1], d[i + 2]); let v = lut[k]; if (v < 0) v = lut[k] = nearest(k); idx[j] = v; }
    return idx;
  });

  const bytes = [];
  const u16 = (v) => bytes.push(v & 255, (v >> 8) & 255);
  bytes.push(...Buffer.from('GIF89a'));
  u16(width); u16(height); bytes.push(0xf7, 0, 0); // global colour table of 256 entries
  for (let i = 0; i < 256; i++) { const p = palette[i] || [0, 0, 0]; bytes.push(p[0], p[1], p[2]); }
  bytes.push(0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0); // loop forever

  // Merge identical frames, then write each as the rectangle that changed.
  const out = [];
  indexed.forEach((idx, n) => {
    const prev = out.length ? out[out.length - 1].idx : null;
    if (prev) {
      let same = true;
      for (let i = 0; i < idx.length; i++) if (idx[i] !== prev[i]) { same = false; break; }
      if (same) { out[out.length - 1].delay += frames[n].delay; return; }
    }
    out.push({ idx, delay: frames[n].delay });
  });
  let shown = null;
  for (const f of out) {
    let x0 = 0, y0 = 0, x1 = width - 1, y1 = height - 1;
    if (shown) {
      x0 = width; y0 = height; x1 = -1; y1 = -1;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (f.idx[i] !== shown[i]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1, sub = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y + y0) * width + x + x0, v = f.idx[i];
      sub[y * w + x] = shown && v === shown[i] ? TRANSPARENT : v;
    }
    const cs = Math.max(2, Math.round(f.delay / 10));
    bytes.push(0x21, 0xf9, 4, (1 << 2) | 1); u16(cs); bytes.push(TRANSPARENT, 0); // keep the frame, index 255 transparent
    bytes.push(0x2c); u16(x0); u16(y0); u16(w); u16(h); bytes.push(0);
    const data = lzw(sub);
    for (let i = 0; i < data.length; i += 65536) bytes.push(...data.slice(i, i + 65536));
    shown = f.idx;
  }
  bytes.push(0x3b);
  return { buffer: Buffer.from(bytes), frames: out.length, colours: palette.length };
}
