/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Installable and offline (P4-T6).
   - Registers the service worker (sw.js), which keeps every file of this version in the browser so FluoForge
     starts with the network off after one visit. Not on test pages (?test=…), which must load the files on disk.
   - When a new version has been deployed and downloaded, shows "Update available, reload" next to the version.
     The new version takes over only when that button is pressed (or every FluoForge tab is closed).
   - Opens the .fluoforge files that the operating system passes to the installed app (manifest.webmanifest,
     file_handlers; window.launchQueue). */

const testPage = new URLSearchParams(location.search).has('test');
const UPDATE_CHECK_MS = 60 * 60 * 1000;

/** Counters and state for the tests. */
export const appUpdateState = { registration: null, waiting: null, launched: [], error: '' };

let reloading = false;

function button() { return document.getElementById('app-update'); }

function offerUpdate(worker) {
  appUpdateState.waiting = worker;
  const el = button();
  if (el) el.hidden = false;
}

async function applyUpdate() {
  // The version waiting now (a newer one may have replaced the one first offered); none: another tab already switched.
  const offered = appUpdateState.waiting;
  const worker = appUpdateState.registration?.waiting || (offered && offered.state === 'installed' ? offered : null);
  if (typeof MFC_PROJECT !== 'undefined' && MFC_PROJECT.hasUnsavedChanges()) {
    if (!window.confirm('Reload FluoForge with the new version? The figure has unsaved changes: a recovery copy is kept in this browser ' +
      'and offered when FluoForge starts, but saving first (Ctrl+S) is safer. Press Cancel to keep working; the update stays available.')) return;
    try { await MFC_AUTOSAVE.checkpoint(); } catch (error) { /* the recovery status line reports storage errors */ }
  }
  reloading = true; // the browser's "Leave site?" question is not asked again (see installAppUpdate)
  if (worker) worker.postMessage({ type: 'fluoforge:update' }); // the page reloads when the new version takes over
  else location.reload();
}

/** Opens the project files the operating system launched the app with. */
async function openLaunched(params) {
  const handles = (params && params.files || []).filter(h => h && h.kind === 'file');
  if (!handles.length) return;
  const [handle, ...rest] = handles;
  try {
    const file = await handle.getFile();
    appUpdateState.launched.push(file.name);
    let opened = false; // with unsaved changes, the figure stays open if the person chooses Cancel
    await MFC_PROJECT.replaceFigure('opening ' + file.name, async () => { await MFC_PROJECT.loadProject(file, handle); opened = true; });
    if (!opened) return;
    if (rest.length) MFC_UI.toast(`Opened ${file.name}. Open the other ${rest.length === 1 ? 'file' : rest.length + ' files'} one at a time.`);
  } catch (error) { MFC_UI.toast('Could not open ' + (handle.name || 'the file') + ': ' + error.message); }
}

export function installAppUpdate() {
  const el = button();
  if (el) el.addEventListener('click', applyUpdate);
  // Registered before main.js's own listener: once the user has confirmed the update, do not ask a second time.
  window.addEventListener('beforeunload', event => { if (reloading) event.stopImmediatePropagation(); });
  if ('launchQueue' in window && window.launchQueue && typeof window.launchQueue.setConsumer === 'function') window.launchQueue.setConsumer(openLaunched);

  if (testPage || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  const container = navigator.serviceWorker;
  // Another tab pressed "reload", or this one did: the new version now serves the files.
  container.addEventListener('controllerchange', () => {
    if (reloading) location.reload();
    else offerUpdate(null);
  });
  container.register('sw.js', { scope: './', updateViaCache: 'none' }).then(registration => {
    appUpdateState.registration = registration;
    // A version already downloaded and waiting (for example, from an earlier visit).
    if (registration.waiting && container.controller) offerUpdate(registration.waiting);
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        // The first installation is not an update: it only makes the next start work offline.
        if (worker.state === 'installed' && container.controller) offerUpdate(worker);
      });
    });
    let lastCheck = Date.now();
    const check = () => {
      if (Date.now() - lastCheck < 60 * 1000) return;
      lastCheck = Date.now();
      registration.update().catch(() => {}); // offline: nothing to do
    };
    setInterval(check, UPDATE_CHECK_MS);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  }).catch(error => { appUpdateState.error = error.message; });
}
