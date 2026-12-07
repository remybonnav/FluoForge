// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* P5-T12: driving FluoForge from a coding agent, the command line (tools/fluoforge-cli.mjs). Headless step, in
   Chromium and Firefox:
   - the worked example of docs/AGENTS.md, taken from the guide as written, run with one command, writes SVG, PDF
     and TIFF; the same figure made by hand in the interface (New figure dialog, Import, the Quick figure dialog,
     the Scale bar tool's Place at corner, Panel letters, the Export dialog's downloads) gives the same files: SVG
     and TIFF byte for byte, PDF byte for byte once its creation date and file id are left out;
   - --help, --commands, --summary; errors: an unknown step or option, a missing file, a reference to no step, a
     path out of the output folder, invalid JSON, an API refusal (a scale bar without pixel size): each a message
     naming the step, { ok: false } and exit code 1;
   - its server gives only what the app publishes (not package.json, .git, node_modules), on 127.0.0.1.
   Run alone: node tests/run-headless.mjs --suite=cli [--browser=chromium] */
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'tools/fluoforge-cli.mjs');
const SAMPLE = join(ROOT, 'assets/sample/fluoforge-sample-cells.tif');

/** Runs the CLI from the repository's folder: { code, stdout, stderr, json }. */
function cli(args, cwd = ROOT) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [CLI, ...args], { cwd, env: { ...process.env } });
    let stdout = '', stderr = '';
    child.stdout.on('data', d => { stdout += d; });
    child.stderr.on('data', d => { stderr += d; });
    child.on('close', code => { let json = null; try { json = JSON.parse(stdout); } catch { /* not JSON */ } resolve({ code, stdout, stderr, json }); });
  });
}
/** A PNG without its private ancillary chunks (both of the type's first letters lower case): Firefox adds one to every
    PNG it encodes ("deBG", a value that changes from one session to the next), which is not part of the picture. */
function pngWithoutPrivateChunks(png) {
  const out = [png.subarray(0, 8)];
  for (let at = 8; at + 8 <= png.length;) {
    const length = png.readUInt32BE(at), type = png.subarray(at + 4, at + 8).toString('latin1'), end = at + 12 + length;
    if (!(/^[a-z][a-z]/.test(type))) out.push(png.subarray(at, end));
    at = end;
  }
  return Buffer.concat(out);
}
/** The SVG with each embedded PNG without its private chunks (see above); the rest, the pixels included, unchanged. */
const svgStable = svg => svg.toString('latin1').replace(/data:image\/png;base64,([A-Za-z0-9+/=]+)/g, (m, data) => 'data:image/png;base64,' + pngWithoutPrivateChunks(Buffer.from(data, 'base64')).toString('base64'));
/** The PDF without what changes from one export to the next: its creation date and its file id. */
const pdfStable = bytes => Buffer.from(bytes).toString('latin1').replace(/\/CreationDate \([^)]*\)/g, '').replace(/\/ModDate \([^)]*\)/g, '').replace(/\/ID \[[^\]]*\]/g, '');

