// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* The manual's picture tools (scripts/doc-media), in Node:
   - the GIF encoder: read back by an independent decoder written here (GIF89a, LZW), every frame's pixels are the
     source's within the palette's precision, identical frames are merged into one longer frame, a later frame stores
     only the rectangle that changed, the animation loops, and the code-size and clear-code rules hold on a frame large
     and noisy enough to fill the 4096-entry table several times;
   - the TIFF cleaner: a copy of an ImageJ TIFF has the new channel names on every page, its display ranges and LUTs,
     and none of the "info" text (where microscopes put file and experiment names); its pixels are byte for byte the
     original's, and the original file is not written to;
   - the PNG reader reads what it is given (RGB and RGBA, every filter type).
   Run alone: node tests/doc-media-regression.mjs */
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { deflateSync, crc32 } from 'node:zlib';
import { createHash } from 'node:crypto';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** A plain GIF decoder: { width, height, loop, frames: [{ x, y, w, h, delay, transparent, pixels (RGBA of the whole canvas after it) }] }. */
function decodeGIF(buf) {
  let p = 0;
  const u8 = () => buf[p++], u16 = () => { const v = buf[p] | (buf[p + 1] << 8); p += 2; return v; };
  if (buf.toString('latin1', 0, 6) !== 'GIF89a') throw new Error('not GIF89a');
  p = 6;
  const width = u16(), height = u16(), flags = u8(); p += 2;
  const size = 2 << (flags & 7), palette = [];
  if (flags & 0x80) for (let i = 0; i < size; i++) palette.push([u8(), u8(), u8()]);
  const canvas = new Uint8Array(width * height * 4), frames = [];
  let gce = null, loop = null;
  const blocks = () => { const parts = []; for (let n = u8(); n; n = u8()) { parts.push(buf.subarray(p, p + n)); p += n; } return Buffer.concat(parts); };
  for (;;) {
    const kind = u8();
    if (kind === 0x3b) break;
    if (kind === 0x21) {
      const label = u8(), data = blocks();
      if (label === 0xf9) gce = { delay: data.readUInt16LE(1) * 10, transparent: data[0] & 1 ? data[3] : -1 };
      if (label === 0xff && data.toString('latin1', 0, 11) === 'NETSCAPE2.0') loop = data.readUInt16LE(12);
      continue;
    }
    if (kind !== 0x2c) throw new Error('unexpected block ' + kind);
    const x = u16(), y = u16(), w = u16(), h = u16(); if (u8() & 0x80) throw new Error('local palettes not expected');
    const min = u8(), data = blocks();
    // LZW
    const clear = 1 << min, eoi = clear + 1, out = new Uint8Array(w * h);
    let size = min + 1, dict = [], prev = null, bit = 0, o = 0;
    const reset = () => { dict = []; for (let i = 0; i < clear; i++) dict[i] = [i]; dict[clear] = []; dict[eoi] = null; size = min + 1; prev = null; };
    reset();
    for (;;) {
      let code = 0;
      for (let i = 0; i < size; i++, bit++) code |= ((data[bit >> 3] >> (bit & 7)) & 1) << i;
      if (code === clear) { reset(); continue; }
      if (code === eoi) break;
      let entry;
      if (code < dict.length && dict[code]) entry = dict[code];
      else if (code === dict.length && prev) entry = [...prev, prev[0]];
      else throw new Error('bad LZW code ' + code);
      for (const v of entry) out[o++] = v;
      if (prev) { dict.push([...prev, entry[0]]); if (dict.length === (1 << size) && size < 12) size++; }
      prev = entry;
    }
    if (o !== w * h) throw new Error(`frame has ${o} pixels, expected ${w * h}`);
    const t = gce ? gce.transparent : -1;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const v = out[j * w + i]; if (v === t) continue;
      const k = ((y + j) * width + x + i) * 4, c = palette[v];
      canvas[k] = c[0]; canvas[k + 1] = c[1]; canvas[k + 2] = c[2]; canvas[k + 3] = 255;
    }
    frames.push({ x, y, w, h, delay: gce ? gce.delay : 0, transparent: t, pixels: canvas.slice() });
    gce = null;
  }
  return { width, height, loop, frames };
}

