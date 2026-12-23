/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Workspaces (P7-T9): panel layouts saved under a name, in View ▸ Workspace. A workspace holds where each
   panel is, their order, the left side as icons, the widths of both sides (js/ui/dock.js) and the folded
   panels; not the theme. Default is built in: today's layout with every panel unfolded. The layout in use
   is remembered as before; moving a panel never changes a saved workspace, whose name then says "changed".

   Kept in this browser (localStorage "fluoforge-workspaces"): { version, current, items: [{ name, layout,
   collapsed }] }, read again each time, so two tabs agree. As a file (.ffworkspace.json): { format:
   'fluoforge-workspace', version, name, appVersion, layout, collapsed }. What a newer version added to
   either is kept, and left out when the workspace is used. */

import { actionById, registerAction, unregisterAction } from '../core/actions.js';
import { getAppVersion } from '../core/state.js';
import { askInPlace, button, el, footer, saveTextFile, trapKeys, whereSaved } from './dialog-parts.js';
import { applyPanelLayout, cleanLayout, PANEL_IDS, panelLayout, resetPanelLayout } from './dock.js';
import { icon } from './icons.js';

const STORE = 'fluoforge-workspaces', FOLDED = 'fluoforge-collapsed-panels';
export const DEFAULT = 'Default', WORKSPACE_FORMAT = 'fluoforge-workspace', WORKSPACE_VERSION = 1;
const EXTENSION = '.ffworkspace.json';
const WHAT_IT_HOLDS = 'A workspace holds where each panel is, their order, the widths of the sides and which panels are folded. It does not hold the theme or anything of the figure.';
const WARNING = 'Workspaces are kept in this browser and are deleted if you clear its site data (cache, cookies and site data). Export them as files to keep them.';

const $ = id => document.getElementById(id);
const key = name => String(name).trim().toLocaleLowerCase();
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

// ---------------- the list ----------------
function read() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (_) { /* A damaged list starts again. */ }
  if (!isObject(saved)) saved = {};
  const items = (Array.isArray(saved.items) ? saved.items : []).filter(w => isObject(w) && typeof w.name === 'string' && w.name.trim() && isObject(w.layout));
  return { ...saved, version: Math.max(WORKSPACE_VERSION, Number(saved.version) || 0), current: typeof saved.current === 'string' ? saved.current : DEFAULT, items };
}
function write(store) {
  try { localStorage.setItem(STORE, JSON.stringify(store)); }
  catch (_) { throw new Error('This browser could not store the workspace. Its storage is full or blocked.'); }
  listCommands(store);
}
const find = (store, name) => store.items.find(w => key(w.name) === key(name)) || null;
function folded() {
  try { const ids = JSON.parse(localStorage.getItem(FOLDED) || '[]'); return Array.isArray(ids) ? ids : []; } catch (_) { return []; }
}
/** What a workspace looks like in this version, to compare two of them. */
const shape = w => JSON.stringify([cleanLayout(w.layout), PANEL_IDS.filter(id => Array.isArray(w.collapsed) && w.collapsed.includes(id))]);
const now = () => ({ layout: panelLayout(), collapsed: PANEL_IDS.filter(id => folded().includes(id)) });

/** The workspaces, Default first: [{ name, current, changed }]; changed: the panels were moved since it was chosen. */
export function listWorkspaces() {
  const store = read(), used = find(store, store.current), at = shape(now());
  return [{ name: DEFAULT, current: !used, changed: !used && at !== shape({}) },
    ...store.items.map(w => ({ name: w.name, current: w === used, changed: w === used && at !== shape(w) }))];
}
/** A name to save under, trimmed; throws when it cannot be one. */
function checkedName(name) {
  const wanted = String(name).trim();
  if (!wanted) throw new Error('Give the workspace a name.');
  if (key(wanted) === key(DEFAULT)) throw new Error('Default is the built-in workspace and cannot be replaced. Choose another name.');
  return wanted;
}
function put(store, item) {
  const same = find(store, item.name);
  if (same) store.items[store.items.indexOf(same)] = item; else store.items.push(item);
}

