/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Keyboard and screen-reader behaviour shared by every dialog and toolbar (P4-T7).
   - Dialogs: every modal dialog (a .modal-backdrop that is shown) is announced as a dialog with its title, gets the
     keyboard focus when it opens, keeps it while open (Tab and Shift+Tab go round its controls) and gives it back to
     the control that was focused before it opened. Dialogs that already do part of this keep their own code.
   - Toolbars: in a [role=toolbar], the arrow keys (← → or, in a vertical one, ↑ ↓), Home and End move between its
     buttons. Tab still reaches every control. The arrows then do not nudge the selected object. */

const FOCUSABLE = 'a[href], button, input:not([type=hidden]), select, textarea, [tabindex]';
const MODAL = '.modal-backdrop';

/** The controls Tab can reach inside `root`, in order. */
export function focusables(root) {
  return [...root.querySelectorAll(FOCUSABLE)].filter(el => !el.disabled && el.tabIndex >= 0 && !el.closest('[hidden], [inert]') &&
    el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden');
}

const shown = el => el.isConnected && !el.hidden && el.getClientRects().length > 0;
/** The modal dialog on top (the last one in the page), or null. */
export function openModal() {
  const all = [...document.querySelectorAll(MODAL)].filter(shown);
  return all.length ? all[all.length - 1] : null;
}
/** The element that is the dialog inside a backdrop (its role=dialog element, or the backdrop itself). */
const dialogOf = backdrop => backdrop.querySelector('[role=dialog], [role=alertdialog]') || backdrop.querySelector('.modal') || backdrop;

let idCount = 0;
/** Gives a modal the role, the modal flag and a name when its module did not. */
export function describeDialog(backdrop) {
  const dialog = dialogOf(backdrop);
  if (!dialog.getAttribute('role')) dialog.setAttribute('role', 'dialog');
  if (!dialog.hasAttribute('aria-modal')) dialog.setAttribute('aria-modal', 'true');
  if (!dialog.hasAttribute('aria-label') && !dialog.hasAttribute('aria-labelledby')) {
    const heading = dialog.querySelector('h1, h2, h3');
    if (heading) {
      if (!heading.id) heading.id = 'mfc-dialog-title-' + (++idCount);
      dialog.setAttribute('aria-labelledby', heading.id);
    } else {
      const text = (dialog.textContent || '').replace(/\s+/g, ' ').trim();
      dialog.setAttribute('aria-label', text.slice(0, 80) || 'Dialog');
    }
  }
  return dialog;
}

let outsideFocus = null;   // the last control focused outside every dialog
const openers = new WeakMap(); // backdrop → the control to focus again when it closes
const known = new Set();   // the modals seen open

function onOpen(backdrop) {
  known.add(backdrop);
  if (!openers.has(backdrop)) openers.set(backdrop, outsideFocus);
  const dialog = describeDialog(backdrop);
  // The module may focus a field itself right after showing the dialog; only if focus is still outside, move it in.
  setTimeout(() => {
    if (!shown(backdrop) || backdrop.contains(document.activeElement)) return;
    const first = focusables(dialog)[0];
    if (first) first.focus({ preventScroll: true });
    else { if (!dialog.hasAttribute('tabindex')) dialog.tabIndex = -1; dialog.focus({ preventScroll: true }); }
  }, 0);
}
function onClose(backdrop) {
  known.delete(backdrop);
  const opener = openers.get(backdrop);
  openers.delete(backdrop);
  const lost = !document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected || backdrop.contains(document.activeElement);
  if (lost && opener && opener.isConnected && opener.getClientRects().length && !openModal()) opener.focus({ preventScroll: true });
}
/** Looks for modals that opened or closed (added, removed, shown or hidden). */
function scan() {
  for (const backdrop of known) if (!shown(backdrop)) onClose(backdrop);
  for (const backdrop of document.querySelectorAll(MODAL)) if (!known.has(backdrop) && shown(backdrop)) onOpen(backdrop);
}

/** Tab and Shift+Tab go round the controls of the dialog on top. Runs after the dialog's own keys: a dialog that
    moves the focus itself on Tab (or cancels the key) is left alone. */
let tabStart = null;
function noteTab(event) { if (event.key === 'Tab') tabStart = document.activeElement; }
function trapTab(event) {
  if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.defaultPrevented || document.activeElement !== tabStart) return;
  const backdrop = openModal();
  if (!backdrop) return;
  const dialog = dialogOf(backdrop), items = focusables(dialog), active = document.activeElement;
  if (!items.length) { event.preventDefault(); dialog.focus({ preventScroll: true }); return; }
  const first = items[0], last = items[items.length - 1];
  if (!dialog.contains(active)) { event.preventDefault(); (event.shiftKey ? last : first).focus(); return; }
  if (event.shiftKey && (active === first || active === dialog)) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
}

/** ← → (↑ ↓ in a vertical toolbar), Home and End between the buttons of a toolbar. */
function toolbarKeys(event) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const target = event.target, bar = target && target.closest && target.closest('[role=toolbar]');
  if (!bar || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName) || target.isContentEditable) return;
  if (target.getAttribute('aria-haspopup') && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) return; // opens its menu
  const vertical = bar.getAttribute('aria-orientation') === 'vertical';
  const back = vertical ? 'ArrowUp' : 'ArrowLeft', forward = vertical ? 'ArrowDown' : 'ArrowRight';
  if (![back, forward, 'Home', 'End'].includes(event.key)) return;
  const items = focusables(bar).filter(el => !['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) && el.closest('[role=toolbar]') === bar);
  const i = items.indexOf(target.closest(FOCUSABLE));
  if (i < 0) return;
  const next = event.key === 'Home' ? items[0] : event.key === 'End' ? items[items.length - 1] :
    items[(i + (event.key === forward ? 1 : -1) + items.length) % items.length];
  event.preventDefault(); // the arrows do not also nudge the selection or scroll
  next.focus();
}

export function installAccessibility() {
  if (document.documentElement.dataset.mfcA11y) return;
  document.documentElement.dataset.mfcA11y = '1';
  document.addEventListener('focusin', event => {
    if (!event.target.closest || !event.target.closest(MODAL)) outsideFocus = event.target;
  });
  document.addEventListener('keydown', noteTab, true);
  window.addEventListener('keydown', trapTab);
  document.addEventListener('keydown', toolbarKeys);
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });
  scan();
}