/** A PNG with every filter type, for the reader. */
function makePNG(w, h, rgba, filters) {
  const bpp = rgba.length / (w * h), stride = w * bpp, raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    const f = filters[y % filters.length]; raw[y * (stride + 1)] = f;
    for (let i = 0; i < stride; i++) {
      const cur = rgba[y * stride + i], a = i >= bpp ? rgba[y * stride + i - bpp] : 0, b = y ? rgba[(y - 1) * stride + i] : 0, c = y && i >= bpp ? rgba[(y - 1) * stride + i - bpp] : 0;
      const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
      raw[y * (stride + 1) + 1 + i] = (cur - pred) & 255;
    }
  }
  const chunk = (name, body) => { const len = Buffer.alloc(4); len.writeUInt32BE(body.length); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(name), body])) >>> 0); return Buffer.concat([len, Buffer.from(name), body, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = bpp === 4 ? 6 : 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** A little-endian ImageJ TIFF: 2 channels × 2 slices of 3 × 2 px (16-bit), with labels, display ranges, LUTs and an info text. */
function makeImageJTiff() {
  const W = 3, H = 2, pages = 4, desc = Buffer.from('ImageJ=1.54p\nimages=4\nchannels=2\nslices=2\nhyperstack=true\nmode=composite\n\0', 'latin1');
  const u16 = (v) => { const b = Buffer.alloc(2); b.writeUInt16LE(v); return b; }, u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; };
  const utf16 = (s) => Buffer.from(s, 'utf16le');
  const info = utf16('Series 0 Name = experiment-42_secret-name\nPath = /home/someone/data/run7.czi');
  const labels = ['c:1/2 z:1/2 - experiment-42', 'c:2/2 z:1/2 - experiment-42', 'c:1/2 z:2/2 - experiment-42', 'c:2/2 z:2/2 - experiment-42'].map(utf16);
  const ranges = Buffer.alloc(32); [0, 1000, 5, 2000].forEach((v, i) => ranges.writeDoubleBE(v, i * 8));
  const lut = (r, g, b) => { const t = Buffer.alloc(768); for (let i = 0; i < 256; i++) { t[i] = r * i; t[256 + i] = g * i; t[512 + i] = b * i; } return t; };
  const blocks = [['info', [info]], ['labl', labels], ['rang', [ranges]], ['luts', [lut(1, 0, 1), lut(0, 1, 0)]]];
  const be32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v); return b; };
  const header = Buffer.concat([Buffer.from('IJIJ'), ...blocks.map(([t, list]) => Buffer.concat([Buffer.from(t, 'latin1'), be32(list.length)]))]);
  // The IJ metadata header and types are written in the file's byte order: little-endian here, so reverse the words.
  const swapWords = (b) => { const c = Buffer.from(b); for (let i = 0; i < c.length; i += 4) c.subarray(i, i + 4).reverse(); return c; };
  const metaParts = [swapWords(header), ...blocks.flatMap(([, list]) => list)];
  const meta = Buffer.concat(metaParts), counts = Buffer.concat(metaParts.map(b => u32(b.length)));
  const pixels = Buffer.alloc(pages * W * H * 2); for (let i = 0; i < pages * W * H; i++) pixels.writeUInt16LE(100 * i + 7, i * 2);
  // layout: header | pixels | desc | meta | counts | IFDs
  const pixAt = 8, descAt = pixAt + pixels.length, metaAt = descAt + desc.length, countsAt = metaAt + meta.length + (meta.length % 2), ifdAt = countsAt + counts.length;
  const parts = [Buffer.from('II*\0'), u32(ifdAt), pixels, desc, meta, Buffer.alloc(meta.length % 2), counts];
  let at = ifdAt;
  for (let page = 0; page < pages; page++) {
    const entries = [[256, 3, 1, W], [257, 3, 1, H], [258, 3, 1, 16], [259, 3, 1, 1], [262, 3, 1, 1], [273, 4, 1, pixAt + page * W * H * 2], [277, 3, 1, 1], [278, 3, 1, H], [279, 4, 1, W * H * 2]];
    if (page === 0) entries.splice(4, 0, [270, 2, desc.length, descAt]), entries.push([50838, 4, metaParts.length, countsAt], [50839, 1, meta.length, metaAt]);
    entries.sort((a, b) => a[0] - b[0]);
    const size = 2 + entries.length * 12 + 4, next = page < pages - 1 ? at + size : 0;
    parts.push(u16(entries.length), ...entries.map(([tag, type, count, value]) => Buffer.concat([u16(tag), u16(type), u32(count), type === 3 && count === 1 ? Buffer.concat([u16(value), u16(0)]) : u32(value)])), u32(next));
    at += size;
  }
  return Buffer.concat(parts);
}