/** Uses a workspace: every panel goes where it says. */
export function useWorkspace(name) {
  if (key(name) === key(DEFAULT)) { resetPanelLayout(); return; } // which says so with mfc:panels-reset
  const store = read(), w = find(store, name);
  if (!w) throw new Error(`The workspace "${name}" is no longer in this browser.`);
  applyPanelLayout(w.layout);
  const closed = Array.isArray(w.collapsed) ? w.collapsed : [];
  for (const id of PANEL_IDS) if ($(id)) MFC_UI.setPanelExpanded($(id), !closed.includes(id));
  write({ ...store, current: w.name });
  MFC_UI.toast(`Workspace "${w.name}".`);
}
/** Saves the layout in use. When the name is taken: { taken: that name } and nothing is saved, unless replace is true. */
export function saveWorkspace(name, { replace = false } = {}) {
  const wanted = checkedName(name), store = read(), same = find(store, wanted);
  if (same && !replace) return { taken: same.name };
  put(store, { name: wanted, ...now() });
  write({ ...store, current: wanted });
  return {};
}
export function renameWorkspace(name, to) {
  const wanted = checkedName(to), store = read(), w = find(store, name), same = find(store, wanted);
  if (!w) throw new Error(`The workspace "${name}" is no longer in this browser.`);
  if (same && same !== w) throw new Error(`There is already a workspace "${same.name}". Choose another name.`);
  const current = find(store, store.current) === w ? wanted : store.current;
  w.name = wanted;
  write({ ...store, current });
}
/** Deletes a workspace. The panels stay where they are; when it was the one in use, Default is, changed. */
export function deleteWorkspace(name) {
  const store = read(), w = find(store, name);
  if (!w) return;
  const current = find(store, store.current) === w ? DEFAULT : store.current;
  write({ ...store, current, items: store.items.filter(x => x !== w) });
}

// ---------------- files ----------------
/** The text of a workspace's file. */
export function workspaceText(name) {
  const w = find(read(), name);
  if (!w) throw new Error(`The workspace "${name}" is no longer in this browser.`);
  return JSON.stringify({ ...w, format: WORKSPACE_FORMAT, version: Math.max(WORKSPACE_VERSION, Number(w.version) || 0), appVersion: getAppVersion() }, null, 1);
}
/** The workspace of a file's text; throws, saying why, when it is not one. */
export function parseWorkspace(text, filename) {
  let f;
  try { f = JSON.parse(text); } catch (_) { throw new Error(`${filename} is not a workspace file (it is not JSON).`); }
  if (!isObject(f) || f.format !== WORKSPACE_FORMAT) throw new Error(`${filename} is not a FluoForge workspace.`);
  const ids = v => v === undefined || (Array.isArray(v) && v.every(id => typeof id === 'string'));
  if (!(f.version >= 1) || typeof f.name !== 'string' || !f.name.trim() || !isObject(f.layout) || !ids(f.layout.left) || !ids(f.layout.right) || !ids(f.collapsed))
    throw new Error(`${filename} is damaged: its panel layout cannot be read.`);
  const { format, appVersion, version, ...w } = f;
  const name = w.name.trim().slice(0, 60);
  return { ...w, ...(version > WORKSPACE_VERSION ? { version } : {}), name: key(name) === key(DEFAULT) ? name + ' (imported)' : name };
}
/** Adds a workspace read from a file. When its name is taken: { taken } and nothing is added, unless replace is true. */
export function addWorkspace(w, { replace = false } = {}) {
  const store = read(), same = find(store, w.name);
  if (same && !replace) return { taken: same.name };
  put(store, w); write(store);
  return {};
}

// ---------------- the View menu and the command palette ----------------
let listed = [];
/** One command for each workspace, for the palette. */
function listCommands(store = read()) {
  listed.forEach(unregisterAction);
  const rank = actionById('view.workspace-save').rank;
  listed = [DEFAULT, ...store.items.map(w => w.name)].map((name, i) => registerAction({ id: 'view.workspace.' + key(name), category: 'View', menu: false, global: true,
    rank: rank - 1 + (i + 1) / (store.items.length + 2), label: name, long: 'Workspace: ' + name, title: 'Put the panels where this workspace has them', run: () => choose(name) }).id);
}
function choose(name) { try { useWorkspace(name); } catch (e) { MFC_UI.toast(e.message, { kind: 'warning' }); } }
function renderMenu() {
  $('view-workspaces').replaceChildren($('menu-workspaces-heading'), ...listWorkspaces().map(w => {
    const item = el('button'); item.type = 'button'; item.dataset.workspace = w.name;
    item.setAttribute('role', 'menuitemradio'); item.setAttribute('aria-checked', String(w.current));
    item.title = w.changed ? `${w.name}: the panels were changed since. Choose it to put them back; Save workspace as… keeps the change` :
      w.name === DEFAULT ? 'The built-in workspace: every panel where it was at first, unfolded' : `Put the panels where "${w.name}" has them`;
    item.append(icon('i-check', 'icon menu-check'), el('span', 'menu-label workspace-name', w.name));
    if (w.changed) item.append(el('span', 'menu-suffix', '(changed)'));
    item.addEventListener('click', () => choose(w.name));
    return item;
  }));
}

