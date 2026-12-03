// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* Installable and offline (P4-T6), step 6 of `npm test`, in Chromium and Firefox. Run alone with
   node tests/run-headless.mjs --suite=offline-install [--browser=chromium].

   The app is opened as a user would (no ?test=), so it registers its service worker (sw.js). Then:
   1. First visit: every file listed in sw.js is kept in the cache "fluoforge-<version>"; no update is offered.
   2. Network off: the test server stops answering (each connection is closed); Chromium is also set offline.
      Reloading starts the app from the cache; modules loaded later, workers, fonts and presets load too.
   3. A .fluoforge file passed by the operating system: a new tab of the app is given a file through
      window.launchQueue, as Chromium does for an installed app's file handler (manifest.webmanifest), still offline.
      It opens with its images.
   4. A new deployment (sw.js with another VERSION): "Update available, reload" appears. With unsaved changes,
      the button asks first; Cancel keeps this version. Pressed (with the keyboard) on a saved figure, the page
      reloads into the new version, whose cache replaces the old one. With unsaved changes and OK, a recovery copy
      is kept and the browser does not ask a second time.
   5. Chromium only: the browser reads the manifest without errors, with its .fluoforge file handler. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const FIXTURE = 'tests/compat/v0.1.67/project.fluoforge'; // a project saved by FluoForge 0.1.67, with images
const FIXTURE_NAME = 'Offline figure.fluoforge';