/** The IJ metadata of a TIFF's first page: [{ type, text? , bytes }] and the pixel bytes of every page. */
function readImageJ(buf) {
  const le = buf.toString('latin1', 0, 2) === 'II', r16 = (o) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o)), r32 = (o) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
  const pixels = []; let counts = null, data = null;
  for (let ifd = r32(4), page = 0; ifd; page++) {
    const n = r16(ifd); let off = 0, len = 0;
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12, tag = r16(e), count = r32(e + 4), v = r32(e + 8);
      if (tag === 273) off = v; if (tag === 279) len = v;
      if (page === 0 && tag === 50838) counts = { count, v };
      if (page === 0 && tag === 50839) data = { count, v };
    }
    pixels.push(buf.subarray(off, off + len));
    ifd = r32(ifd + 2 + n * 12);
  }
  const sizes = Array.from({ length: counts.count }, (_, i) => r32(counts.v + i * 4));
  const types = [];
  for (let h = data.v + 4, k = 1, off = data.v + sizes[0]; h < data.v + sizes[0]; h += 8) {
    const type = buf.toString('latin1', h, h + 4), word = le ? type.split('').reverse().join('') : type;
    for (let j = 0; j < r32(h + 4); j++, k++) { const bytes = buf.subarray(off, off + sizes[k]); off += sizes[k]; types.push({ type: word, bytes, text: word === 'labl' || word === 'info' ? (le ? bytes.toString('utf16le') : Buffer.from(bytes).swap16().toString('utf16le')) : null }); }
  }
  return { meta: types, pixels };
}

