// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Remy Bonnavion
/* Node checks run by `npm test` before the browser suites (and alone with `node tests/release-regression.mjs`):
   - scripts/release.mjs on a throwaway copy of the files it edits: bump, idempotence, CHANGELOG
     dating, refusals that change nothing, and --check on a mismatch;
   - the real repository has one version everywhere;
   - every relative link in README, CONTRIBUTING, CHANGELOG, the manual and PROJECT-FORMAT leads to an existing file
     and heading, the README stays short, and CONTRIBUTING lists every browser suite;
   - the offline cache (P4-T6): sw.js lists every file the app can load, each one is published, the manifest
     declares the .fluoforge file handler, and the release script keeps sw.js's version and list up to date. */
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { readVersion, findCopies, check, release, precacheList, listedAssets, PRECACHE_FILES, PRECACHE_DIRS } from '../scripts/release.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const EDITED = ['js/core/state.js', 'index.html', 'package.json', 'package-lock.json', 'CHANGELOG.md'];

export function runReleaseRegressions() {
  const checks = [];
  const assert = (name, ok, detail = '') => { if (!ok) throw new Error(name + (detail ? ': ' + detail : '')); checks.push(name); };
  const throwsMessage = fn => { try { fn(); return ''; } catch (e) { return e.message; } };

  // --- The real repository -------------------------------------------------------------------
  const real = check(ROOT);
  assert('The repository has one version everywhere', real.wrong.length === 0, real.wrong.map(c => `${c.file}:${c.line} ${c.value}`).join(', '));
  const realCopies = findCopies(ROOT);
  assert('Every ?v= in index.html, package.json and both package-lock.json fields are tracked',
    realCopies.filter(c => c.file === 'index.html').length === (readFileSync(join(ROOT, 'index.html'), 'utf8').match(/\?v=/g) || []).length &&
    realCopies.filter(c => c.file === 'package-lock.json').length === 2 && realCopies.some(c => c.file === 'package.json'));
  assert('The vendored libraries are not cache-busted', !realCopies.some(c => c.what.startsWith('assets/vendor/')));
  assert('The version constant is the only hand-written copy', readVersion(ROOT) === JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version);

  // --- The script on a copy ------------------------------------------------------------------
  const dir = mkdtempSync(join(tmpdir(), 'fluoforge-release-'));
  try {
    for (const file of EDITED) { mkdirSync(dirname(join(dir, file)), { recursive: true }); copyFileSync(join(ROOT, file), join(dir, file)); }
    const snapshot = () => Object.fromEntries(EDITED.map(f => [f, readFileSync(join(dir, f), 'utf8')]));
    const changedLines = (a, b) => { const x = a.split('\n'), y = b.split('\n'); return x.length === y.length ? x.filter((l, i) => l !== y[i]).length : -1; };
    const cli = (...args) => spawnSync(process.execPath, [join(ROOT, 'scripts/release.mjs'), '--root=' + dir, ...args], { encoding: 'utf8' });

    // Give the copy release notes to date.
    const log0 = readFileSync(join(dir, 'CHANGELOG.md'), 'utf8').replace(/\n## Unreleased\n[\s\S]*?(?=\n## v)/, '\n## Unreleased\n\n- A test note.\n');
    writeFileSync(join(dir, 'CHANGELOG.md'), log0);
    const before = snapshot();

    let message = throwsMessage(() => release(dir, '1.2'));
    assert('A malformed version is refused', /not a version/.test(message), message);
    assert('…and changes nothing', JSON.stringify(snapshot()) === JSON.stringify(before));

    const result = release(dir, '9.8.7', { today: '2030-01-02' });
    const after = snapshot();
    assert('A bump writes the new constant', readVersion(dir) === '9.8.7');
    assert('A bump updates every copy', check(dir).wrong.length === 0 && findCopies(dir).every(c => c.value === '9.8.7'));
    assert('A bump reports the five files it changed', result.changed.length === 5, result.changed.join(', '));
    assert('index.html: only the versioned lines change', changedLines(before['index.html'], after['index.html']) === findCopies(dir).filter(c => c.file === 'index.html').length);
    assert('index.html: the vendored script tags are untouched',
      (before['index.html'].match(/src="assets\/vendor\/[^"]+"/g) || []).join() === (after['index.html'].match(/src="assets\/vendor\/[^"]+"/g) || []).join());
    assert('package.json: only the version line changes', changedLines(before['package.json'], after['package.json']) === 1);
    assert('package-lock.json: only its two version lines change', changedLines(before['package-lock.json'], after['package-lock.json']) === 2);
    assert('package-lock.json stays valid JSON with the new version', (() => { const l = JSON.parse(after['package-lock.json']); return l.version === '9.8.7' && l.packages[''].version === '9.8.7'; })());
    assert('js/core/state.js: only the constant changes', changedLines(before['js/core/state.js'], after['js/core/state.js']) === 1);
    assert('CHANGELOG: the Unreleased notes become the dated release',
      /\n## Unreleased\n\n## v9\.8\.7 \(2030-01-02\)\n\n- A test note\.\n\n## v/.test(after['CHANGELOG.md']));
    assert('CHANGELOG: the older releases are unchanged',
      after['CHANGELOG.md'].slice(after['CHANGELOG.md'].indexOf('\n## v', after['CHANGELOG.md'].indexOf('9.8.7') + 5)) ===
      before['CHANGELOG.md'].slice(before['CHANGELOG.md'].indexOf('\n## v')));

    assert('Running it again changes nothing', release(dir).changed.length === 0 && JSON.stringify(snapshot()) === JSON.stringify(after));
    message = throwsMessage(() => release(dir, '9.9.0'));
    assert('An empty Unreleased section is refused, and nothing changes', /Unreleased" is empty/.test(message) && JSON.stringify(snapshot()) === JSON.stringify(after), message);
    writeFileSync(join(dir, 'CHANGELOG.md'), after['CHANGELOG.md'].replace('## Unreleased\n', '## Unreleased\n\n- Note.\n'));
    writeFileSync(join(dir, 'js/core/state.js'), after['js/core/state.js'].replace("'9.8.7'", "'9.8.6'"));
    message = throwsMessage(() => release(dir, '9.8.7'));
    assert('A version already in the CHANGELOG is refused', /already has a v9\.8\.7/.test(message), message);
    writeFileSync(join(dir, 'CHANGELOG.md'), after['CHANGELOG.md']);
    writeFileSync(join(dir, 'js/core/state.js'), after['js/core/state.js']);

    // A hand edit is caught, by the function and by the command line.
    writeFileSync(join(dir, 'index.html'), after['index.html'].replace('js/tiff.js?v=9.8.7', 'js/tiff.js?v=0.0.1'));
    const wrong = check(dir).wrong;
    const tiffLine = after['index.html'].split('\n').findIndex(l => l.includes('js/tiff.js?v=')) + 1;
    assert('--check names the file and line of a copy that differs', wrong.length === 1 && wrong[0].file === 'index.html' && wrong[0].line === tiffLine && wrong[0].value === '0.0.1');
    let run = cli('--check');
    assert('npm run release -- --check exits 1 on a mismatch', run.status === 1 && run.stderr.includes(`index.html:${tiffLine}`) && run.stderr.includes('npm run release'), run.stderr);
    assert('--check changes nothing', readFileSync(join(dir, 'index.html'), 'utf8').includes('js/tiff.js?v=0.0.1'));
    run = cli();
    assert('npm run release repairs it', run.status === 0 && check(dir).wrong.length === 0 && readFileSync(join(dir, 'index.html'), 'utf8') === after['index.html'], run.stderr);
    run = cli('--check');
    assert('npm run release -- --check exits 0 when everything matches', run.status === 0 && /all \d+ copies match/.test(run.stdout), run.stdout + run.stderr);

    writeFileSync(join(dir, 'index.html'), after['index.html'].replace('</body>', '<script defer src="js/new-feature.js"></script>\n</body>'));
    assert('A new local script without ?v= is reported', check(dir).wrong.some(c => c.what.startsWith('js/new-feature.js') && c.value === '(none)'));
  } finally { rmSync(dir, { recursive: true, force: true }); }

  // --- The offline cache and the manifest (P4-T6) ---------------------------------------------
  const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
  const listed = listedAssets(ROOT), wanted = precacheList(ROOT);
  assert('sw.js lists exactly the files the app can load, sorted', listed.join() === wanted.join(), `${listed.length} listed, ${wanted.length} on disk`);
  assert('…the app, its modules, workers, libraries, fonts, presets, the sample and the Fiji macro',
    ['index.html', 'style.css', 'manifest.webmanifest', 'js/app.js', 'js/main.js', 'js/image/composite-worker.js', 'js/migrations/index.js', 'js/ui/app-update.js',
      'assets/vendor/fabric.min.js', 'assets/vendor/pdfjs/pdf.worker.min.mjs', 'assets/fonts/LiberationSans-Regular.ttf', 'presets/journals.json',
      'assets/sample/fluoforge-sample-cells.tif', 'tools/Export_for_FluoForge.ijm', 'LICENSE'].every(path => listed.includes(path)));
  assert('…and not the docs, tests or the service worker itself', !listed.some(path => /^(docs|tests|scripts|node_modules)\//.test(path) || path === 'sw.js' || path === 'README.md'));
  assert('sw.js names its cache by the version', (sw.match(/const VERSION = '([^']*)'/) || [])[1] === readVersion(ROOT) && sw.includes("const CACHE = 'fluoforge-' + VERSION"));
  const pagesYml = readFileSync(join(ROOT, '.github/workflows/pages.yml'), 'utf8');
  const site = ((pagesYml.match(/cp -r ([^\n]+) _site\//) || [])[1] || '').split(/\s+/);
  const unpublishedAssets = listed.filter(path => !site.includes(path.split('/')[0]));
  assert('The Pages workflow publishes sw.js and every file it lists', site.includes('sw.js') && unpublishedAssets.length === 0, unpublishedAssets.join(', '));
  const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.webmanifest'), 'utf8'));
  assert('index.html links the manifest', readFileSync(join(ROOT, 'index.html'), 'utf8').includes('<link rel="manifest" href="manifest.webmanifest">'));
  assert('The manifest: name, standalone display, relative start URL and scope',
    manifest.name && manifest.short_name === 'FluoForge' && manifest.display === 'standalone' && manifest.start_url === './' && manifest.scope === './');
  const icons = [...manifest.icons, ...manifest.file_handlers.flatMap(h => h.icons || [])];
  assert('The manifest icons are the ones in assets/FluoForge-app-icons/, with 192 and 512 px PNGs, all kept offline',
    icons.every(i => i.src.startsWith('assets/FluoForge-app-icons/') && existsSync(join(ROOT, i.src)) && listed.includes(i.src)) &&
    ['192x192', '512x512'].every(size => manifest.icons.some(i => i.sizes === size && i.type === 'image/png')));
  const handler = manifest.file_handlers.length === 1 && manifest.file_handlers[0];
  assert('The manifest opens .fluoforge files from the operating system, in a new window',
    handler && handler.action === './' && JSON.stringify(Object.values(handler.accept)) === '[[".fluoforge"]]' &&
    !Object.keys(handler.accept).includes('application/zip') && manifest.launch_handler.client_mode === 'navigate-new');

  // The release script on a small copy with a service worker.
  const swDir = mkdtempSync(join(tmpdir(), 'fluoforge-sw-'));
  try {
    for (const file of EDITED.filter(f => f !== 'CHANGELOG.md').concat('sw.js')) { mkdirSync(dirname(join(swDir, file)), { recursive: true }); copyFileSync(join(ROOT, file), join(swDir, file)); }
    writeFileSync(join(swDir, 'style.css'), 'body{}'); mkdirSync(join(swDir, 'js/ui'), { recursive: true }); writeFileSync(join(swDir, 'js/ui/a.js'), '');
    mkdirSync(join(swDir, 'docs'), { recursive: true }); writeFileSync(join(swDir, 'docs/x.md'), ''); writeFileSync(join(swDir, 'js/.hidden'), '');
    let swCopies = check(swDir).wrong;
    assert('--check reports a list that differs from the files on disk',
      swCopies.length === 1 && swCopies[0].file === 'sw.js' && /ASSETS/.test(swCopies[0].what) && /no longer on disk/.test(swCopies[0].what) && /missing/.test(swCopies[0].what), JSON.stringify(swCopies));
    release(swDir);
    const copyList = listedAssets(swDir);
    assert('npm run release writes the list: the app files and the folders, without docs or hidden files',
      copyList.join() === ['index.html', 'js/core/state.js', 'js/ui/a.js', 'style.css'].join() && check(swDir).wrong.length === 0, copyList.join());
    writeFileSync(join(swDir, 'js/ui/b.js'), '');
    swCopies = check(swDir).wrong;
    assert('A new file in js/ is reported until npm run release lists it', swCopies.length === 1 && swCopies[0].what.includes('missing js/ui/b.js'), JSON.stringify(swCopies));
    release(swDir);
    assert('…and then it is listed', listedAssets(swDir).includes('js/ui/b.js') && check(swDir).wrong.length === 0);
    writeFileSync(join(swDir, 'CHANGELOG.md'), readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8').replace(/\n## Unreleased\n[\s\S]*?(?=\n## v)/, '\n## Unreleased\n\n- A test note.\n'));
    const beforeSw = readFileSync(join(swDir, 'sw.js'), 'utf8');
    release(swDir, '9.8.7', { today: '2030-01-02' });
    const afterSw = readFileSync(join(swDir, 'sw.js'), 'utf8');
    assert('A version bump renames the offline cache (VERSION in sw.js) and changes nothing else in it',
      afterSw.includes("const VERSION = '9.8.7';") && afterSw.replace("'9.8.7'", "'" + readVersion(ROOT) + "'") === beforeSw);
    writeFileSync(join(swDir, 'sw.js'), afterSw.replace("const VERSION = '9.8.7';", "const VERSION = '9.8.6';"));
    swCopies = check(swDir).wrong;
    assert('A hand-edited VERSION in sw.js is reported', swCopies.length === 1 && swCopies[0].file === 'sw.js' && swCopies[0].value === '9.8.6');
  } finally { rmSync(swDir, { recursive: true, force: true }); }
  assert('The cached folders and files are the documented ones', PRECACHE_DIRS.join() === 'js,assets,presets,tools' && PRECACHE_FILES.includes('index.html'));

  // --- Documentation -------------------------------------------------------------------------
  const slug = heading => heading.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
  const anchors = file => new Set(readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '').split('\n').filter(l => /^#{1,6} /.test(l)).map(l => slug(l.replace(/^#+ /, ''))));
  const docs = ['README.md', 'CONTRIBUTING.md', 'CHANGELOG.md', 'docs/MANUAL.md', 'docs/PROJECT-FORMAT.md', 'docs/AGENTS.md'];
  let links = 0;
  for (const doc of docs) {
    const text = readFileSync(join(ROOT, doc), 'utf8').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
    const targets = [...text.matchAll(/\]\(([^)\s]+)\)/g), ...text.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]).filter(t => !/^(https?:|mailto:)/.test(t));
    for (const target of targets) {
      const [path, hash] = target.split('#');
      const file = path ? resolve(dirname(join(ROOT, doc)), path) : join(ROOT, doc);
      if (!existsSync(file)) throw new Error(`${doc}: link "${target}" leads to no file`);
      if (hash && !anchors(file).has(hash)) throw new Error(`${doc}: link "${target}" leads to no heading`);
      links++;
    }
  }
  checks.push(`Every relative link leads to an existing file and heading (${links} links in ${docs.length} documents)`);

  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  const sections = readme.split('\n').filter(l => /^##+ /.test(l)).map(l => l.replace(/^#+ /, ''));
  assert('The README keeps only the pitch, the recordings, the quick start, the roadmap, support, contributing and licence sections', sections.join('|') === 'Why FluoForge|See it in action|Quick start|Run it locally|Roadmap|Support FluoForge|Contributing|Licence', sections.join(', '));
  assert('The README has the live link, a screenshot and the manual link',
    readme.includes('https://remybonnav.github.io/FluoForge/') && /!\[[^\]]+\]\(docs\/images\/[^)]+\)/.test(readme) && readme.includes('(docs/MANUAL.md)'));
  assert('The README is short', readme.split('\n').length <= 75, readme.split('\n').length + ' lines');

  const contributing = readFileSync(join(ROOT, 'CONTRIBUTING.md'), 'utf8');
  const suites = [...readFileSync(join(ROOT, 'tests/browser-regression.html'), 'utf8').matchAll(/data-suite="([^"]+)"/g)].map(m => m[1]);
  const missing = suites.filter(s => !contributing.includes('| `' + s + '` |'));
  assert('CONTRIBUTING lists every browser suite', missing.length === 0, missing.join(', '));
  assert('CONTRIBUTING has the test and release instructions',
    ['npm ci', 'npx playwright install chromium firefox', 'npm test', 'npm run make-reference', 'npm run release -- --check', 'npm run release -- 0.1.5'].every(s => contributing.includes(s)));

  // The site publishes only the paths the Pages workflow copies: every file the app links to must be among them.
  const pages = readFileSync(join(ROOT, '.github/workflows/pages.yml'), 'utf8');
  const published = ((pages.match(/cp -r ([^\n]+) _site\//) || [])[1] || '').split(/\s+/);
  const linked = [...readFileSync(join(ROOT, 'js/image/import.js'), 'utf8').matchAll(/CONVERSION_MACRO = '([^']+)'/g)].map(m => m[1]);
  const unpublished = linked.filter(path => !published.includes(path.split('/')[0]) || !existsSync(join(ROOT, path)));
  assert('The Pages workflow publishes the files the app links to (the Fiji macro)', linked.length === 1 && unpublished.length === 0,
    unpublished.join(', ') || 'no CONVERSION_MACRO found');

  // Upload and deployment are separate jobs, so re-running a failed deployment reuses the one uploaded artifact.
  const jobBody = name => (pages.match(new RegExp('\\n  ' + name + ':\\n([\\s\\S]*?)(?=\\n  [a-z-]+:\\n|$)')) || [])[1] || '';
  const build = jobBody('build'), deploy = jobBody('deploy');
  assert('The Pages workflow has a build job that uploads the site and a deploy job, after it, that only deploys',
    /actions\/upload-pages-artifact@/.test(build) && !/deploy-pages@/.test(build) && /cp -r [^\n]+ _site\//.test(build) &&
    /needs: build/.test(deploy) && /actions\/deploy-pages@/.test(deploy) && !/upload-pages-artifact@|actions\/checkout@/.test(deploy) && /environment:\s*\n\s*name: github-pages/.test(deploy),
    `build: ${build.length} chars, deploy: ${deploy.length} chars`);

  // --- Licence (Apache-2.0 from v1.0.0; versions up to v0.1.101 were AGPL-3.0-only) ------------
  const tracked = spawnSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).stdout.split('\0').filter(Boolean);
  assert('The file list comes from git', tracked.includes('LICENSE') && tracked.includes('index.html'), tracked.length + ' files');
  assert('LICENSE is the Apache License 2.0', /^\s*Apache License\s+Version 2\.0, January 2004/.test(readFileSync(join(ROOT, 'LICENSE'), 'utf8')));
  assert('NOTICE gives the copyright and the licence', /Copyright \(C\) 2026 Remy Bonnavion/.test(readFileSync(join(ROOT, 'NOTICE'), 'utf8')) && /Apache License, Version 2\.0/.test(readFileSync(join(ROOT, 'NOTICE'), 'utf8')));
  assert('package.json and package-lock.json say Apache-2.0', JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).license === 'Apache-2.0' && JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8')).packages[''].license === 'Apache-2.0');
  const textFiles = tracked.filter(f => /\.(js|mjs|css|html|md|yml|ijm|py|java|json|cff)$/.test(f) && !f.startsWith('assets/vendor/') && !f.startsWith('tests/compat/') && f !== 'CHANGELOG.md');
  const wrongHeader = [], noHeader = [], oldLinks = [];
  for (const f of textFiles) {
    const text = readFileSync(join(ROOT, f), 'utf8');
    const ids = [...text.matchAll(/SPDX-License-Identifier: ([\w.-]+)/g)].map(m => m[1]);
    if (ids.some(id => id !== 'Apache-2.0') && f !== 'tests/release-regression.mjs') wrongHeader.push(f); // this file holds the pattern itself
    if (/^(js|scripts|tools|tests)\/.*\.(js|mjs)$/.test(f) && !/^(\/\*\s*\n\s*\*|\/\/) SPDX-License-Identifier: Apache-2\.0\n/.test(text.replace(/^#!.*\n/, ''))) noHeader.push(f);
    if (/CLA\.md|COMMERCIAL-LICENSE\.md/.test(text) && f !== 'tests/release-regression.mjs' && f !== 'tests/about-regression.js') oldLinks.push(f);
  }
  assert('Every SPDX line says Apache-2.0', wrongHeader.length === 0, wrongHeader.join(', '));
  assert('Every script in js/, scripts/, tools/ and tests/ starts with the Apache-2.0 header', noHeader.length === 0, noHeader.join(', '));
  assert('The commercial licence and the CLA are gone, and nothing links to them', !existsSync(join(ROOT, 'COMMERCIAL-LICENSE.md')) && !existsSync(join(ROOT, 'CLA.md')) && oldLinks.length === 0, oldLinks.join(', '));
  const funding = readFileSync(join(ROOT, '.github/FUNDING.yml'), 'utf8'), citation = readFileSync(join(ROOT, 'CITATION.cff'), 'utf8');
  assert('The sponsor button (Ko-fi only) and the citation file are set', /^ko_fi: F6J12CIYI5$/m.test(funding) && !/^github:/m.test(funding) && !/github\.com\/sponsors/.test(readFileSync(join(ROOT, 'README.md'), 'utf8'))
    && /^cff-version: 1\.2\.0$/m.test(citation) && /^license: Apache-2\.0$/m.test(citation) && /family-names: Bonnavion/.test(citation));

  const manual = readFileSync(join(ROOT, 'docs/MANUAL.md'), 'utf8');
  assert('The feature details moved from the README are in the manual',
    ['`manifest.json`', 'pure ImageJ channel colours', 'not allowed in file names', 'read from its label', 'Which panels are collapsed is remembered',
      'Inset outline, Text and Scale bar panels edit every selected object', 'do not become project versions'].every(s => manual.includes(s)));
  return checks;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { const checks = runReleaseRegressions(); console.log(`PASS ${checks.length} checks\n  ` + checks.join('\n  ')); }
  catch (error) { console.error('FAIL ' + error.message); process.exit(1); }
}
