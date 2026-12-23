/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The action registry (PI-T9, P4-T2): one list of the editor's actions. The right-click menu, the menu bar
   (its items' labels, shortcuts, titles and availability), the keyboard shortcuts, the command palette
   (Ctrl+K) and the shortcut sheet (?) are all built from these entries.

   An action: {
     id:        stable name, kept in the preferences (never rename one);
     label:     text, or ctx => text;
     title:     tooltip, or ctx => text;
     group:     items of one group sit together; a separator goes between groups (right-click menu);
     option:    the name shown in Preferences ▸ Context menu;
     menu:      'default' (in the right-click menu until removed), 'optional' (added by the user) or false;
     applies:   ctx => whether it is shown for this selection;
     enabled:   ctx => whether it can run now (default: true);
     run:       ctx => does it; may return false to leave the key to the browser (Tab past the last object);
     entries:   ctx => [{ label, title, enabled, run }] instead of label/run, for an action shown as several items;
     -- P4-T2 --
     keys:      shortcuts as written in the menus, the first one shown there: 'Ctrl+S', 'Ctrl+Shift+]', 'V', '?';
     shortcut:  ctx => the shortcut to show in the right-click menu, when it depends on the selection;
     category:  'File', 'Edit', 'View', 'Arrange', 'Image', 'Export', 'Tools', 'Panels' or 'Canvas': where the
                palette and the shortcut sheet list it (an action without one is in neither);
     control:   id of the control it stands for: running it clicks the control, and it is available when the
                control is (not disabled, not hidden);
     gesture:   true for a line of the shortcut sheet that is not a command (a drag, a key held while dragging);
     palette:   false to keep it out of the palette (default: listed when it has a category);
     global:    its keys also work with no figure open (default: only with one);
     scope:     'canvas': its keys work only while the canvas has the keyboard focus;
     anywhere:  its keys also work while typing in a field;
     dispatch:  false when the browser's own handling does the work (Ctrl+V: the paste event);
     keepDefault: true to let the browser act too (Ctrl+C also copies to the clipboard).
   }
   ctx is what the action is about: { active, objects, images, point, copy } (js/image/display-settings.js contextOf). */

const actions = [];
const byId = new Map();

/** Adds an action (or replaces the one with the same id). Its place in the list is its place in the menu. */
export function registerAction(action) {
  if (!action || !action.id) throw new Error('An action needs an id');
  const at = actions.findIndex(a => a.id === action.id);
  if (at >= 0) actions[at] = action; else actions.push(action);
  byId.set(action.id, action);
  return action;
}

/** Takes an action away (a workspace deleted or renamed). */
export function unregisterAction(id) {
  const at = actions.findIndex(a => a.id === id);
  if (at >= 0) actions.splice(at, 1);
  byId.delete(id);
}

export const allActions = () => actions.slice();
export const actionById = id => byId.get(id) || null;
/** The ids of the actions the menu shows until the user changes it. */
export const defaultMenuIds = () => actions.filter(a => a.menu === 'default').map(a => a.id);
/** Every action the user can put in the menu, in menu order. */
export const menuOptions = () => actions.filter(a => a.menu === 'default' || a.menu === 'optional');

const value = (v, ctx) => (typeof v === 'function' ? v(ctx) : v);
/** The items an action gives for ctx: [{ id, group, label, title, enabled, run }] (empty when it does not apply). */
export function itemsOf(action, ctx) {
  try {
    if (action.applies && !action.applies(ctx)) return [];
    if (action.entries) return action.entries(ctx).map(e => ({ id: action.id, group: action.group, ...e }));
    return [{ id: action.id, group: action.group, label: value(action.label, ctx), title: value(action.title, ctx),
      enabled: action.enabled ? !!action.enabled(ctx) : true, run: () => action.run(ctx) }];
  } catch (error) {
    console.error(error); // one broken action must not take the whole menu with it
    return [];
  }
}

/** The menu's items for ctx, in registry order, for the chosen action ids. */
export function menuItems(ctx, ids) {
  const chosen = new Set(ids);
  return actions.filter(a => (a.menu === 'default' || a.menu === 'optional') && chosen.has(a.id)).flatMap(a => itemsOf(a, ctx));
}

// ---------------- shortcuts (P4-T2) ----------------
const CODES = { '[': 'BracketLeft', ']': 'BracketRight', ',': 'Comma', '.': 'Period', '-': 'Minus', '=': 'Equal', '/': 'Slash', '\\': 'Backslash', ';': 'Semicolon', "'": 'Quote', '`': 'Backquote' };
/** Characters typed with Shift on common layouts: their shortcut does not name Shift, and Shift is not checked. */
const SHIFTED = new Set(['?', '+', '_', '*', ':', '!', '@', '#', '%', '&', '(', ')', '{', '}', '|', '"', '<', '>', '~']);

/** 'Ctrl+Shift+]' → { ctrl, shift, alt, key }. */
export function parseKey(spec) {
  const parts = spec.split('+'), key = parts.pop() || '+';
  return { ctrl: parts.includes('Ctrl'), shift: parts.includes('Shift'), alt: parts.includes('Alt'), key };
}
/** Whether a keydown event is the shortcut `spec`. Letters ignore case; brackets, digits and the like also
    match by their place on the keyboard, so Ctrl+Shift+] and Shift+2 work whatever character Shift makes. */
export function keyMatches(spec, event) {
  const k = parseKey(spec);
  if (k.ctrl !== !!(event.ctrlKey || event.metaKey)) return false;
  const altGraph = event.getModifierState && event.getModifierState('AltGraph');
  if (!altGraph && k.alt !== !!event.altKey) return false;
  const single = k.key.length === 1;
  if (!(single && SHIFTED.has(k.key)) && k.shift !== !!event.shiftKey) return false;
  if (!single) return event.key === k.key;
  if (event.key && event.key.toLowerCase() === k.key.toLowerCase()) return true;
  const code = /^[a-z]$/i.test(k.key) ? 'Key' + k.key.toUpperCase() : /^\d$/.test(k.key) ? 'Digit' + k.key : CODES[k.key];
  return !!code && event.code === code;
}
/** The first action (in registry order) one of whose shortcuts is this keydown event, or null. */
export function actionForKey(event, accept = () => true) {
  return actions.find(a => !a.gesture && a.keys && a.keys.some(spec => keyMatches(spec, event)) && accept(a)) || null;
}
/** A shortcut as the menus show it: the minus key as a minus sign. */
export const keyText = spec => spec.replace(/(^|\+)-$/, '$1−');
/** The shortcut shown next to an action in the menus ('' when it has none). */
export const shortcutText = action => (action && action.keys && action.keys.length ? keyText(action.keys[0]) : '');
/** The action's shortcuts for aria-keyshortcuts ('Ctrl+S' → 'Control+S'). */
export const ariaKeys = action => (action && action.keys ? action.keys.filter(k => !/ /.test(k)).map(k => k.replace(/Ctrl\+/g, 'Control+')).join(' ') : '');

/** Whether a control can be used now: not disabled, and not inside something hidden (a closed menu does not count). */
export function controlAvailable(target) {
  if (!target || target.disabled) return false;
  for (let el = target; el && el !== document.body; el = el.parentElement)
    if (el.classList.contains('hidden') && !el.classList.contains('menu-list')) return false;
  return true;
}
/** Whether the action can run now, for ctx. */
export function actionAvailable(action, ctx) {
  if (!action || action.gesture) return false;
  try {
    if (action.control && !controlAvailable(document.getElementById(action.control))) return false;
    if (action.applies && !action.applies(ctx)) return false;
    if (action.enabled && !action.enabled(ctx)) return false;
    return !!(action.control || action.run);
  } catch (error) { console.error(error); return false; }
}
/** Runs the action: clicks its control, or calls run(ctx). Returns what run returned. A control in a closed
    menu moves the focus to that menu's button when clicked; it goes back where it was unless a dialog took it. */
export function runAction(action, ctx) {
  if (action.control) {
    const back = document.activeElement;
    document.getElementById(action.control).click();
    const now = document.activeElement;
    if (now !== back && now && now.classList.contains('menu-button') && !document.querySelector('.modal-backdrop')) {
      if (back && back !== document.body && back.isConnected) back.focus({ preventScroll: true }); else now.blur();
    }
    return undefined;
  }
  return action.run(ctx);
}
/** The label of an action for ctx (a function label gets ctx). */
export const labelOf = (action, ctx) => value(action.label, ctx);
export const titleOf = (action, ctx) => value(action.title, ctx);
