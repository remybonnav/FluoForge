/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The command palette (Ctrl+K) and the shortcut sheet (?), P4-T2. Both are built, each time they open, from the
   action registry (js/core/actions.js), which the menus and the keyboard also use: a command is listed under
   its menu with its shortcut, and nothing is listed that the registry does not have.

   Palette: type part of a command's name (or its menu, or its shortcut); ↑ ↓ choose, Enter runs, Esc closes.
   Commands that cannot run now (nothing selected, no figure open…) are listed greyed out. */

import { actionAvailable, allActions, keyText, labelOf, runAction, titleOf } from '../core/actions.js';
import { contextOf } from '../image/display-settings.js';
import { icon } from './icons.js';

export const CATEGORIES = ['File', 'Edit', 'View', 'Arrange', 'Image', 'Export', 'Tools', 'Panels', 'Canvas'];
const order = a => CATEGORIES.indexOf(a.category);
/** Menu order: by category, then by the command's rank (js/ui/commands.js); stable for the rest. */
const byMenu = (a, b) => order(a) - order(b) || (a.rank ?? 1e9) - (b.rank ?? 1e9);

function context() {
  try { return contextOf(); } catch (_) { return { active: null, objects: [], images: [], point: null, copy: null }; }
}
/** The commands of the palette, in menu order: every action with a category that is not a gesture. */
export function paletteCommands() {
  return allActions().filter(a => a.category && !a.gesture && a.palette !== false).sort(byMenu);
}
/** The lines of the shortcut sheet: every action with a category and a shortcut, gestures included. */
export function sheetEntries() {
  return allActions().filter(a => a.category && a.keys && a.keys.length).sort(byMenu);
}
const longLabel = (a, ctx) => a.long || labelOf(a, ctx);
const available = (a, ctx) => actionAvailable(a, ctx) && (a.global || MFC.hasDocument);

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function closeOthers() { document.querySelectorAll('.palette-backdrop, .shortcuts-backdrop').forEach(b => b.remove()); }

/** Opens the command palette. */
export function openPalette() {
  if (document.querySelector('.palette-backdrop')) return null;
  closeOthers();
  const opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  const ctx = context();
  const entries = paletteCommands().map(a => ({ action: a, label: longLabel(a, ctx), category: a.category, keys: (a.keys || []).map(keyText).join(' · '),
    title: titleOf(a, ctx) || '', available: available(a, ctx) }));
  const backdrop = el('div', 'modal-backdrop palette-backdrop');
  const dialog = el('div', 'modal palette-modal');
  dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-label', 'Command palette');
  const input = el('input', 'palette-input');
  Object.assign(input, { type: 'text', id: 'palette-input', placeholder: 'Type a command…', title: 'Type part of a command\'s name, its menu or its shortcut; ↑ ↓ to choose, Enter to run, Esc to close', autocomplete: 'off', spellcheck: false });
  input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-expanded', 'true'); input.setAttribute('aria-controls', 'palette-list');
  input.setAttribute('aria-label', 'Command');
  const list = el('ul', 'palette-list'); list.id = 'palette-list'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Commands');
  const status = el('p', 'palette-status hint'); status.setAttribute('role', 'status');
  dialog.append(input, list, status); backdrop.append(dialog);
  let shown = [], at = 0;

  const close = () => { backdrop.remove(); if (opener && opener.isConnected) opener.focus({ preventScroll: true }); };
  function mark() {
    [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === at)));
    const li = list.children[at];
    if (li) { input.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
  }
  function render() {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    const match = e => words.every(w => `${e.category} ${e.label} ${e.keys}`.toLowerCase().includes(w));
    shown = entries.filter(match);
    shown = [...shown.filter(e => e.available), ...shown.filter(e => !e.available)];
    list.replaceChildren(...shown.map((e, i) => {
      const li = el('li', 'palette-option'); li.id = 'palette-opt-' + i; li.setAttribute('role', 'option');
      li.dataset.action = e.action.id; li.title = e.title;
      if (!e.available) li.setAttribute('aria-disabled', 'true');
      li.append(el('span', 'palette-category', e.category), el('span', 'palette-label', e.label));
      if (e.keys) li.append(el('kbd', 'palette-keys', e.keys));
      li.addEventListener('pointermove', () => { if (at !== i) { at = i; mark(); } });
      li.addEventListener('click', () => choose(i));
      return li;
    }));
    at = 0; mark();
    status.textContent = shown.length ? `${shown.length} command${shown.length > 1 ? 's' : ''}` + (shown.some(e => !e.available) ? '; greyed out: not available now' : '') : 'No command matches.';
  }
  function choose(i) {
    const e = shown[i];
    if (!e) return;
    if (!e.available) { status.textContent = `${e.label} is not available now${MFC.hasDocument || e.action.global ? ' (nothing it applies to is selected)' : ' (open or create a figure first)'}.`; return; }
    close();
    runAction(e.action, context());
  }
  input.addEventListener('input', render);
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (shown.length) { at = (at + (event.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length; mark(); }
    } else if (event.key === 'PageDown' || event.key === 'PageUp') {
      event.preventDefault();
      if (shown.length) { at = Math.max(0, Math.min(shown.length - 1, at + (event.key === 'PageDown' ? 8 : -8))); mark(); }
    } else if (event.key === 'Enter') { event.preventDefault(); choose(at); }
    else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    else if (event.key === 'Tab') event.preventDefault(); // the focus stays in the palette
  });
  backdrop.addEventListener('pointerdown', event => { if (event.target === backdrop) close(); });
  document.body.append(backdrop);
  render();
  input.focus();
  return dialog;
}