// ---------------- the dialogs ----------------
/** A dialog with a title; returns { dialog, done }. */
function openDialog(tag, id, heading) {
  const opener = document.activeElement;
  const backdrop = el('div', 'modal-backdrop workspace-backdrop'), dialog = el(tag, 'modal template-modal workspace-modal');
  dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-labelledby', id);
  const title = el('h2', null, heading); title.id = id;
  dialog.append(title); backdrop.append(dialog); document.body.append(backdrop);
  const done = () => { if (!backdrop.isConnected) return; backdrop.remove(); if (opener && opener.focus) opener.focus(); };
  backdrop.addEventListener('click', e => { if (e.target === backdrop) done(); });
  trapKeys(backdrop, dialog, done);
  return { dialog, done };
}
const alertLine = () => { const p = el('p', 'export-error'); p.setAttribute('role', 'alert'); return p; };

/** View ▸ Workspace ▸ Save workspace as…. */
export function showSaveWorkspaceDialog() {
  if (document.querySelector('.workspace-backdrop')) return;
  const { dialog, done } = openDialog('form', 'workspace-save-title', 'Save workspace as');
  dialog.noValidate = true;
  const current = listWorkspaces().find(w => w.current);
  const name = el('input'); name.type = 'text'; name.id = 'workspace-name'; name.maxLength = 60; name.value = current.name === DEFAULT ? '' : current.name;
  name.title = 'The name shown in View ▸ Workspace'; name.autocomplete = 'off';
  const label = el('label', 'export-field'); label.title = name.title; label.append(el('span', null, 'Name'), name);
  const error = alertLine(), question = el('div'); question.hidden = true;
  const cancel = button('workspace-save-cancel', 'Cancel', 'Close without saving (Esc)');
  const ok = el('button', 'primary-button', 'Save'); ok.type = 'submit'; ok.id = 'workspace-save-ok'; ok.title = 'Save the panel layout in use under this name';
  const buttons = el('div', 'btn-row'); buttons.append(cancel, ok);
  dialog.append(el('p', 'hint', WHAT_IT_HOLDS), label, el('p', 'template-warning', WARNING), footer(error, question, buttons));
  const save = replace => {
    const { taken } = saveWorkspace(name.value, { replace });
    if (taken) {
      askInPlace(question, { text: `There is already a workspace "${taken}". Replace it?`, yes: 'Replace', yesTitle: 'Replace it with the layout in use',
        onYes: async () => save(true), onCancel: () => { name.focus(); name.select(); } });
      return;
    }
    done();
    MFC_UI.toast(`Saved the workspace "${name.value.trim()}". To use it: View ▸ Workspace.`);
  };
  const clear = () => { error.textContent = ''; question.replaceChildren(); question.hidden = true; };
  dialog.addEventListener('submit', e => { e.preventDefault(); clear(); try { save(false); } catch (err) { error.textContent = err.message; name.focus(); } });
  name.addEventListener('input', clear);
  cancel.addEventListener('click', done);
  name.focus(); name.select();
}

