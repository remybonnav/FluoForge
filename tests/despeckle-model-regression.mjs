// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* PI-T14: the despeckle filter (despeckle() in js/image/composite-core.js), in Node. It must be ImageJ's own
   Process ▸ Noise ▸ Despeckle (RankFilters' median of radius 1), not something like it:
   - it gives exactly what ImageJ 1.54p gave for the planes of tests/fixtures/despeckle-imagej.json, every
     value and every bit (8-bit, 16-bit and float; 1 × 1 to 40 × 30; speckles on edges and corners; float
     NaN at 5 % to 100 %, ±infinity, 0 and −0, ties), recorded with tests/fixtures/despeckle-imagej-recorder.java;
   - what that means, checked on its own: an isolated bright or dark pixel is removed and nothing else changes
     on a flat area or a ramp; thin lines go; a larger spot loses only its corners; integer planes get the
     median of the 3 × 3 square with the edge repeated; a float NaN pixel stays NaN;
   - the input plane is never changed, and the result has its type.
   Run alone: node tests/despeckle-model-regression.mjs
   To record ImageJ's output again: see tests/fixtures/despeckle-imagej-recorder.java (--write-inputs, --read-outputs). */
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE = join(ROOT, 'tests/fixtures/despeckle-imagej.json');
const TYPES = { uint8: [Uint8Array, 8], uint16: [Uint16Array, 16], float32: [Float32Array, 32] };
const decode = v => (v === 'NaN' ? NaN : v === 'Infinity' ? Infinity : v === '-Infinity' ? -Infinity : v === '-0' ? -0 : v);
const encode = v => (Number.isNaN(v) ? 'NaN' : v === Infinity ? 'Infinity' : v === -Infinity ? '-Infinity' : Object.is(v, -0) ? '-0' : v);

export async function runDespeckleModelRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const { despeckle } = await import(pathToFileURL(join(ROOT, 'js/image/composite-core.js')).href);
  const same = (a, b) => a.length === b.length && Array.prototype.every.call(a, (v, i) => Object.is(v, b[i]));
  const differences = (a, b) => { const at = []; for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) at.push(i); return at; };

  // ---- the same as ImageJ ----
  const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8'));
  const kinds = new Set();
  for (const c of fixture.cases) {
    const [Type] = TYPES[c.type], input = Type.from(c.input.map(decode)), expected = Type.from(c.imagej.map(decode));
    const got = despeckle(input, c.width, c.height), at = differences(got, expected);
    if (at.length) throw new Error(`${c.name}: ${at.length} of ${got.length} values differ from ImageJ ${fixture.imagej}, e.g. ` +
      at.slice(0, 3).map(i => `#${i}: in ${c.input[i]}, ImageJ ${c.imagej[i]}, here ${encode(got[i])}`).join('; '));
    kinds.add(c.type);
  }
  assert(`Exactly ImageJ ${fixture.imagej}'s Despeckle on its ${fixture.cases.length} recorded planes (${[...kinds].join(', ')}), every value and bit`,
    fixture.cases.length >= 16 && kinds.size === 3);
  const floats = fixture.cases.filter(c => c.type === 'float32').flatMap(c => c.input);
  assert('…including float NaN, ±infinity and −0', ['NaN', 'Infinity', '-Infinity', '-0'].every(v => floats.includes(v)));

  // ---- what it does ----
  const W = 40, H = 30;
  const ramp = new Uint16Array(W * H), flat = new Uint16Array(W * H).fill(800);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) ramp[y * W + x] = 1000 + 25 * x;
  assert('A flat area is unchanged', same(despeckle(flat, W, H), flat));
  assert('A ramp is unchanged, edges and corners included', same(despeckle(ramp, W, H), ramp));
  const speckled = ramp.slice(), spots = [[5, 5, 65535], [20, 12, 0], [33, 25, 60000], [1, 17, 50000], [26, H - 2, 1]];
  for (const [x, y, v] of spots) speckled[y * W + x] = v;
  const cleaned = despeckle(speckled, W, H);
  assert('Isolated bright and dark pixels are removed: the ramp comes back exactly', same(cleaned, ramp), differences(cleaned, ramp).slice(0, 5).join());
  assert('…and only the speckles differ from the raw plane', same(differences(cleaned, speckled).sort((a, b) => a - b), spots.map(([x, y]) => y * W + x).sort((a, b) => a - b)));
  const edged = flat.slice();
  for (const [x, y, v] of [[0, 0, 65535], [W - 1, H - 1, 0], [0, 17, 50000], [26, H - 1, 1], [W - 1, 3, 9000]]) edged[y * W + x] = v;
  assert('Speckles on an edge and in a corner are removed from a flat area (the edge pixel is repeated, as in ImageJ)', same(despeckle(edged, W, H), flat));
  const line = flat.slice(); for (let x = 0; x < W; x++) line[10 * W + x] = 4000;
  assert('A line one pixel wide is removed (3 of the 9 values)', same(despeckle(line, W, H), flat));
  const block = flat.slice(); for (let y = 10; y < 15; y++) for (let x = 10; x < 15; x++) block[y * W + x] = 4000;
  assert('A 5 × 5 square is kept but for its 4 corner pixels (4 of 9 values there)',
    same(differences(despeckle(block, W, H), block), [[10, 10], [14, 10], [10, 14], [14, 14]].map(([x, y]) => y * W + x)));
  // Integers: the median of the 3 × 3 square, the edge repeated (radius 1 in ImageJ includes the diagonals).
  let seed = 12345;
  const random = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
  for (const [Type, top] of [[Uint8Array, 256], [Uint16Array, 65536]]) {
    const w = 23, h = 13, plane = Type.from({ length: w * h }, () => Math.floor(random() * top)), got = despeckle(plane, w, h);
    const ok = Array.from(got).every((v, i) => {
      const x = i % w, y = (i - x) / w, values = [];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) values.push(plane[Math.min(h - 1, Math.max(0, y + dy)) * w + Math.min(w - 1, Math.max(0, x + dx))]);
      return v === values.sort((a, b) => a - b)[4];
    });
    assert(`${Type === Uint8Array ? '8' : '16'}-bit: the median of the 3 × 3 square with the edge repeated`, ok);
  }
  const f = new Float32Array(25).fill(1.5); f[12] = NaN;
  assert('Float: a NaN pixel stays NaN, and its neighbours leave it out of their median (as ImageJ)', Number.isNaN(despeckle(f, 5, 5)[12]) && despeckle(f, 5, 5).every((v, i) => i === 12 || v === 1.5));
  const spike = new Float64Array(25).fill(-2.25); spike[12] = 1e30;
  assert('Float: a speckle is removed (64-bit float too)', despeckle(spike, 5, 5).every(v => v === -2.25) && despeckle(spike, 5, 5) instanceof Float64Array);

  // ---- the input and the type ----
  const before = speckled.slice();
  despeckle(speckled, W, H);
  assert('The input plane is never changed', same(speckled, before));
  assert('The result has the input\'s type and size', despeckle(speckled, W, H) instanceof Uint16Array && despeckle(new Uint8Array(6), 3, 2) instanceof Uint8Array &&
    despeckle(new Float32Array(6), 3, 2) instanceof Float32Array && despeckle(speckled, W, H).length === speckled.length);
  assert('The result is a new array, also when nothing changes', despeckle(flat, W, H) !== flat && despeckle(flat, W, H).buffer !== flat.buffer);
  return checks;
}

