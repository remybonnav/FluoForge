// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* Makes the pictures of docs/MANUAL.md from the real app: annotated screenshots and short recordings (GIF).

     npm run doc-media -- --images=<folder> [--only=scene,scene] [--out=docs/images]

   <folder> holds the example images the manual shows (they are not part of the repository):
     4channels_zstack1_.tif, 4channels_zstack2.tif  two 4-channel Z stacks (ImageJ hyperstacks, calibrated)
     other4channels.tif                             a 4-channel image
     short_timelapse_singleChannel.tif              a single-channel time series
   They are opened as cleaned copies in a temporary folder (lib/sanitize.mjs), under the plain names below and with
   neutral channel names, so no local file name, experiment name or acquisition metadata shows in a picture.
   Each scene in scenes/ makes the pictures of one part of the manual; --only runs some of them. Development tool only. */
import { mkdirSync, mkdtempSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Studio } from './lib/studio.mjs';
import { sanitizeImageJ } from './lib/sanitize.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
if (!args.images) { console.error('Give the folder of example images: --images=<folder>'); process.exit(2); }

export const DATA = {
  stackA: ['4channels_zstack1_.tif', 'Stack A.tif', ['Nuclei', 'Marker 1', 'Membrane', 'Marker 2']],
  stackB: ['4channels_zstack2.tif', 'Stack B.tif', ['Nuclei', 'Marker 1', 'Membrane', 'Marker 2']],
  cells: ['other4channels.tif', 'Tissue.tif', ['Marker 1', 'Marker 2', 'Marker 3', 'Marker 4']],
  movie: ['short_timelapse_singleChannel.tif', 'Time-lapse.tif', ['Signal']],
};

const work = mkdtempSync(join(tmpdir(), 'fluoforge-doc-'));
const files = {};
for (const [key, [source, shown, channels]] of Object.entries(DATA)) {
  const from = resolve(args.images, source);
  if (!existsSync(from)) { console.error('Missing ' + from); process.exit(2); }
  let made = null; // copied on first use only: the time-lapse is large
  Object.defineProperty(files, key, { enumerable: true, get: () => made || (sanitizeImageJ(from, join(work, shown), channels), made = join(work, shown)) });
}

const out = resolve(ROOT, args.out || 'docs/images');
mkdirSync(out, { recursive: true });
const sceneDir = join(dirname(fileURLToPath(import.meta.url)), 'scenes');
const only = args.only ? String(args.only).split(',') : null;
const scenes = readdirSync(sceneDir).filter(f => f.endsWith('.mjs')).sort().map(f => f.replace(/\.mjs$/, '')).filter(n => !only || only.includes(n) || only.includes(n.replace(/^\d+-/, '')));

const studio = new Studio({ root: ROOT, out });
let failed = 0;
try {
  await studio.start();
  for (const name of scenes) {
    console.log(name);
    const t0 = Date.now();
    try { const scene = await import(pathToFileURL(join(sceneDir, name + '.mjs')).href); await scene.default(studio, files); }
    catch (e) { failed++; console.error(`  FAILED: ${e.stack || e.message}`); }
    console.log(`  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  }
} finally { await studio.stop(); rmSync(work, { recursive: true, force: true }); }
console.log(`${studio.made.length} pictures written to ${out}${failed ? `, ${failed} scene(s) failed` : ''}`);
process.exit(failed ? 1 : 0);