/** View ▸ Workspace ▸ Manage workspaces…: Rename, Delete and Export… for each, and Import…. */
export function showManageWorkspacesDialog() {
  if (document.querySelector('.workspace-backdrop')) return;
  const { dialog, done } = openDialog('div', 'workspace-manage-title', 'Manage workspaces');
  const list = el('ul', 'workspace-list'), none = el('p', 'hint', 'None saved yet. To add one: arrange the panels, then View ▸ Workspace ▸ Save workspace as….');
  const error = alertLine(), question = el('div'); question.hidden = true;
  const bring = button('workspace-import', 'Import…', 'Add a workspace from a file saved with Export… (.ffworkspace.json)');
  const close = button('workspace-manage-close', 'Close', 'Close (Esc)');
  const buttons = el('div', 'btn-row'); buttons.append(bring, close);
  dialog.append(el('p', 'hint', WHAT_IT_HOLDS), list, none, el('p', 'template-warning', WARNING), footer(error, question, buttons));
  const focusRow = (name, what) => { const row = [...list.children].find(li => li.dataset.workspace === name); (row ? row.querySelector(what) : bring).focus(); };
  const row = w => {
    const li = el('li', 'template-item workspace-item'); li.dataset.workspace = w.name;
    const head = el('div', 'workspace-row'), text = el('span', 'workspace-name', w.name), actions = el('div', 'template-actions'), box = el('div');
    box.hidden = true;
    if (w.current) text.append(el('span', 'hint', w.changed ? ' in use, changed' : ' in use'));
    const out = button(null, 'Export…', `Save ${w.name} as a .ffworkspace.json file`, 'workspace-export');
    const rename = button(null, 'Rename', `Rename ${w.name}`, 'workspace-rename'), remove = button(null, 'Delete', `Delete ${w.name} from this browser (asks first)`, 'workspace-delete');
    for (const b of [out, rename, remove]) b.setAttribute('aria-label', `${b.textContent} (${w.name})`);
    actions.append(out, rename, remove); head.append(text, actions); li.append(head, box);
    const ask = (from, q) => { error.textContent = ''; actions.hidden = true; askInPlace(box, { ...q, onCancel: () => { actions.hidden = false; from.focus(); } }); };
    out.addEventListener('click', async () => {
      error.textContent = '';
      try {
        const file = await saveTextFile({ name: w.name, text: workspaceText(w.name), extension: EXTENSION, pickerExtension: '.json', description: 'FluoForge workspace', fallback: 'workspace' });
        if (file) MFC_UI.toast(`Saved the workspace "${w.name}" ${whereSaved(file)}`);
      } catch (e) { error.textContent = e.message; }
      if (out.isConnected) out.focus();
    });
    rename.addEventListener('click', () => ask(rename, { text: 'New name', value: w.name, yes: 'Rename', yesTitle: 'Give the workspace this name (Enter)',
      onYes: async value => { renameWorkspace(w.name, value); fill(); focusRow(value.trim(), '.workspace-rename'); } }));
    remove.addEventListener('click', () => ask(remove, { text: `Delete the workspace "${w.name}" from this browser? The panels stay where they are now. Files exported from it are not touched.`, yes: 'Delete', yesTitle: 'Delete the workspace',
      onYes: async () => {
        const at = [...list.children].indexOf(li);
        deleteWorkspace(w.name); fill();
        const next = list.children[Math.min(at, list.children.length - 1)]; // the keyboard stays in the list
        (next ? next.querySelector('.workspace-delete') : bring).focus();
      } }));
    return li;
  };
  const fill = () => { list.replaceChildren(...listWorkspaces().slice(1).map(row)); none.hidden = list.children.length > 0; list.hidden = !none.hidden; };
  const add = (w, replace) => {
    const { taken } = addWorkspace(w, { replace });
    if (taken) {
      askInPlace(question, { text: `There is already a workspace "${taken}". Replace it with the one from the file?`, yes: 'Replace', yesTitle: 'Replace the workspace kept in this browser',
        onYes: async () => add(w, true), onCancel: () => bring.focus() });
      return;
    }
    question.replaceChildren(); question.hidden = true;
    fill(); focusRow(w.name, '.workspace-export');
    MFC_UI.toast(`Imported the workspace "${w.name}". To use it: View ▸ Workspace.` + (w.version > WORKSPACE_VERSION ? ' It was made by a newer FluoForge: what this version does not know is kept in it, but not used.' : ''));
  };
  bring.addEventListener('click', () => {
    const input = $('workspace-input');
    input.onchange = async () => {
      const file = input.files && input.files[0]; input.value = '';
      if (!file) return;
      error.textContent = ''; question.replaceChildren(); question.hidden = true;
      try { add(parseWorkspace(await file.text(), file.name), false); } catch (e) { error.textContent = e.message; }
    };
    input.click();
  });
  close.addEventListener('click', done);
  fill();
  (list.querySelector('button') || bring).focus();
}

/** View ▸ Workspace. */
export function installWorkspaces() {
  listCommands(); renderMenu();
  $('menu-view').closest('.menu').addEventListener('menu:open', renderMenu);
  $('view-workspace-save').addEventListener('click', showSaveWorkspaceDialog);
  $('view-workspace-manage').addEventListener('click', showManageWorkspacesDialog);
  document.addEventListener('mfc:panels-reset', () => { try { write({ ...read(), current: DEFAULT }); } catch (_) { /* Nothing can be stored: Default is what there is. */ } });
  window.addEventListener('storage', e => { if (e.key === STORE || e.key === null) listCommands(); }); // saved in another tab
}
