/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Menus (P4-T1): the menu bar (File, Edit, View, Arrange, Image, Export), the colour-vision button and
   the options bar's Align and Display. A menu is a `.menu` holding a `.menu-button` and its `.menu-list`
   (hidden with the class `hidden` while closed).

   Mouse: a click opens or closes a menu; with a menu-bar menu open, pointing at another opens that one;
   a click elsewhere closes it; choosing an item closes it.
   Keyboard (WAI-ARIA menu bar): ← and → move along the menu bar, ↓ / Enter / Space open a menu on its
   first item (↑ on its last), ↑ ↓ Home End move in a menu, ← → go to the next menu, Esc closes it and
   goes back to its button, Tab closes it.

   An item with data-proxy="<id>" does what the control <id> does (a click on it), and is available only
   when that control is: not disabled, not hidden. The lists are checked each time a menu opens. */

const $ = id => document.getElementById(id);
const menus = () => [...document.querySelectorAll('.menu')].filter(m => m.querySelector(':scope > .menu-button') && m.querySelector(':scope > .menu-list'));
const parts = menu => ({ button: menu.querySelector(':scope > .menu-button'), list: menu.querySelector(':scope > .menu-list') });
const barButtons = () => [...document.querySelectorAll('[role=menubar] > .menu > .menu-button')];
const inMenubar = menu => !!menu.closest('[role=menubar]');
const items = list => [...list.querySelectorAll('[role^=menuitem]')].filter(item => !item.disabled && item.getClientRects().length > 0);

/** The control to give the focus back to after a dialog opened from `el`: the menu's button when `el` is a menu item. */
export function menuOwner(el) {
  const menu = el && el.closest('.menu-list') && el.closest('.menu');
  return menu ? parts(menu).button : el;
}

/** Whether the control an item stands for can be used now: not disabled, and not in something hidden (a closed menu does not count). */
export function controlAvailable(target) {
  if (!target || target.disabled) return false;
  for (let el = target; el && el !== document.body; el = el.parentElement)
    if (el.classList.contains('hidden') && !el.classList.contains('menu-list')) return false;
  return true;
}

function refreshProxies(list) {
  for (const item of list.querySelectorAll('[data-proxy]')) item.disabled = !controlAvailable($(item.dataset.proxy));
}

export function openMenu(menu, focus = null) {
  const { button, list } = parts(menu);
  closeMenus(menu);
  refreshProxies(list);
  list.classList.remove('hidden');
  button.setAttribute('aria-expanded', 'true');
  menu.dispatchEvent(new CustomEvent('menu:open', { bubbles: true }));
  if (focus) {
    const all = items(list);
    const target = focus === 'last' ? all[all.length - 1] : all[0];
    if (target) target.focus();
  }
}

/** Closes every open menu but `except`; with `returnTo`, focus goes back to that menu's button. */
export function closeMenus(except = null, returnTo = null) {
  for (const menu of menus()) {
    if (menu === except) continue;
    const { button, list } = parts(menu);
    if (list.classList.contains('hidden')) continue;
    list.classList.add('hidden');
    button.setAttribute('aria-expanded', 'false');
  }
  if (returnTo) parts(returnTo).button.focus();
}

const isOpen = menu => !parts(menu).list.classList.contains('hidden');
const openBarMenu = () => menus().find(m => inMenubar(m) && isOpen(m));

/** Moves the menu bar's single tab stop to `button` (roving tabindex). */
function setBarStop(button) {
  for (const b of barButtons()) b.tabIndex = b === button ? 0 : -1;
}
function moveInBar(menu, step, openIt) {
  const buttons = barButtons(), i = buttons.indexOf(parts(menu).button);
  const next = buttons[(i + step + buttons.length) % buttons.length];
  setBarStop(next);
  next.focus();
  if (openIt) openMenu(next.closest('.menu'), 'first'); else closeMenus();
}

function onButtonKey(event, menu) {
  const bar = inMenubar(menu);
  if (bar && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
    event.preventDefault(); moveInBar(menu, event.key === 'ArrowRight' ? 1 : -1, isOpen(menu)); return;
  }
  if (bar && (event.key === 'Home' || event.key === 'End')) {
    event.preventDefault(); const b = barButtons(); const target = event.key === 'Home' ? b[0] : b[b.length - 1]; setBarStop(target); target.focus(); return;
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault(); openMenu(menu, event.key === 'ArrowDown' ? 'first' : 'last'); return;
  }
  if (event.key === 'Escape' && isOpen(menu)) { event.preventDefault(); closeMenus(null, menu); return; }
  if (event.key === 'Tab') closeMenus();
}

function onListKey(event, menu) {
  const { list } = parts(menu), all = items(list), i = all.indexOf(document.activeElement);
  const go = item => { if (item) { event.preventDefault(); item.focus(); } };
  if (event.key === 'ArrowDown') go(all[(i + 1) % all.length]);
  else if (event.key === 'ArrowUp') go(all[(i - 1 + all.length) % all.length]);
  else if (event.key === 'Home') go(all[0]);
  else if (event.key === 'End') go(all[all.length - 1]);
  else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMenus(null, menu); }
  else if (event.key === 'Tab') closeMenus();
  else if (inMenubar(menu) && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
    event.preventDefault(); moveInBar(menu, event.key === 'ArrowRight' ? 1 : -1, true);
  }
}

export function installMenubar() {
  for (const menu of menus()) {
    const { button, list } = parts(menu);
    button.addEventListener('click', event => {
      if (isOpen(menu)) { closeMenus(); return; }
      // Opened from the keyboard (Enter or Space: a click with no pointer), the first item takes the focus.
      openMenu(menu, event.detail === 0 ? 'first' : null);
      if (inMenubar(menu)) setBarStop(button);
    });
    button.addEventListener('pointerenter', () => {
      const open = openBarMenu();
      if (inMenubar(menu) && open && open !== menu) { openMenu(menu); setBarStop(button); }
    });
    button.addEventListener('keydown', event => onButtonKey(event, menu));
    list.addEventListener('keydown', event => onListKey(event, menu));
    // Choosing an item closes its menu first (focus back on the menu's button), then the item acts:
    // a dialog it opens takes the focus from there, and gives it back to the menu's button.
    list.addEventListener('click', event => {
      const item = event.target.closest('[role^=menuitem]');
      if (!item || item.disabled) return;
      closeMenus(null, menu);
      if (item.dataset.proxy) {
        const target = $(item.dataset.proxy);
        if (controlAvailable(target)) target.click();
      }
    }, true);
  }
  setBarStop(barButtons()[0]);
  document.addEventListener('pointerdown', event => {
    if (!event.target.closest('.menu')) closeMenus();
  }, true);
}