export async function runOfflineInstall({ browserType, origin, root, server, log }) {
  const checks = [];
  const assert = (name, ok, detail = '') => { if (!ok) throw new Error(name + (detail ? ': ' + detail : '')); checks.push(name); };
  const sw = readFileSync(join(root, 'sw.js'), 'utf8');
  const version = sw.match(/const VERSION = '([^']*)'/)[1];
  const assetCount = (sw.match(/const ASSETS = \[\n([\s\S]*?)\];/)[1].match(/'[^']+'/g) || []).length;
  const next = version + '-next';
  const offlineSwitch = browserType.name() === 'chromium';

  const browser = await browserType.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
    await context.route('**/*', route => {
      const target = route.request().url();
      if (target.startsWith(origin) || /^(data|blob):/.test(target)) return route.continue();
      log.external.push(target); return route.abort('internetdisconnected');
    });
    let probing = false; // the failed request below is expected; the browser reports it in the console
    const watch = page => {
      page.on('pageerror', error => log.errors.push('offline-install page error: ' + error.message));
      page.on('console', message => { if (message.type() === 'error' && !probing) log.errors.push('offline-install console error: ' + message.text().slice(0, 300)); });
    };
    const ready = page => page.waitForFunction(() => document.getElementById('app-version')?.textContent && window.MFC && typeof MFC_PROJECT === 'object', null, { timeout: 30_000 });
    const swState = page => page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      const keys = await caches.keys();
      const counts = await Promise.all(keys.map(async key => (await (await caches.open(key)).keys()).length));
      const controller = navigator.serviceWorker.controller;
      const version = controller && await new Promise(resolve => {
        const channel = new MessageChannel(); channel.port1.onmessage = event => resolve(event.data.version);
        controller.postMessage({ type: 'fluoforge:version' }, [channel.port2]); setTimeout(() => resolve('(no answer)'), 3000);
      });
      return { scope: registration && registration.scope, keys, counts, controlled: !!controller, version, waiting: !!(registration && registration.waiting),
        button: !document.getElementById('app-update').hidden };
    });

    // ---- 1. First visit ---------------------------------------------------------------------
    const page = await context.newPage(); watch(page);
    await page.goto(origin + '/');
    await ready(page);
    const supported = await page.evaluate(() => 'serviceWorker' in navigator && window.isSecureContext);
    assert('The browser offers service workers on this page (a secure context)', supported);
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      const worker = registration.active;
      if (worker.state !== 'activated') await new Promise(resolve => worker.addEventListener('statechange', () => { if (worker.state === 'activated') resolve(); }));
    });
    let state = await swState(page);
    assert('The first visit registers the service worker for the app folder', state.scope === origin + '/', state.scope);
    assert(`…and keeps every file of the app (${assetCount}) in one cache named by the version, fluoforge-${version}`,
      state.keys.join() === 'fluoforge-' + version && state.counts[0] === assetCount, JSON.stringify(state));
    assert('…the first installation is not offered as an update', !state.button && !state.waiting);

    // ---- 2. Network off ---------------------------------------------------------------------
    server.offline = true;
    // Chromium's offline switch also cuts the browser off. Firefox's, under automation, fails every navigation
    // before the service worker sees it, so there only the server is stopped (which is what "offline" means here).
    if (offlineSwitch) await context.setOffline(true);
    probing = true;
    const unreachable = await page.evaluate(() => fetch('tests/browser-regression.html', { cache: 'no-store' }).then(() => false, () => true));
    await page.waitForTimeout(200);
    probing = false;
    assert('With the network off, a file that is not part of the app cannot be loaded', unreachable);
    await page.reload();
    await ready(page);
    state = await swState(page);
    assert('With the network off, the app starts again from the cache, served by this version', state.controlled && state.version === version, JSON.stringify(state));
    const offline = await page.evaluate(async () => {
      const ok = url => fetch(url).then(r => r.ok, () => false);
      const loads = url => import(new URL(url, document.baseURI).href).then(() => true, () => false);
      return {
        libraries: typeof fabric === 'object' && typeof JSZip === 'function' && typeof jspdf === 'object' && typeof UTIF === 'object',
        modules: (await loads('js/ui/export-dialog.js')) && (await loads('js/migrations/index.js')) && (await loads('js/image/volume-model.js')),
        files: (await ok('presets/journals.json')) && (await ok('assets/fonts/LiberationSerif-Italic.ttf')) && (await ok('assets/vendor/pdfjs/pdf.worker.min.mjs')) &&
          (await ok('tools/Export_for_FluoForge.ijm')) && (await ok('assets/sample/fluoforge-sample-cells.tif')),
        stylesheet: getComputedStyle(document.getElementById('topbar')).display !== 'inline'
      };
    });
    assert('…with its libraries and stylesheet', offline.libraries && offline.stylesheet);
    assert('…and what it loads later: modules, fonts, journal presets, pdf.js, the sample image and the Fiji macro', offline.modules && offline.files, JSON.stringify(offline));

    // ---- 3. A .fluoforge file from the operating system, still offline ------------------------
    const launched = await context.newPage(); watch(launched);
    const bytes = readFileSync(join(root, FIXTURE)).toString('base64');
    await launched.addInitScript(({ data, name }) => {
      if (window !== window.top) return;
      // What Chromium does for an installed app opened with a file: the page receives its handle through launchQueue.
      const file = () => { const text = atob(data), array = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) array[i] = text.charCodeAt(i); return array; };
      const handleFor = async () => {
        try { // a real file handle where the browser has one (Chromium, Firefox: the origin's private file system)
          const dir = await navigator.storage.getDirectory(), handle = await dir.getFileHandle(name, { create: true });
          const writable = await handle.createWritable(); await writable.write(file()); await writable.close();
          return handle;
        } catch (error) { const blob = new File([file()], name); return { kind: 'file', name, getFile: async () => blob }; }
      };
      window.__launchConsumers = 0;
      Object.defineProperty(window, 'launchQueue', { configurable: true, value: { setConsumer(consumer) {
        window.__launchConsumers++;
        handleFor().then(handle => consumer({ targetURL: location.href, files: [handle] }));
      } } });
    }, { data: bytes, name: FIXTURE_NAME });
    await launched.goto(origin + '/');
    await ready(launched);
    await launched.waitForFunction(name => document.getElementById('project-status').textContent === 'Opened ' + name, FIXTURE_NAME, { timeout: 30_000 })
      .catch(() => {});
    const opened = await launched.evaluate(() => {
      const images = MFC.getCanvas().getObjects().filter(o => o.mfcType === 'mfcImage');
      return { consumers: window.__launchConsumers, status: document.getElementById('project-status').textContent, name: document.getElementById('doc-title-name').textContent,
        images: images.length, drawn: images.every(o => o.getElement() && o.getElement().width > 0), unsaved: MFC_PROJECT.hasUnsavedChanges(), controlled: !!navigator.serviceWorker.controller };
    });
    assert('The app reads the files it is launched with (window.launchQueue)', opened.consumers === 1);
    assert(`With the network off, a .fluoforge file passed by the operating system opens: "${opened.status}"`,
      opened.controlled && opened.status === 'Opened ' + FIXTURE_NAME && opened.name === 'FluoForge reference figure', JSON.stringify(opened));
    assert('…with its images composed (the compositing worker also comes from the cache)', opened.images >= 1 && opened.drawn, JSON.stringify(opened));

    // ---- 4. A new version is deployed ---------------------------------------------------------
    server.offline = false;
    if (offlineSwitch) await context.setOffline(false);
    server.overrides.set('/sw.js', sw.replace(`const VERSION = '${version}';`, `const VERSION = '${next}';`));
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()));
    await page.waitForSelector('#app-update:not([hidden])', { timeout: 30_000 });
    await launched.waitForSelector('#app-update:not([hidden])', { timeout: 30_000 });
    state = await swState(page);
    assert('A new deployment shows "Update available, reload" in every open tab, while this version keeps running',
      state.waiting && state.version === version && (await page.textContent('#app-update')) === 'Update available, reload', JSON.stringify(state));
    assert('…both versions are kept until the update is applied', state.keys.sort().join() === [`fluoforge-${version}`, `fluoforge-${next}`].sort().join(), state.keys.join());
    const control = await page.evaluate(() => { const b = document.getElementById('app-update'); return { title: b.title.length > 40, tag: b.tagName, type: b.type }; });
    assert('The button has a title and is a real button (keyboard and focus ring as every button)', control.title && control.tag === 'BUTTON' && control.type === 'button');

    // Unsaved changes: Cancel keeps this version.
    await launched.evaluate(() => MFC.setDocName('Changed before the update'));
    const dialogs = [];
    launched.on('dialog', dialog => { dialogs.push(dialog.type()); dialog.type() === 'confirm' && dialogs.length === 1 ? dialog.dismiss() : dialog.accept(); });
    const unsaved = await launched.evaluate(() => MFC_PROJECT.hasUnsavedChanges());
    await launched.click('#app-update');
    await launched.waitForTimeout(500);
    state = await swState(launched);
    assert('With unsaved changes, the button asks first; Cancel keeps this version and the button', unsaved && dialogs.join() === 'confirm' && state.waiting && state.button && state.version === version,
      JSON.stringify({ dialogs, state }));

    // A saved figure: pressing the button with the keyboard reloads into the new version.
    await page.focus('#app-update');
    await Promise.all([page.waitForEvent('load', { timeout: 30_000 }), page.keyboard.press('Enter')]);
    await ready(page);
    state = await swState(page);
    assert('Pressed (Enter), the page reloads into the new version, without the button', state.controlled && state.version === next && !state.button && !state.waiting, JSON.stringify(state));
    assert('…and the old version\'s cache is deleted', state.keys.join() === `fluoforge-${next}` && state.counts[0] === assetCount, JSON.stringify(state));

    // The other tab, with unsaved changes: still offered; OK keeps a recovery copy and is not asked a second time.
    state = await swState(launched);
    assert('The other tab, still on the old files, keeps offering the reload', state.button, JSON.stringify(state));
    await Promise.all([launched.waitForEvent('load', { timeout: 30_000 }), launched.click('#app-update')]);
    await ready(launched);
    const drafts = await launched.evaluate(async () => (await MFC_AUTOSAVE.candidates()).map(c => c.draft && c.draft.state && c.draft.state.docProps && c.draft.state.docProps.name));
    assert('With unsaved changes and OK, the tab reloads into the new version; the browser does not ask again',
      dialogs.join() === 'confirm,confirm' && (await swState(launched)).version === next, dialogs.join());
    assert('…and a recovery copy of the unsaved figure was kept', drafts.length >= 1, JSON.stringify(drafts));

    // ---- 5. The manifest, as Chromium reads it ------------------------------------------------
    if (browserType.name() === 'chromium') {
      const cdp = await context.newCDPSession(page);
      const manifest = await cdp.send('Page.getAppManifest');
      const parsed = JSON.parse(manifest.data || '{}');
      assert('Chromium reads manifest.webmanifest without errors', manifest.url === origin + '/manifest.webmanifest' && manifest.errors.length === 0, JSON.stringify(manifest.errors));
      assert('…with its .fluoforge file handler', parsed.file_handlers && parsed.file_handlers[0].accept['application/x-fluoforge'][0] === '.fluoforge');
      const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
      const blocking = installabilityErrors.map(e => e.errorId).filter(id => id !== 'in-incognito');
      assert('…and finds nothing that prevents installing the app (an automated, private window aside)', blocking.length === 0, blocking.join(', '));
    }
    await context.close();
  } finally { await browser.close(); }
  return checks;
}
