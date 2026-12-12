// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* Headless test runner (`npm test`).
   1. In Node: checks that the version is the same everywhere and tests the release script and the
      docs' links (tests/release-regression.mjs); tests the project format migrations, the fixture
      library and the format lock (tests/migrations-regression.mjs).
   2. Generates the test images (tests/generate-fixtures.mjs).
   3. Serves the repository on a local port.
   4. Runs every suite of tests/browser-regression.html in Chromium and Firefox, with every
      request to another origin blocked and reported.
   5. In Chromium, reopens tests/fixtures/reference.mfcproj.zip and compares its SVG, TIFF and
      PDF exports with the stored references (tests/reference-check.js).
   6. In Chromium and Firefox, the installable, offline app (tests/offline-install.mjs, P4-T6): after one
      visit it starts with the server stopped, opens a .fluoforge file passed by the operating system,
      and offers "Update available, reload" when a new version is deployed.
   7. In Chromium and Firefox, the system's settings on first run (tests/system-preferences.mjs, P4-T7): its light or
      dark setting picks the theme until one is chosen, and its reduced-motion setting stops the animations.
   8. In Chromium and Firefox, a tablet (tests/tablet.mjs, P4-T8): fingers pinch to zoom and scroll, one finger or a
      pen works as the mouse, the Inspector is a drawer below 1100 px, and a phone gets the warning.
   9. In Chromium and Firefox, the tool rail's figure commands (tests/rail-commands.mjs, P5-T6), with the real mouse
      and keyboard: Grid, Quick figure and Series montage do what their menu items do; the Scale bar, Shape and
      Annotate icons (P5-T5).
  10. In Chromium and Firefox, Copy and Paste in the right-click menu (tests/context-copy-paste.mjs, P5-T7), with the
      real mouse and keyboard: pasted at the point right-clicked, on the same page and another; the keyboard path; the
      browser's clipboard; an older customised menu.
   Exits non-zero on any failure.

   Options: --browser=chromium|firefox   --suite=<name>   --skip-reference   --reference-only
            --make-reference   rewrite tests/fixtures/reference.* (only for an intended export change)
            --make-report      rewrite tests/fixtures/reference-report.* (only for an intended report change)
            --suite=offline-install, --suite=system-preferences, --suite=tablet, --suite=rail-commands, --suite=context-copy-paste, --suite=freehand, --suite=ortho or --suite=cli
            runs only step 6, 7, 8, 9 or 10 */
import { createServer } from 'node:http';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, normalize, extname, sep } from 'node:path';
import { chromium, firefox } from 'playwright';
import { generateFixtures } from './generate-fixtures.mjs';
import { runReleaseRegressions } from './release-regression.mjs';
import { runMigrationRegressions } from './migrations-regression.mjs';
import { runGridModelRegressions } from './grid-model-regression.mjs';
import { runLettersModelRegressions } from './letters-model-regression.mjs';
import { runJournalPresetsRegressions } from './journal-presets-regression.mjs';
import { runTemplatesModelRegressions } from './templates-model-regression.mjs';
import { runGuidesModelRegressions } from './guides-model-regression.mjs';
import { runAnnotateModelRegressions } from './annotate-model-regression.mjs';
import { runSeriesModelRegressions } from './series-model-regression.mjs';
import { runSideLabelsModelRegressions } from './side-labels-model-regression.mjs';
import { runDespeckleModelRegressions } from './despeckle-model-regression.mjs';
import { runPasteModelRegressions } from './paste-model-regression.mjs';
import { runVolumeRenderRegressions } from './volume-render-regression.mjs';
import { runChannelNameRegressions } from './channel-name-regression.mjs';
import { runCalibrationModelRegressions } from './calibration-model-regression.mjs';
import { runVectorModelRegressions } from './vector-model-regression.mjs';
import { runPdfVectorModelRegressions } from './pdf-vector-model-regression.mjs';
import { runMetafileRegressions } from './metafile-regression.mjs';
import { runPostscriptRegressions } from './postscript-regression.mjs';
import { runSmoothPathModelRegressions } from './smooth-path-model-regression.mjs';
import { runOrthoModelRegressions } from './ortho-model-regression.mjs';
import { runView3DHelpersModelRegressions } from './view3d-helpers-model-regression.mjs';
import { runUnitsMmModelRegressions } from './units-mm-model-regression.mjs';
import { runDocMediaRegressions } from './doc-media-regression.mjs';
import { runOfflineInstall } from './offline-install.mjs';
import { runSystemPreferences } from './system-preferences.mjs';
import { runTablet } from './tablet.mjs';
import { runRailCommands } from './rail-commands.mjs';
import { runContextCopyPaste } from './context-copy-paste.mjs';
import { runFreehand } from './freehand.mjs';
import { runOrtho } from './ortho.mjs';
import { runCli } from './cli.mjs';
import { check as checkVersion, describeMismatch } from '../scripts/release.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const SUITE_TIMEOUT = 240_000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json', '.ttf': 'font/ttf', '.tif': 'image/tiff', '.zip': 'application/zip', '.pdf': 'application/pdf', '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };

/* The offline step stops answering (offline) or serves another sw.js (a new deployment) through this. */
const serverControl = { offline: false, overrides: new Map() };

function startServer() {
  const server = createServer(async (req, res) => {
    try {
      if (serverControl.offline) { req.socket.destroy(); return; }
      let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (serverControl.overrides.has(path)) {
        res.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        res.end(serverControl.overrides.get(path)); return;
      }
      if (path.endsWith('/')) path += 'index.html';
      const file = normalize(join(ROOT, path));
      if (!file.startsWith(ROOT + sep) || file.includes(sep + '.git' + sep)) { res.writeHead(403).end(); return; }
      if (!(await stat(file)).isFile()) throw new Error('not a file');
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(await readFile(file));
    } catch { res.writeHead(404).end('Not found'); }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function openPage(browser, origin, url, log) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const page = await context.newPage();
  await context.route('**/*', route => {
    const target = route.request().url();
    if (target.startsWith(origin) || /^(data|blob):/.test(target)) return route.continue();
    log.external.push(target); return route.abort('internetdisconnected');
  });
  page.on('pageerror', error => log.errors.push('page error: ' + error.message));
  page.on('console', message => { if (message.type() === 'error') log.errors.push('console error: ' + message.text().slice(0, 300)); });
  await page.goto(origin + url);
  return { context, page };
}

/** Load tests/<file> into the app iframe or page, the way browser-regression.html does. */
async function injectScripts(page, files) {
  for (const src of files) await page.evaluate(src => new Promise((resolve, reject) => {
    const s = document.createElement('script'); s.src = src + '?run=' + Date.now(); s.onload = resolve; s.onerror = () => reject(new Error('Cannot load ' + src));
    document.head.append(s);
  }), src);
}

async function runSuites(browserType, origin, results) {
  const browser = await browserType.launch();
  const log = { external: [], errors: [] };
  try {
    const { page } = await openPage(browser, origin, '/tests/browser-regression.html', log);
    const suites = await page.$$eval('[data-suite]', buttons => buttons.map(b => b.dataset.suite));
    for (const suite of suites.filter(s => !args.suite || s === args.suite)) {
      const started = Date.now();
      await page.click(`[data-suite="${suite}"]`);
      await page.waitForFunction(() => /^(PASS|FAIL)/.test(document.getElementById('result').textContent), null, { timeout: SUITE_TIMEOUT })
        .catch(() => {});
      const text = await page.textContent('#result');
      const pass = text.startsWith('PASS');
      results.push({ browser: browserType.name(), suite, pass, checks: pass ? Number(text.match(/(\d+) checks/)[1]) : 0,
        detail: pass ? '' : (text.startsWith('FAIL') ? text : 'timed out: ' + text).slice(0, 1200), seconds: (Date.now() - started) / 1000 });
      const r = results.at(-1);
      console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.browser.padEnd(8)} ${suite.padEnd(28)} ${r.pass ? r.checks + ' checks' : ''} (${r.seconds.toFixed(1)} s)${r.pass ? '' : '\n      ' + r.detail.replace(/\n/g, '\n      ')}`);
    }
  } finally { await browser.close(); }
  return log;
}

async function referenceStep(origin, results) {
  const browser = await chromium.launch();
  const log = { external: [], errors: [] };
  try {
    const { page } = await openPage(browser, origin, '/?test=reference-' + Date.now(), log);
    await page.waitForFunction(() => document.getElementById('app-version')?.textContent);
    await injectScripts(page, ['node_modules/pdfjs-dist/build/pdf.min.js', 'tests/reference-figure.js', 'tests/reference-check.js']);
    await page.evaluate(() => { pdfjsLib.GlobalWorkerOptions.workerSrc = 'node_modules/pdfjs-dist/build/pdf.worker.min.js'; });
    if (args['make-report']) {
      await injectScripts(page, ['tests/figure-report-regression.js']);
      const out = await page.evaluate(() => makeFigureReportOutputs());
      for (const ext of ['json', 'md', 'csv']) await writeFile(join(ROOT, 'tests', 'fixtures', 'reference-report.' + ext), out[ext]);
      console.log('Wrote tests/fixtures/reference-report.json, .md and .csv');
      return log;
    }
    if (args['make-reference']) {
      const out = await page.evaluate(() => makeReferenceOutputs());
      const dir = join(ROOT, 'tests', 'fixtures');
      await writeFile(join(dir, 'reference.mfcproj.zip'), Buffer.from(out.archive, 'base64'));
      await writeFile(join(dir, 'reference.svg'), out.svg);
      await writeFile(join(dir, 'reference.tif'), Buffer.from(out.tif, 'base64'));
      await writeFile(join(dir, 'reference.pdf'), Buffer.from(out.pdf, 'base64'));
      console.log('Wrote tests/fixtures/reference.mfcproj.zip, reference.svg, reference.tif and reference.pdf');
      return log;
    }
    const started = Date.now();
    try {
      const checks = await page.evaluate(() => runReferenceCheck());
      results.push({ browser: 'chromium', suite: 'reference-exports', pass: true, checks: checks.length, seconds: (Date.now() - started) / 1000 });
      console.log(`PASS  chromium reference-exports             ${checks.length} checks\n      ${checks.join('\n      ')}`);
    } catch (error) {
      results.push({ browser: 'chromium', suite: 'reference-exports', pass: false, checks: 0, detail: error.message, seconds: (Date.now() - started) / 1000 });
      console.log(`FAIL  chromium reference-exports\n      ${error.message}`);
    }
  } finally { await browser.close(); }
  return log;
}

/** Node step: one version everywhere (`npm run release -- --check`), the release script's tests and the
    docs' links; then the migrations, the fixture library and the format lock. */
async function nodeStep(results) {
  const suites = {
    'release-regression': () => {
      const version = checkVersion(ROOT);
      if (version.wrong.length) throw new Error(describeMismatch(version));
      return runReleaseRegressions();
    },
    'migrations-regression': runMigrationRegressions,
    'grid-model-regression': runGridModelRegressions,
    'letters-model-regression': runLettersModelRegressions,
    'journal-presets-regression': runJournalPresetsRegressions,
    'templates-model-regression': runTemplatesModelRegressions,
    'guides-model-regression': runGuidesModelRegressions,
    'annotate-model-regression': runAnnotateModelRegressions,
    'series-model-regression': runSeriesModelRegressions,
    'side-labels-model-regression': runSideLabelsModelRegressions,
    'despeckle-model-regression': runDespeckleModelRegressions,
    'paste-model-regression': runPasteModelRegressions,
    'volume-render-regression': runVolumeRenderRegressions,
    'channel-name-regression': runChannelNameRegressions,
    'calibration-model-regression': runCalibrationModelRegressions,
    'vector-model-regression': runVectorModelRegressions,
    'pdf-vector-model-regression': runPdfVectorModelRegressions,
    'metafile-regression': runMetafileRegressions,
    'postscript-regression': runPostscriptRegressions,
    'smooth-path-model-regression': runSmoothPathModelRegressions,
    'ortho-model-regression': runOrthoModelRegressions,
    'view3d-helpers-model-regression': runView3DHelpersModelRegressions,
    'units-mm-model-regression': runUnitsMmModelRegressions,
    'doc-media-regression': runDocMediaRegressions
  };
  for (const [suite, run] of Object.entries(suites)) {
    const started = Date.now();
    try {
      const checks = await run();
      results.push({ browser: 'node', suite, pass: true, checks: checks.length, seconds: (Date.now() - started) / 1000 });
      console.log(`PASS  node     ${suite.padEnd(28)} ${checks.length} checks`);
    } catch (error) {
      results.push({ browser: 'node', suite, pass: false, checks: 0, detail: error.message, seconds: (Date.now() - started) / 1000 });
      console.log(`FAIL  node     ${suite}\n      ${error.message.replace(/\n/g, '\n      ')}`);
    }
  }
}

const server = await startServer();
const origin = 'http://127.0.0.1:' + server.address().port;
let exitCode = 0;
try {
  generateFixtures();
  const results = [], logs = [];
  const making = args['make-reference'] || args['make-report'];
  if (!making && !args.suite && !args['reference-only']) await nodeStep(results);
  if (making) logs.push(await referenceStep(origin, results));
  else {
    const browsers = [chromium, firefox].filter(b => !args.browser || b.name() === args.browser);
    // Steps 6 and 7 open the app in browser contexts of their own (service worker, system settings).
    const steps = { 'offline-install': runOfflineInstall, 'system-preferences': runSystemPreferences, tablet: runTablet, 'rail-commands': runRailCommands,
      'context-copy-paste': runContextCopyPaste, freehand: runFreehand, ortho: runOrtho, cli: runCli };
    const stepOnly = Object.keys(steps).includes(args.suite);
    if (!args['reference-only'] && !stepOnly) for (const browserType of browsers) logs.push(await runSuites(browserType, origin, results));
    for (const [suite, run] of Object.entries(steps)) {
      if (args['reference-only'] || (args.suite && args.suite !== suite)) continue;
      for (const browserType of browsers) {
        const started = Date.now(), log = { external: [], errors: [] };
        try {
          const checks = await run({ browserType, origin, root: ROOT, server: serverControl, log, openPage });
          results.push({ browser: browserType.name(), suite, pass: true, checks: checks.length, seconds: (Date.now() - started) / 1000 });
          console.log(`PASS  ${browserType.name().padEnd(8)} ${suite.padEnd(28)} ${checks.length} checks (${((Date.now() - started) / 1000).toFixed(1)} s)`);
        } catch (error) {
          results.push({ browser: browserType.name(), suite, pass: false, checks: 0, detail: error.message, seconds: (Date.now() - started) / 1000 });
          console.log(`FAIL  ${browserType.name().padEnd(8)} ${suite}\n      ${error.message}`);
        } finally { serverControl.offline = false; serverControl.overrides.clear(); }
        logs.push(log);
      }
    }
    if (!args['skip-reference'] && !args.suite && (!args.browser || args.browser === 'chromium')) logs.push(await referenceStep(origin, results));
  }
  const external = [...new Set(logs.flatMap(l => l.external))];
  const errors = [...new Set(logs.flatMap(l => l.errors))];
  const failed = results.filter(r => !r.pass);
  if (!making) {
    console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} suite runs passed, ${results.reduce((n, r) => n + r.checks, 0)} checks` +
      ` (${[...new Set(results.map(r => r.browser))].join(', ')})`);
    console.log(`Requests to other origins: ${external.length}` + external.map(u => '\n  ' + u).join(''));
    if (errors.length) console.log(`Console errors (${errors.length}):` + errors.slice(0, 20).map(e => '\n  ' + e).join(''));
  }
  if (failed.length || external.length) exitCode = 1;
} catch (error) {
  console.error(error); exitCode = 1;
} finally { server.close(); }
process.exit(exitCode);