export async function runDocMediaRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const { encodeGIF } = await import(pathToFileURL(join(ROOT, 'scripts/doc-media/lib/gif.mjs')).href);
  const { decodePNG } = await import(pathToFileURL(join(ROOT, 'scripts/doc-media/lib/png.mjs')).href);
  const { sanitizeImageJ } = await import(pathToFileURL(join(ROOT, 'scripts/doc-media/lib/sanitize.mjs')).href);

  // ---- GIF: an interface-like picture (flat colours, text-like strokes), then a small change, then the same again ----
  const W = 120, H = 80, frame = () => new Uint8Array(W * H * 4);
  const f0 = frame();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = (y * W + x) * 4, side = x > 80, stroke = (x * 7 + y * 3) % 23 === 0;
    const c = stroke ? [30, 30, 40] : side ? [246, 244, 250] : [Math.round(x * 2.1), 60 + (y % 40), 200 - Math.round(x * 1.5)];
    f0[k] = c[0]; f0[k + 1] = c[1]; f0[k + 2] = c[2]; f0[k + 3] = 255;
  }
  const f1 = f0.slice();
  for (let y = 30; y < 38; y++) for (let x = 90; x < 101; x++) { const k = (y * W + x) * 4; f1[k] = 227; f1[k + 1] = 25; f1[k + 2] = 45; }
  const { buffer, frames } = encodeGIF([{ data: f0, delay: 500 }, { data: f1, delay: 80 }, { data: f1.slice(), delay: 120 }], W, H);
  const gif = decodeGIF(buffer);
  assert('A GIF89a of the recording\'s size that loops forever', gif.width === W && gif.height === H && gif.loop === 0);
  assert('Identical frames are merged into one longer frame', frames === 2 && gif.frames.length === 2 && gif.frames[1].delay === 200, `${gif.frames.length} frames, delays ${gif.frames.map(f => f.delay)}`);
  const f = gif.frames[1];
  assert('A later frame stores only the rectangle that changed, the rest transparent', f.x === 90 && f.y === 30 && f.w === 11 && f.h === 8 && f.transparent === 255, JSON.stringify({ x: f.x, y: f.y, w: f.w, h: f.h, t: f.transparent }));
  const worst = (pixels, src) => { let m = 0; for (let i = 0; i < src.length; i += 4) for (let c = 0; c < 3; c++) m = Math.max(m, Math.abs(pixels[i + c] - src[i + c])); return m; };
  const e0 = worst(gif.frames[0].pixels, f0), e1 = worst(gif.frames[1].pixels, f1);
  assert('Every pixel of every frame is the source\'s within the palette\'s precision', e0 <= 12 && e1 <= 12, `largest error ${e0}, ${e1}`);
  let exact = 0; for (let i = 0; i < f0.length; i += 4) if (f0[i] === 246 && f0[i + 1] === 244 && gif.frames[0].pixels[i] === 246 && gif.frames[0].pixels[i + 1] === 244 && gif.frames[0].pixels[i + 2] === 250) exact++;
  assert('A flat interface colour stays exactly itself', exact > 0, exact + ' pixels');
  // noise: the code table fills and is cleared many times
  const N = 300, noisy = new Uint8Array(N * N * 4);
  // noise drawn from 200 colours far apart: the palette holds them all, so the frame must come back exactly
  const colours = Array.from({ length: 200 }, (_, i) => [(i * 37) % 256 & 0xfc, (i * 91) % 256 & 0xfc, (i * 53 + 17) % 256 & 0xfc]);
  let s = 12345; for (let i = 0; i < noisy.length; i += 4) { s = (s * 1103515245 + 12345) >>> 0; const c = colours[(s >>> 8) % 200]; noisy[i] = c[0]; noisy[i + 1] = c[1]; noisy[i + 2] = c[2]; noisy[i + 3] = 255; }
  const big = decodeGIF(encodeGIF([{ data: noisy, delay: 100 }], N, N).buffer);
  assert('A large noisy frame (the LZW table filled and cleared many times) reads back exactly', big.frames.length === 1 && worst(big.frames[0].pixels, noisy) === 0, 'largest error ' + worst(big.frames[0].pixels, noisy));

  // ---- PNG reader ----
  const rgba = new Uint8Array(7 * 5 * 4).map((_, i) => (i * 37 + (i >> 2) * 11) & 255), rgb = new Uint8Array(7 * 5 * 3).map((_, i) => (i * 53) & 255);
  const a = decodePNG(makePNG(7, 5, rgba, [0, 1, 2, 3, 4])), b = decodePNG(makePNG(7, 5, rgb, [4, 3, 2, 1, 0]));
  assert('The PNG reader reads RGBA with every filter type', a.width === 7 && a.height === 5 && Buffer.compare(Buffer.from(a.data), Buffer.from(rgba)) === 0);
  let same = true; for (let i = 0; i < 35; i++) for (let c = 0; c < 3; c++) if (b.data[i * 4 + c] !== rgb[i * 3 + c] || b.data[i * 4 + 3] !== 255) same = false;
  assert('The PNG reader reads RGB as opaque RGBA', same);

  // ---- TIFF cleaner ----
  const dir = mkdtempSync(join(tmpdir(), 'fluoforge-doc-test-'));
  try {
    const source = join(dir, 'original.tif'), copy = join(dir, 'Clean.tif');
    writeFileSync(source, makeImageJTiff());
    const before = createHash('sha256').update(readFileSync(source)).digest('hex');
    const orig = readImageJ(readFileSync(source));
    assert('The test file holds the names to remove', orig.meta.some(m => m.type === 'info' && m.text.includes('secret')) && orig.meta.filter(m => m.type === 'labl').every(m => m.text.includes('experiment-42')));
    sanitizeImageJ(source, copy, ['Nuclei', 'Membrane']);
    const clean = readImageJ(readFileSync(copy)), raw = readFileSync(copy);
    assert('The original file is not written to', createHash('sha256').update(readFileSync(source)).digest('hex') === before);
    assert('Every page is labelled with its channel\'s new name', clean.meta.filter(m => m.type === 'labl').map(m => m.text).join() === 'Nuclei,Membrane,Nuclei,Membrane', clean.meta.filter(m => m.type === 'labl').map(m => m.text).join());
    assert('No "info" text is left, and no old name anywhere in the file', !clean.meta.some(m => m.type === 'info') && !raw.includes(Buffer.from('experiment-42', 'utf16le')) && !raw.includes(Buffer.from('secret', 'utf16le')),
      'an old name is still in the file');
    const keep = (m, t) => m.meta.filter(x => x.type === t).map(x => x.bytes.toString('hex')).join();
    assert('The display ranges and LUTs are kept exactly', keep(clean, 'rang') === keep(orig, 'rang') && keep(clean, 'luts') === keep(orig, 'luts') && keep(clean, 'luts').length > 0);
    assert('The pixels are byte for byte the original\'s, on every page', clean.pixels.length === 4 && clean.pixels.every((p, i) => Buffer.compare(p, orig.pixels[i]) === 0));
  } finally { rmSync(dir, { recursive: true, force: true }); }
  return checks;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { const checks = await runDocMediaRegressions(); console.log(`PASS ${checks.length} checks\n  ` + checks.join('\n  ')); }
  catch (error) { console.error('FAIL ' + error.message); process.exit(1); }
}