export async function runCli({ browserType, origin, log, openPage }) {
  const checks = [];
  const assert = (name, ok, detail = '') => { if (!ok) throw new Error(name + (detail ? ': ' + detail : '')); checks.push(name); };
  const browserName = browserType.name();
  const work = await mkdtemp(join(tmpdir(), 'fluoforge-cli-'));
  try {
    // ---- the guide's example, as written ----
    const guide = await readFile(join(ROOT, 'docs/AGENTS.md'), 'utf8');
    const example = (guide.split('## 3. A worked example')[1] || '').match(/```json\n([\s\S]*?)\n```/);
    assert('docs/AGENTS.md has its worked example (a figure script) and the command that runs it', !!example && /node tools\/fluoforge-cli\.mjs figure\.json --out out/.test(guide));
    const script = JSON.parse(example[1]);
    await writeFile(join(work, 'figure.json'), example[1]);
    const started = Date.now();
    const run = await cli([join(work, 'figure.json'), '--out', join(work, 'out'), '--browser', browserName]);
    assert('One command runs it: exit code 0, a JSON report of every step and the three files', run.code === 0 && run.json && run.json.ok === true &&
      run.json.steps.length === script.steps.length && run.json.files.length === 3, run.stderr + run.stdout.slice(0, 500));
    log.notes = log.notes || []; log.notes.push(`cli example (${browserName}): ${Date.now() - started} ms`);
    const files = await readdir(join(work, 'out'));
    assert('…example.svg, example.pdf and example.tiff in the output folder', ['example.pdf', 'example.svg', 'example.tiff'].every(f => files.includes(f)), files.join());
    const byCli = { svg: await readFile(join(work, 'out/example.svg')), pdf: await readFile(join(work, 'out/example.pdf')), tiff: await readFile(join(work, 'out/example.tiff')) };
    const steps = Object.fromEntries(run.json.steps.map(s => [s.do, s.result]));
    assert('…the steps gave the image, a row of four panels (three channels and the merge), a scale bar and four letters',
      typeof steps.importFile === 'string' && steps.quickFigure.panels.length === 4 && /^sb/.test(steps.scaleBar) && steps.letters.length === 4, JSON.stringify(steps));

    // ---- the same figure, by hand ----
    const browser = await browserType.launch();
    let byHand;
    try {
      const { page } = await openPage(browser, origin, '/?test=cli-by-hand', log);
      await page.waitForFunction(() => document.getElementById('app-version')?.textContent && window.FluoForge);
      const click = id => page.evaluate(id => document.getElementById(id).click(), id); // a menu item (its menu closed)
      const figure = script.steps.find(s => s.do === 'newFigure');
      await click('btn-new-document');
      await page.fill('#m-name', figure.name); await page.fill('#m-width', String(figure.width)); await page.fill('#m-height', String(figure.height));
      await page.selectOption('#m-unit', figure.unit); await page.fill('#m-dpi', String(figure.dpi));
      await page.click('#m-ok');
      await page.waitForFunction(() => MFC.hasDocument && !document.getElementById('m-ok'));
      await page.evaluate(() => document.querySelectorAll('.recovery-modal').forEach(m => m.remove()));
      const idle = () => page.evaluate(() => FluoForge.waitIdle());
      await page.setInputFiles('#file-input', SAMPLE); // File ▸ Import images and plots…
      await page.waitForFunction(() => MFC.getCanvas().getObjects().some(o => o.mfcType === 'mfcImage')); await idle();
      await click('btn-quick-figure');
      await page.fill('#qf-gap', String(script.steps.find(s => s.do === 'quickFigure').gapMm));
      await page.click('#qf-ok'); await idle();
      const panels = await page.evaluate(() => { const s = FluoForge.summary(); return s.objects.filter(o => o.kind === 'image' && o.montage).sort((a, b) => a.box.left - b.box.left).map(o => o.id); });
      const bar = script.steps.find(s => s.do === 'scaleBar');
      await page.click('#tool-scalebar');
      await page.selectOption('#sb-ref-image', panels.at(-1));
      await page.fill('#sb-length', String(bar.lengthUm)); await page.locator('#sb-length').dispatchEvent('change');
      await page.selectOption('#sb-corner', bar.corner);
      await page.click('#sb-place-corner'); await idle();
      await page.click('#tool-select');
      // The four panels selected (as Shift+clicks do), then Arrange ▸ Panel letters.
      await page.evaluate(ids => { const c = MFC.getCanvas(), objs = ids.map(id => c.getObjects().find(o => o.mfcId === id)); c.discardActiveObject(); c.setActiveObject(new fabric.ActiveSelection(objs, { canvas: c })); c.requestRenderAll(); }, panels);
      await click('btn-letters'); await idle();
      await page.evaluate(() => { MFC.getCanvas().discardActiveObject(); MFC.getCanvas().requestRenderAll(); });
      const exportAs = async format => {
        await click('export-dialog');
        await page.selectOption('#export-format', format);
        const [download] = await Promise.all([page.waitForEvent('download'), page.click('#export-ok')]);
        await idle();
        return readFile(await download.path());
      };
      byHand = { svg: await exportAs('svg'), pdf: await exportAs('pdf'), tiff: await exportAs('tiff') };
      const handSummary = await page.evaluate(() => FluoForge.summary().objects.map(o => o.kind).sort().join());
      assert('By hand: the same objects (an image and three panels, four headers, a scale bar, four letters)', handSummary === 'image,image,image,image,letter,letter,letter,letter,scaleBar,text,text,text,text', handSummary);
    } finally { await browser.close(); }
    const firstDifference = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return i >= a.length && a.length === b.length ? '' : `at byte ${i}: …${a.subarray(Math.max(0, i - 80), i + 80).toString('latin1')}… and …${b.subarray(Math.max(0, i - 80), i + 80).toString('latin1')}…`; };
    if (browserName === 'chromium') assert('The SVG is the same, byte for byte, as the one exported by hand', byCli.svg.equals(byHand.svg), `${byCli.svg.length} and ${byHand.svg.length} bytes, ${firstDifference(byCli.svg, byHand.svg)}`);
    else assert('The SVG is the same as the one exported by hand, byte for byte but for the private chunk Firefox adds to every PNG it encodes', svgStable(byCli.svg) === svgStable(byHand.svg),
      firstDifference(Buffer.from(svgStable(byCli.svg), 'latin1'), Buffer.from(svgStable(byHand.svg), 'latin1')));
    assert('So is the TIFF', byCli.tiff.equals(byHand.tiff), `${byCli.tiff.length} and ${byHand.tiff.length} bytes`);
    assert('So is the PDF, but for its creation date and file id', pdfStable(byCli.pdf) === pdfStable(byHand.pdf), `${byCli.pdf.length} and ${byHand.pdf.length} bytes`);

    // ---- options ----
    const help = await cli(['--help']);
    assert('--help prints the usage and points to docs/AGENTS.md', help.code === 0 && /Usage:/.test(help.stdout) && /docs\/AGENTS\.md/.test(help.stdout));
    const commands = await cli(['--commands', '--browser', browserName]);
    assert('--commands lists every command as JSON (id, label, category, keys, available)', commands.code === 0 && Array.isArray(commands.json) && commands.json.length > 50 &&
      commands.json.some(c => c.id === 'image.quick-figure' && c.label && c.category === 'Image') && commands.json.find(c => c.id === 'edit.undo').keys.includes('Ctrl+Z'), commands.stderr);
    await writeFile(join(work, 'summary.json'), JSON.stringify({ fluoforge: 1, steps: [script.steps[0], { do: 'importFile', file: 'assets/sample/fluoforge-sample-cells.tif' }, { do: 'summary', to: 'summary.json' }] }));
    const summary = await cli([join(work, 'summary.json'), '--out', join(work, 'out2'), '--summary', '--browser', browserName]);
    const written = summary.code === 0 ? JSON.parse(await readFile(join(work, 'out2/summary.json'), 'utf8')) : null;
    assert('--summary adds the figure to the report; a summary step writes it as JSON', summary.code === 0 && summary.json.summary.objects.length === 1 && summary.json.summary.objects[0].pixelSizeUm === 0.2 &&
      written && written.figure.name === figure().name && written.objects[0].channels.length === 3, summary.stderr);

    // ---- errors: clear, with the step, exit code 1 ----
    const failing = async (name, steps, pattern, extra = []) => {
      const file = join(work, name + '.json');
      await writeFile(file, typeof steps === 'string' ? steps : JSON.stringify({ fluoforge: 1, steps }));
      const r = await cli([file, '--out', join(work, 'bad'), '--browser', browserName, ...extra]);
      assert(`Error (${name}): exit code 1, { ok: false } on stdout, the reason on stderr`, r.code === 1 && r.json && r.json.ok === false && pattern.test(r.stderr) && pattern.test(r.json.error), r.stderr);
    };
    const start = script.steps[0];
    await failing('unknown-step', [start, { do: 'makeItNice' }], /Step 2 \(makeItNice\): Unknown step "makeItNice"\. A step does one of: newFigure, importFile/);
    await failing('missing-file', [start, { do: 'importFile', file: 'no/such.tif' }], /Step 2 \(importFile\): Cannot read no\/such\.tif: there is no such file\./);
    await failing('no-reference', [start, { do: 'letters', panels: '@row.panels' }], /Step 2 \(letters\): "@row\.panels": no earlier step is named "row"/);
    await failing('outside', [start, { do: 'export', format: 'svg', to: '../escape.svg' }], /Step 2 \(export\): "\.\.\/escape\.svg" is not a file name inside the output folder/);
    await failing('no-pixel-size', [start, { do: 'importFile', file: 'assets/FluoForge-app-icons/icon-128.png', as: 'g' }, { do: 'scaleBar', image: '@g' }], /Step 3 \(scaleBar\): .*has no pixel size, so a scale bar cannot be measured/);
    await failing('no-figure', [{ do: 'importFile', file: 'assets/sample/fluoforge-sample-cells.tif' }], /Step 1 \(importFile\): No figure is open: call newFigure\(\)/);
    await failing('bad-json', '{ "fluoforge": 1, "steps": [', /is not valid JSON/);
    await failing('version', JSON.stringify({ fluoforge: 2, steps: [] }), /"fluoforge" must be 1/);
    const option = await cli(['--frobnicate']);
    assert('An unknown option: exit code 1 and the usage', option.code === 1 && /Unknown option --frobnicate/.test(option.stderr) && /Usage:/.test(option.stderr));
    assert('Nothing was written outside the output folder', !(await readdir(work)).includes('escape.svg'));

    // ---- its server: only what the app publishes ----
    const { serveApp } = await import(CLI);
    const server = await serveApp(), port = server.address().port, get = async path => (await fetch(`http://127.0.0.1:${port}${path}`)).status;
    try {
      assert('Its server listens on 127.0.0.1 only', server.address().address === '127.0.0.1');
      const ok = await Promise.all(['/', '/index.html', '/js/app.js', '/assets/sample/fluoforge-sample-cells.tif'].map(get));
      const refused = await Promise.all(['/package.json', '/.git/config', '/node_modules/playwright/package.json', '/tests/cli.mjs', '/docs/AGENTS.md', '/%2e%2e/etc/passwd', '/js/../package.json'].map(get));
      assert('…and gives the app\'s files, not the rest of the folder (package.json, .git, node_modules, tests, docs, nothing above it)', ok.every(s => s === 200) && refused.every(s => s === 404), JSON.stringify({ ok, refused }));
    } finally { await new Promise(r => server.close(r)); }
    return checks;

    function figure() { return script.steps[0]; }
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
