#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* FluoForge from the command line (P5-T12), for coding agents and scripts on a development machine (docs/AGENTS.md).

     node tools/fluoforge-cli.mjs figure.json [--out <dir>] [--browser chromium|firefox] [--summary]
     node tools/fluoforge-cli.mjs --commands
     node tools/fluoforge-cli.mjs --help

   It serves this copy of FluoForge on 127.0.0.1 only (a random port, to its own browser), opens it in a headless
   browser (Playwright, a development dependency of the repository), runs the figure script's steps through the
   automation API (window.FluoForge, js/core/automation.js) and writes the exports it asks for. It reads only the
   script and the files its steps name (paths relative to the current directory), writes only inside --out (by
   default the current directory), and sends nothing anywhere. The app itself stays a static page.

   A figure script: { "fluoforge": 1, "steps": [ { "do": "<call>", ...its arguments, "as": "<name>" }, … ] }.
   "@name" (or "@name.panels.0", "@name.panels.-1" for the last) stands for what a named step gave.
   On success it prints a JSON report ({ ok: true, files, steps }) and exits 0; on an error, the step and the reason
   on stderr, { ok: false, step, error } on stdout, and exit code 1. */
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, dirname, basename, resolve, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** What the app loads, the files its offline copy keeps (PRECACHE_FILES and PRECACHE_DIRS of scripts/release.mjs). */
const PUBLISHED_FILES = ['index.html', 'style.css', 'manifest.webmanifest', 'LICENSE', 'COMMERCIAL-LICENSE.md', 'THIRD-PARTY-NOTICES.md'];
const PUBLISHED_DIRS = ['js', 'assets', 'presets', 'tools'];
const USAGE = `Usage:
  node tools/fluoforge-cli.mjs <figure.json> [--out <dir>] [--browser chromium|firefox] [--summary]
  node tools/fluoforge-cli.mjs --commands     list the commands run() takes, as JSON
  node tools/fluoforge-cli.mjs --help
See docs/AGENTS.md for the figure script and the API.`;
/** The calls a step may make, and the API call each one is. */
export const STEPS = ['newFigure', 'importFile', 'select', 'set', 'setChannel', 'quickFigure', 'scaleBar', 'letters', 'run', 'export', 'save', 'summary'];

class CliError extends Error {}
const fail = message => { throw new CliError(message); };

function parseArgs(argv) {
  const out = { script: null, out: null, browser: 'chromium', summary: false, commands: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], value = () => { const [, inline] = a.split(/=(.*)/s); if (inline !== undefined) return inline; if (i + 1 >= argv.length) fail(`${a} needs a value.`); return argv[++i]; };
    if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--commands') out.commands = true;
    else if (a === '--summary') out.summary = true;
    else if (a.startsWith('--out')) out.out = value();
    else if (a.startsWith('--browser')) out.browser = value();
    else if (a.startsWith('-')) fail(`Unknown option ${a}.\n${USAGE}`);
    else if (!out.script) out.script = a;
    else fail(`Only one figure script at a time (got ${out.script} and ${a}).`);
  }
  if (!['chromium', 'firefox'].includes(out.browser)) fail(`--browser is chromium or firefox, not ${out.browser}.`);
  return out;
}

// ---- the app, served to the headless browser only ----
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.tif': 'image/tiff', '.wasm': 'application/wasm', '.md': 'text/plain' };
export function serveApp() {
  const server = createServer(async (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
      const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname), file = resolve(APP, '.' + (path === '/' ? '/index.html' : path));
      // Only what the app itself publishes (as its offline copy, scripts/release.mjs): never the rest of the folder.
      const inside = relative(APP, file).split(sep);
      if (inside[0] === '..' || isAbsolute(relative(APP, file)) || !(PUBLISHED_FILES.includes(inside.join('/')) || (inside.length > 1 && PUBLISHED_DIRS.includes(inside[0]))) ||
        inside.some(part => part.startsWith('.'))) { res.writeHead(404); res.end(); return; }
      if (!(await stat(file)).isFile()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : await readFile(file));
    } catch { res.writeHead(404); res.end(); }
  });
  return new Promise((ok, ko) => { server.on('error', ko); server.listen(0, '127.0.0.1', () => ok(server)); });
}

