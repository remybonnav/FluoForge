// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* Makes the bundled sample image, assets/sample/fluoforge-sample-cells.tif (P4-T3: "Open sample figure").
   Every pixel is computed here from formulas and a fixed seed: no microscope image is used, so the file is
   part of FluoForge and under its licence. Run `npm run make-sample`; the output is the same on every run.

   The file is an ImageJ-style TIFF: 3 channels of 12-bit data in 16-bit, deflate with horizontal differencing, little-endian,
   a pixel size of 0.2 µm (XResolution with unit=micron), and the IJMetadata tags with the channel names,
   their display ranges and their colours (blue nuclei, green filaments, magenta spots). */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sample', 'fluoforge-sample-cells.tif');
const W = 384, H = 288, UM_PER_PX = 0.2;
const NAMES = ['Nuclei', 'Actin', 'Spots'];
const COLOURS = [[0, 0, 1], [0, 1, 0], [1, 0, 1]];
const RANGES = [[15, 2150], [25, 3000], [15, 1500]]; // 12-bit data, as from many microscope cameras

/** A small seeded generator (mulberry32), so the image is the same on every run. */
function random(seed) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function makeChannels() {
  const rnd = random(20261202);
  const cells = [];
  for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 4; gx++) {
    cells.push({ x: 52 + gx * 94 + (rnd() - 0.5) * 30, y: 52 + gy * 92 + (rnd() - 0.5) * 30, r: 17 + rnd() * 8, e: 0.75 + rnd() * 0.4, a: rnd() * Math.PI,
      fibres: Array.from({ length: 5 }, () => ({ a: rnd() * Math.PI, phase: rnd() * 6.28 })),
      spots: Array.from({ length: 9 }, () => ({ a: rnd() * 6.28, d: 1.3 + rnd() * 1.4, s: 1.4 + rnd() * 1.2, v: 0.6 + rnd() * 0.4 })) });
  }
  const [nuclei, actin, spots] = [0, 1, 2].map(() => new Float64Array(W * H));
  for (const c of cells) {
    const ca = Math.cos(c.a), sa = Math.sin(c.a), reach = c.r * 3.4;
    for (let y = Math.max(0, Math.floor(c.y - reach)); y < Math.min(H, Math.ceil(c.y + reach)); y++) {
      for (let x = Math.max(0, Math.floor(c.x - reach)); x < Math.min(W, Math.ceil(c.x + reach)); x++) {
        const dx = x - c.x, dy = y - c.y, u = (dx * ca + dy * sa) / c.e, v = dx * -sa + dy * ca, d = Math.hypot(u, v) / c.r, k = y * W + x;
        // A nucleus: a soft-edged ellipse with some texture.
        nuclei[k] += 34000 / (1 + Math.exp((d - 1) * 9)) * (0.85 + 0.15 * Math.sin(x * 0.7 + y * 0.45) * Math.cos(y * 0.6 - x * 0.2));
        // The cell around it: filaments in a few directions, brighter at the cell edge.
        const cell = 1 / (1 + Math.exp((d - 2.9) * 4)), edge = Math.exp(-((d - 2.6) ** 2) / 0.12);
        let fibre = 0;
        for (const f of c.fibres) fibre += Math.max(0, Math.cos((dx * Math.cos(f.a) + dy * Math.sin(f.a)) * 0.55 + f.phase)) ** 12;
        actin[k] += cell * (d > 0.9 ? 1 : 0.35) * (4000 + 9000 * fibre) + 16000 * edge * cell;
      }
    }
    // Spots around the nucleus.
    for (const s of c.spots) {
      const sx = c.x + Math.cos(s.a) * s.d * c.r, sy = c.y + Math.sin(s.a) * s.d * c.r;
      for (let y = Math.max(0, Math.floor(sy - 8)); y < Math.min(H, Math.ceil(sy + 8)); y++) {
        for (let x = Math.max(0, Math.floor(sx - 8)); x < Math.min(W, Math.ceil(sx + 8)); x++) {
          spots[y * W + x] += 30000 * s.v * Math.exp(-((x - sx) ** 2 + (y - sy) ** 2) / (2 * s.s * s.s));
        }
      }
    }
  }
  // Background and noise.
  const noise = random(7);
  return [nuclei, actin, spots].map((plane, i) => Uint16Array.from(plane, value =>
    Math.max(0, Math.min(4095, Math.round((value + [500, 650, 450][i]) / 16 + (noise() + noise() + noise() - 1.5) * 6)))));
}

