/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* My templates (P7-T8): the templates kept in this browser, in an IndexedDB database of their own. Each is
   kept as the text of its .fftemplate.json file, so saving it as a file later gives the same file. They
   hold no image data (js/layout/template-model.js) and never leave the browser; clearing the site data of
   the page deletes them, which the dialogs say (js/ui/templates.js).

   A record: { id, name, savedAt, text }. Names are unique, whatever their case. */

import { templateProblems } from '../layout/template-model.js';

const testId = new URLSearchParams(location.search).get('test');
const DB_NAME = 'FluoForge-templates-v1' + (testId ? '-test-' + testId.replace(/[^\w-]/g, '') : ''), STORE = 'templates';

/** The text of a template's file. */
export const templateText = t => JSON.stringify(t, null, 1);

let dbPromise = null;
function openDB() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined' || !indexedDB) { reject(new Error('this browser has no storage for them')); return; }
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); dbPromise = null; };
        db.onclose = () => { dbPromise = null; }; // the site data were cleared while the page was open
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('the storage is blocked by another tab'));
    });
    dbPromise.catch(() => { dbPromise = null; }); // tried again the next time
  }
  return dbPromise;
}
/** Closes the database; it is opened again when next used. */
export async function closeTemplateStore() { const db = await openDB(); db.close(); dbPromise = null; }
const finished = tx => new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
const key = name => String(name).trim().toLocaleLowerCase();

/** Reads every record and calls change(records, store) in the same transaction, so two tabs cannot both add a name. */
async function inOneStep(change) {
  const db = await openDB(), tx = db.transaction(STORE, 'readwrite'), store = tx.objectStore(STORE);
  const ended = finished(tx);
  let result, failure = null;
  const all = store.getAll();
  all.onsuccess = () => { try { result = change(all.result, store); } catch (e) { failure = e; tx.abort(); } };
  try { await ended; }
  catch (e) {
    if (failure) throw failure;
    if (e && e.name === 'QuotaExceededError') throw new Error('This browser has no room left for the template. Save it as a file instead.');
    throw e || new Error('The browser could not store the template. Save it as a file instead.');
  }
  return result;
}

/** Why templates cannot be kept in this browser, or '' when they can. */
export async function storeProblem() {
  try { await openDB(); return ''; } catch (e) { return (e && e.message) || 'its storage cannot be opened'; }
}

/** The templates, newest first: [{ id, name, savedAt, text, template, problem }]; problem says why one cannot be opened. */
export async function listTemplates() {
  const db = await openDB();
  const records = await new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
  });
  return records.sort((a, b) => b.savedAt - a.savedAt).map(r => {
    let template = null, problem = '';
    try { template = JSON.parse(r.text); problem = templateProblems(template).join(' '); } catch (_) { problem = 'Its content is damaged.'; }
    return { ...r, template, problem };
  });
}

/** Keeps a template. When its name is taken: { taken: that name } and nothing is stored, unless replace is true. */
export function storeTemplate(t, { replace = false } = {}) {
  return inOneStep((records, store) => {
    const same = records.find(r => key(r.name) === key(t.name));
    if (same && !replace) return { taken: same.name };
    const id = same ? same.id : 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    // Always later than the others, so the newest comes first even within one millisecond.
    const savedAt = Math.max(Date.now(), ...records.map(r => r.savedAt + 1));
    store.put({ id, name: t.name, savedAt, text: templateText(t) });
    return { id };
  });
}

/** Renames a template: in the list, and the figure and file made from it. */
export function renameTemplate(id, name) {
  const wanted = String(name).trim();
  return inOneStep((records, store) => {
    const record = records.find(r => r.id === id);
    if (!wanted) throw new Error('Give the template a name.');
    if (!record) throw new Error('This template is no longer in this browser.');
    const same = records.find(r => r.id !== id && key(r.name) === key(wanted));
    if (same) throw new Error(`My templates already has "${same.name}". Choose another name.`);
    const t = JSON.parse(record.text);
    t.name = wanted; t.docProps.name = wanted;
    store.put({ ...record, name: wanted, text: templateText(t) });
  });
}

/** Deletes a template from this browser (files saved from it are not touched). */
export const deleteTemplate = id => inOneStep((records, store) => { store.delete(id); });
