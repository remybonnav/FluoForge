/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Recent projects (P4-T3): the project files opened or saved through the File System Access API, newest
   first, listed on the empty screen. A file is remembered by its handle, kept in IndexedDB in this browser
   only; nothing about it leaves the browser. Browsers without that API (Firefox, Safari) cannot reopen a
   file without the file picker, so the list is not shown there.

   js/project.js announces each file it opens or saves with a handle by the page event mfc:project-file
   ({ handle, name }). */

import { icon } from './icons.js';

const testId = new URLSearchParams(location.search).get('test');
const DB_NAME = 'FluoForge-recent-v1' + (testId ? '-test-' + testId.replace(/[^\w-]/g, '') : ''), STORE = 'recent';
export const RECENT_LIMIT = 8;

/** True where a remembered file can be opened again: the File System Access API and IndexedDB. */
export const recentSupported = () => typeof window.showOpenFilePicker === 'function' && typeof indexedDB !== 'undefined';

let dbPromise = null;
function openDB() {
  if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => { request.result.onversionchange = () => request.result.close(); resolve(request.result); };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('The list of recent projects is blocked by another tab.'));
  });
  return dbPromise;
}
const done = request => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
const finished = tx => new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });

/** The remembered files, newest first: [{ id, name, handle, openedAt }]. */
export async function listRecent() {
  if (!recentSupported()) return [];
  const db = await openDB();
  const all = await done(db.transaction(STORE).objectStore(STORE).getAll());
  return all.sort((a, b) => b.openedAt - a.openedAt);
}

/** Remembers a file (or moves it to the top), keeping the newest RECENT_LIMIT. */
export async function rememberRecent(handle, name = handle && handle.name) {
  if (!recentSupported() || !handle || handle.kind !== 'file') return;
  const entries = await listRecent();
  let same = null;
  for (const entry of entries) {
    try { if (await entry.handle.isSameEntry(handle)) { same = entry; break; } } catch (_) { /* a handle that cannot be compared is another file */ }
  }
  const entry = { id: same ? same.id : 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), name: name || 'project', handle, openedAt: Date.now() };
  const kept = [entry, ...entries.filter(e => e !== same)].slice(0, RECENT_LIMIT), dropped = entries.filter(e => e !== same && !kept.includes(e));
  const db = await openDB(), tx = db.transaction(STORE, 'readwrite'), store = tx.objectStore(STORE);
  store.put(entry);
  dropped.forEach(e => store.delete(e.id));
  await finished(tx);
}

/** Forgets a file (the file itself is not touched). */
export async function forgetRecent(id) {
  const db = await openDB(), tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).delete(id);
  await finished(tx);
}

/** Opens a remembered file. The browser asks for permission the first time in a session. */
export async function openRecent(entry) {
  let permission = entry.handle.queryPermission ? await entry.handle.queryPermission({ mode: 'readwrite' }) : 'granted';
  if (permission !== 'granted' && entry.handle.requestPermission) permission = await entry.handle.requestPermission({ mode: 'readwrite' });
  if (permission !== 'granted') throw new Error(`FluoForge was not allowed to open ${entry.name}. Use File ▸ Open project… to choose it.`);
  let file;
  try { file = await entry.handle.getFile(); }
  catch (error) {
    if (error.name === 'NotFoundError') throw new Error(`${entry.name} was moved, renamed or deleted. Use File ▸ Open project… to find it, or remove it from the list.`);
    throw error;
  }
  await MFC_PROJECT.replaceFigure('opening another project', () => MFC_PROJECT.loadProject(file, entry.handle));
}

function ago(time) {
  const minutes = Math.round((Date.now() - time) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(time).toLocaleDateString();
}

/** Fills the list on the empty screen (#recent-projects). */
export async function renderRecent() {
  const section = document.getElementById('recent-projects'), list = document.getElementById('recent-list');
  if (!section || !list) return;
  let entries = [];
  try { entries = await listRecent(); } catch (_) { entries = []; }
  section.hidden = !entries.length;
  list.replaceChildren(...entries.map(entry => {
    const li = document.createElement('li'); li.className = 'recent-item'; li.dataset.recentId = entry.id;
    const open = document.createElement('button'); open.type = 'button'; open.className = 'recent-open';
    const name = document.createElement('span'); name.className = 'recent-name'; name.textContent = entry.name;
    const when = document.createElement('span'); when.className = 'recent-when'; when.textContent = ago(entry.openedAt);
    open.append(name, when);
    open.title = `Open ${entry.name} (last opened or saved ${new Date(entry.openedAt).toLocaleString()})`;
    open.addEventListener('click', async () => {
      try { await openRecent(entry); }
      catch (error) { if (error.name !== 'AbortError') MFC_UI.toast(error.message); }
    });
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'icon-btn recent-remove';
    remove.title = `Remove ${entry.name} from this list (the file is not deleted)`; remove.setAttribute('aria-label', `Remove ${entry.name} from the list`);
    remove.append(icon('i-close'));
    remove.addEventListener('click', async () => {
      const next = li.nextElementSibling || li.previousElementSibling;
      await forgetRecent(entry.id);
      await renderRecent();
      // Keep the keyboard on the list: the next entry's remove button, or the first button of the screen.
      const target = next && document.querySelector(`[data-recent-id="${next.dataset.recentId}"] .recent-remove`);
      (target || document.getElementById('empty-create-document')).focus();
    });
    li.append(open, remove);
    return li;
  }));
}

document.addEventListener('mfc:project-file', event => {
  const { handle, name } = event.detail || {};
  rememberRecent(handle, name).then(renderRecent).catch(() => { /* the list is a convenience: the project itself is fine */ });
});
renderRecent();