/** Opens the shortcut sheet: every shortcut and gesture, by menu. */
export function openShortcutSheet() {
  if (document.querySelector('.shortcuts-backdrop')) return null;
  closeOthers();
  const opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  const ctx = context();
  const backdrop = el('div', 'modal-backdrop shortcuts-backdrop');
  const dialog = el('div', 'modal shortcuts-modal');
  dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-labelledby', 'shortcuts-title');
  const head = el('div', 'dialog-head'), title = el('h2', null, 'Keyboard shortcuts'); title.id = 'shortcuts-title';
  const closeX = el('button', 'icon-btn'); closeX.type = 'button'; closeX.id = 'shortcuts-close'; closeX.title = 'Close (Esc)'; closeX.setAttribute('aria-label', 'Close');
  closeX.append(icon('i-close'));
  head.append(title, closeX);
  const note = el('p', 'hint', 'On a Mac, Ctrl is ⌘. The command palette (Ctrl+K) finds every command by name.');
  const body = el('div', 'shortcuts-body'); body.tabIndex = 0; body.setAttribute('role', 'region'); body.setAttribute('aria-label', 'Shortcuts, by menu');
  const entries = sheetEntries();
  for (const category of CATEGORIES) {
    const rows = entries.filter(a => a.category === category);
    if (!rows.length) continue;
    const section = el('section', 'shortcuts-section'), h = el('h3', null, category), table = el('table', 'shortcuts-table');
    table.setAttribute('aria-label', category);
    for (const a of rows) {
      const tr = el('tr'), name = el('td', 'shortcuts-label', longLabel(a, ctx)), keys = el('td', 'shortcuts-keys');
      tr.dataset.action = a.id;
      a.keys.forEach((k, i) => { if (i) keys.append(document.createTextNode(' or ')); keys.append(el('kbd', null, keyText(k))); });
      tr.append(name, keys); table.append(tr);
    }
    section.append(h, table); body.append(section);
  }
  dialog.append(head, note, body); backdrop.append(dialog);
  const close = () => { backdrop.remove(); if (opener && opener.isConnected) opener.focus({ preventScroll: true }); };
  closeX.addEventListener('click', close);
  backdrop.addEventListener('pointerdown', event => { if (event.target === backdrop) close(); });
  backdrop.addEventListener('keydown', event => {
    if (event.key === 'Escape' || event.key === '?') { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (event.key !== 'Tab') return;
    // Keep keyboard focus inside the sheet: its list (to scroll with the arrows) and its Close button.
    event.preventDefault();
    (document.activeElement === closeX ? body : closeX).focus();
  });
  document.body.append(backdrop);
  body.focus();
  return dialog;
}