async function openApp(browserName) {
  // The repository's Playwright browsers (npm install puts them in node_modules when PLAYWRIGHT_BROWSERS_PATH=0).
  if (process.env.PLAYWRIGHT_BROWSERS_PATH == null && existsSync(join(APP, 'node_modules', 'playwright-core', '.local-browsers'))) process.env.PLAYWRIGHT_BROWSERS_PATH = '0';
  let playwright;
  try { playwright = await import('playwright'); } catch { fail('Playwright is missing: run npm install in the FluoForge folder (it is a development dependency).'); }
  const server = await serveApp(), browser = await playwright[browserName].launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  page.on('dialog', dialog => dialog.accept()); // the memory warning of a very large stack: open it, as an agent asked
  // ?test=cli: no service worker and a storage of its own (the app's test pages), so nothing is kept between runs.
  await page.goto(`http://127.0.0.1:${server.address().port}/?test=cli`);
  await page.waitForFunction(() => window.FluoForge && document.getElementById('app-version')?.textContent, null, { timeout: 60000 });
  const close = async () => { await browser.close(); await new Promise(r => server.close(r)); };
  return { page, problems, close };
}

/** A call in the page: FluoForge[name](...args), its error as a CliError with the API's message. */
async function call(page, name, args) {
  const result = await page.evaluate(async ([name, args]) => {
    try { return { ok: true, value: await window.FluoForge[name](...args) }; }
    catch (error) { return { ok: false, error: error && error.message ? error.message : String(error) }; }
  }, [name, args]);
  if (!result.ok) fail(result.error);
  return result.value;
}

// ---- the figure script ----
function refer(value, names) {
  if (typeof value === 'string' && value.startsWith('@')) {
    const [name, ...path] = value.slice(1).split('.');
    if (!(name in names)) fail(`"${value}": no earlier step is named "${name}" (give a step "as": "${name}").`);
    let v = names[name];
    for (const key of path) {
      const list = Array.isArray(v), index = list && /^-?\d+$/.test(key) ? (Number(key) < 0 ? v.length + Number(key) : Number(key)) : key;
      if (v == null || !(index in Object(v))) fail(`"${value}": "${name}" has no ${key}.`);
      v = v[index];
    }
    return v;
  }
  if (Array.isArray(value)) return value.map(v => refer(v, names));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, refer(v, names)]));
  return value;
}
/** A written file's path as the report shows it: from the current folder, or whole when it is outside it. */
const shown = path => { const r = relative(process.cwd(), path); return r && !r.startsWith('..') && !isAbsolute(r) ? r : path; };
/** A path for a file the script writes: inside the output folder, never above it. */
function outputPath(outDir, name) {
  if (typeof name !== 'string' || !name || isAbsolute(name) || name.split(/[\\/]/).includes('..')) fail(`"${name}" is not a file name inside the output folder (no absolute path, no "..").`);
  return join(outDir, name);
}