/** --write-inputs <dir>: the fixture's planes as <name>.in for the recorder. --read-outputs <dir>: its <name>.out back into the fixture. */
function recorderFiles(mode, dir) {
  const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8'));
  if (mode === '--write-inputs') mkdirSync(dir, { recursive: true });
  for (const c of fixture.cases) {
    const [, bits] = TYPES[c.type], n = c.width * c.height;
    if (mode === '--write-inputs') {
      const b = Buffer.alloc(12 + n * bits / 8); b.writeInt32LE(bits, 0); b.writeInt32LE(c.width, 4); b.writeInt32LE(c.height, 8);
      c.input.map(decode).forEach((v, i) => { if (bits === 8) b.writeUInt8(v, 12 + i); else if (bits === 16) b.writeUInt16LE(v, 12 + 2 * i); else b.writeFloatLE(v, 12 + 4 * i); });
      writeFileSync(join(dir, c.name + '.in'), b);
    } else {
      const b = readFileSync(join(dir, c.name + '.out'));
      c.imagej = Array.from({ length: n }, (_, i) => encode(bits === 8 ? b.readUInt8(12 + i) : bits === 16 ? b.readUInt16LE(12 + 2 * i) : b.readFloatLE(12 + 4 * i)));
    }
  }
  if (mode === '--read-outputs') writeFileSync(FIXTURE, JSON.stringify(fixture) + '\n');
  console.log(`${mode === '--write-inputs' ? 'Wrote' : 'Read'} ${fixture.cases.length} planes ${mode === '--write-inputs' ? 'to' : 'from'} ${dir}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mode = process.argv[2];
  if (mode === '--write-inputs' || mode === '--read-outputs') recorderFiles(mode, process.argv[3]);
  else {
    try { const checks = await runDespeckleModelRegressions(); console.log(`PASS despeckle-model-regression: ${checks.length} checks`); }
    catch (error) { console.error('FAIL ' + error.message); process.exit(1); }
  }
}