/** "IJIJ" metadata (tags 50838, 50839): the channel names, display ranges and colours, little-endian like the file. */
function ijMetadata() {
  const utf16 = text => { const b = Buffer.alloc(text.length * 2); for (let i = 0; i < text.length; i++) b.writeUInt16LE(text.charCodeAt(i), i * 2); return b; };
  const ranges = Buffer.alloc(RANGES.length * 16);
  RANGES.forEach(([min, max], i) => { ranges.writeDoubleLE(min, i * 16); ranges.writeDoubleLE(max, i * 16 + 8); });
  const luts = COLOURS.map(rgb => { const b = Buffer.alloc(768); rgb.forEach((on, c) => { for (let i = 0; i < 256; i++) b[c * 256 + i] = on ? i : 0; }); return b; });
  const blocks = [['labl', NAMES.map(utf16)], ['rang', [ranges]], ['luts', luts]];
  const header = Buffer.alloc(4 + blocks.length * 8);
  header.write('IJIJ', 0, 'latin1');
  blocks.forEach(([type, parts], i) => { header.write(type, 4 + i * 8, 'latin1'); header.writeInt32LE(parts.length, 8 + i * 8); });
  const parts = blocks.flatMap(([, list]) => list);
  return { data: Buffer.concat([header, ...parts]), counts: [header.length, ...parts.map(p => p.length)] };
}

/** The TIFF: one deflate strip per channel; the description and the IJMetadata on the first page. */
function tiff(planes) {
  const description = Buffer.from(`ImageJ=1.54p\nimages=${planes.length}\nchannels=${planes.length}\nmode=composite\nunit=micron\nmin=0.0\nmax=3000.0\n\0`, 'latin1');
  const meta = ijMetadata(), counts = Buffer.alloc(meta.counts.length * 4);
  meta.counts.forEach((n, i) => counts.writeUInt32LE(n, i * 4));
  const resolution = Buffer.alloc(8); resolution.writeUInt32LE(Math.round(1e6 / UM_PER_PX), 0); resolution.writeUInt32LE(1e6, 4);
  // Horizontal differencing (Predictor 2) before deflate: smooth 16-bit planes shrink about threefold.
  const strips = planes.map(p => {
    const diff = Uint16Array.from(p, (v, k) => (k % W ? v - p[k - 1] : v) & 0xffff);
    return deflateSync(Buffer.from(diff.buffer), { level: 9 });
  });
  const chunks = [], align = n => n + (n & 1);
  let offset = 8;
  const put = buffer => { const at = offset; chunks.push([at, buffer]); offset = align(offset + buffer.length); return at; };
  const shared = { description: put(description), resolution: put(resolution), counts: put(counts), meta: put(meta.data) };
  const pages = strips.map((strip, i) => {
    const tags = [[256, 4, 1, W], [257, 4, 1, H], [258, 3, 1, 16], [259, 3, 1, 8], [262, 3, 1, 1], [270, 2, description.length, shared.description],
      [273, 4, 1, null], [277, 3, 1, 1], [278, 4, 1, H], [279, 4, 1, strip.length], [282, 5, 1, shared.resolution], [283, 5, 1, shared.resolution], [296, 3, 1, 1], [317, 3, 1, 2]];
    if (i === 0) tags.push([50838, 4, meta.counts.length, shared.counts], [50839, 1, meta.data.length, shared.meta]);
    if (i > 0) tags.splice(5, 1); // the description and the metadata once, as ImageJ writes them
    return { tags, data: put(strip) };
  });
  const ifds = pages.map(page => { const at = offset; offset = align(offset + 2 + page.tags.length * 12 + 4); return at; });
  const out = Buffer.alloc(offset);
  out.write('II', 0, 'latin1'); out.writeUInt16LE(42, 2); out.writeUInt32LE(ifds[0], 4);
  for (const [at, buffer] of chunks) buffer.copy(out, at);
  pages.forEach((page, i) => {
    let p = ifds[i];
    out.writeUInt16LE(page.tags.length, p); p += 2;
    for (const [id, type, count, value] of page.tags) {
      out.writeUInt16LE(id, p); out.writeUInt16LE(type, p + 2); out.writeUInt32LE(count, p + 4);
      if (type === 3 && count === 1) out.writeUInt16LE(value, p + 8); else out.writeUInt32LE(value ?? page.data, p + 8);
      p += 12;
    }
    out.writeUInt32LE(i + 1 < pages.length ? ifds[i + 1] : 0, p);
  });
  return out;
}

mkdirSync(dirname(OUT), { recursive: true });
const file = tiff(makeChannels());
writeFileSync(OUT, file);
console.log(`${OUT}: ${W} x ${H}, ${NAMES.length} channels, ${file.length} bytes`);