async function runStep(page, step, names, outDir, written) {
  const { do: what, as, ...args } = step;
  const a = refer(args, names);
  switch (what) {
    case 'newFigure': return call(page, 'newFigure', [a]);
    case 'importFile': {
      if (typeof a.file !== 'string') fail('importFile needs "file": the path of the file to import.');
      let bytes;
      try { bytes = await readFile(a.file); } catch (error) { fail(`Cannot read ${a.file}: ${error.code === 'ENOENT' ? 'there is no such file' : error.message}.`); }
      const added = await call(page, 'importFile', [bytes.toString('base64'), a.name || basename(a.file)]);
      return added.length === 1 ? added[0].id : added.map(o => o.id);
    }
    case 'select': return call(page, 'select', [a.ids ?? []]);
    case 'set': { const { id, ...props } = a; return (await call(page, 'set', [id, props])).id; }
    case 'setChannel': { const { id, channel, ...props } = a; return (await call(page, 'setChannel', [id, channel, props])).id; }
    case 'quickFigure': { const { images, ...options } = a; return call(page, 'quickFigure', [images, options]); }
    case 'scaleBar': return (await call(page, 'scaleBar', [a])).id;
    case 'letters': return (await call(page, 'letters', [a.panels, a.style || {}])).map(l => l.id);
    case 'run': return call(page, 'run', [a.command]);
    case 'export': case 'save': {
      const { to, ...options } = a;
      const files = what === 'export' ? await call(page, 'export', [{ ...options, encoding: 'base64' }]) : [await call(page, 'save', [{ ...options, encoding: 'base64' }])];
      if (to && files.length > 1) fail(`"to" names one file, but this export makes ${files.length} (one per page): leave "to" out to use their own names.`);
      const paths = [];
      for (const file of files) {
        const path = outputPath(outDir, to || file.name);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, Buffer.from(file.base64, 'base64'));
        paths.push(path); written.push(path);
      }
      return paths.map(shown);
    }
    case 'summary': {
      const summary = await call(page, 'summary', []);
      if (a.to) { const path = outputPath(outDir, a.to); await mkdir(dirname(path), { recursive: true }); await writeFile(path, JSON.stringify(summary, null, 2) + '\n'); written.push(path); }
      return summary;
    }
    default: fail(`Unknown step "${what}". A step does one of: ${STEPS.join(', ')}.`);
  }
}

/** Runs a figure script (already parsed). Returns { ok, files, steps, summary? }. */
export async function runScript(script, { out = '.', browser = 'chromium', summary = false } = {}) {
  if (!script || typeof script !== 'object' || !Array.isArray(script.steps)) fail('A figure script is { "fluoforge": 1, "steps": [ … ] }.');
  if (script.fluoforge !== 1) fail('This figure script is for another version of the format: "fluoforge" must be 1.');
  script.steps.forEach((s, i) => { if (!s || typeof s !== 'object' || typeof s.do !== 'string') fail(`Step ${i + 1} has no "do".`); });
  const outDir = resolve(out), app = await openApp(browser), names = {}, steps = [], written = [];
  try {
    for (const [i, step] of script.steps.entries()) {
      let result;
      try { result = await runStep(app.page, step, names, outDir, written); }
      catch (error) { if (error instanceof CliError) error.message = `Step ${i + 1} (${step.do}): ${error.message}`; throw error; }
      if (app.problems.length) fail(`Step ${i + 1} (${step.do}): the page reported an error: ${app.problems.join(' ')}`);
      if (step.as) names[step.as] = result;
      steps.push({ step: i + 1, do: step.do, ...(step.as ? { as: step.as } : {}), result: step.do === 'summary' ? '(summary)' : result });
    }
    const report = { ok: true, files: written.map(shown), steps };
    if (summary) report.summary = await call(app.page, 'summary', []);
    return report;
  } finally { await app.close(); }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || (!args.script && !args.commands)) { console.log(USAGE); return args.help ? 0 : 1; }
  if (args.commands) {
    const app = await openApp(args.browser);
    try { console.log(JSON.stringify(await call(app.page, 'commands', []), null, 2)); } finally { await app.close(); }
    return 0;
  }
  let script;
  try { script = JSON.parse(await readFile(args.script, 'utf8')); }
  catch (error) { fail(error.code === 'ENOENT' ? `There is no figure script ${args.script}.` : `${args.script} is not valid JSON: ${error.message}`); }
  console.log(JSON.stringify(await runScript(script, args), null, 2));
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(code => { process.exitCode = code; }, error => {
    const message = error instanceof CliError ? error.message : (error && error.stack) || String(error);
    console.error('fluoforge-cli: ' + message);
    console.log(JSON.stringify({ ok: false, error: error.message || String(error) }, null, 2));
    process.exitCode = 1;
  });
}
