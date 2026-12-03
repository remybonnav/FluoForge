/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The tour (P4-T3): five short steps (import, channels, quick figure, scale bar, export), each a card next to
   the control it is about, with that control outlined. The card is not modal: the app stays usable while
   it is open, and Tab can leave it. With no figure open, js/ui/first-run.js opens the sample figure first, so
   that every control the tour points at is there to try. Back and Next move, Skip tour or Esc (from anywhere) close it. Once finished or skipped, the empty screen
   stops offering it (localStorage, this browser only); View ▸ Take the tour and the command palette
   start it again. */

export const TOUR_KEY = 'fluoforge-tour';

export const TOUR_STEPS = [
  { id: 'import', target: 'canvas-wrap', title: 'Import your images',
    text: 'Drop TIFF (OME-TIFF and ImageJ stacks included), PNG, JPEG or BMP files on the workspace. With no figure open, FluoForge makes a page that fits them. File ▸ Import images and plots… does the same.' },
  { id: 'channels', target: ['panel-channels', 'side-panel'], title: 'Set the channels',
    text: 'Select an image: the Channels panel of the Inspector sets each channel\'s colour, display range and visibility. These are display settings: the image data is never changed.' },
  { id: 'quick-figure', target: 'menu-image', title: 'Make a quick figure',
    text: 'Image ▸ Quick figure turns an image into a row of panels, one per channel plus the merge. The panels are linked: crop or adjust one, and the whole row follows.' },
  { id: 'scale-bar', target: 'tool-scalebar', title: 'Add a scale bar',
    text: 'The Scale bar tool (S) draws a bar from the image\'s pixel size. It stays attached to its panel and keeps its length in µm when you resize the panel.' },
  { id: 'export', target: 'btn-export', title: 'Export',
    text: 'Export (Ctrl+E) writes TIFF, PDF, SVG or PNG, recomputed from the full-resolution data rather than from the screen. Save the project itself with Ctrl+S.' }
];

export const tourDone = () => { try { return localStorage.getItem(TOUR_KEY) === 'done'; } catch (_) { return false; } };
export function setTourDone() {
  try { localStorage.setItem(TOUR_KEY, 'done'); } catch (_) { /* storage blocked: the invitation simply comes back */ }
  refreshTourInvite();
}
/** The invitation on the empty screen, until the tour is finished, skipped or dismissed. */
export function refreshTourInvite() {
  const invite = document.getElementById('tour-invite');
  if (invite) invite.hidden = tourDone();
}

let card = null, step = 0, opener = null, target = null;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function button(id, text, title, cls) { const b = el('button', cls, text); b.type = 'button'; b.id = id; b.title = title; return b; }

function visible(node) {
  if (!node || node.hidden || getComputedStyle(node).visibility === 'hidden') return false;
  const r = node.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}
/** A step's control: the first of its targets that is on screen (the Channels panel, else the Inspector). */
export function stepTarget(step) {
  const ids = [].concat(step.target), nodes = ids.map(id => document.getElementById(id));
  return nodes.find(visible) || nodes.find(Boolean) || null;
}

/** Places the card beside its control: right, left, below or above, whichever fits; centred if none. */
function place() {
  if (!card) return;
  const margin = 12, vw = window.innerWidth, vh = window.innerHeight, c = card.getBoundingClientRect();
  const clampX = x => Math.max(margin, Math.min(vw - c.width - margin, x)), clampY = y => Math.max(margin, Math.min(vh - c.height - margin, y));
  let x = (vw - c.width) / 2, y = (vh - c.height) / 2;
  if (target && visible(target)) {
    const r = target.getBoundingClientRect();
    // A big target (the workspace, the Inspector): the card sits inside its edge rather than beside it.
    if (r.width > vw * 0.4) { x = clampX(r.left + 24); y = clampY(r.top + 24); }
    else if (r.right + margin + c.width <= vw) { x = r.right + margin; y = clampY(r.top); }
    else if (r.left - margin - c.width >= 0) { x = r.left - margin - c.width; y = clampY(r.top); }
    else if (r.bottom + margin + c.height <= vh) { x = clampX(r.left); y = r.bottom + margin; }
    else { x = clampX(r.left); y = clampY(r.top - margin - c.height); }
  }
  card.style.left = Math.round(x) + 'px';
  card.style.top = Math.round(y) + 'px';
}

function show(index) {
  step = Math.max(0, Math.min(TOUR_STEPS.length - 1, index));
  const s = TOUR_STEPS[step];
  if (target) target.classList.remove('tour-target');
  target = stepTarget(s);
  if (target && visible(target)) target.classList.add('tour-target');
  card.dataset.step = s.id;
  card.querySelector('.tour-count').textContent = `Step ${step + 1} of ${TOUR_STEPS.length}`;
  card.querySelector('#tour-title').textContent = s.title;
  card.querySelector('#tour-text').textContent = s.text;
  const back = card.querySelector('#tour-back'), next = card.querySelector('#tour-next');
  back.disabled = step === 0;
  const last = step === TOUR_STEPS.length - 1;
  next.textContent = last ? 'Done' : 'Next';
  next.title = last ? 'Finish the tour' : 'Next step (→)';
  // Back just became disabled under the keyboard: the focus goes to Next rather than to nowhere.
  if (back.disabled && (document.activeElement === back || document.activeElement === document.body)) next.focus();
  place();
}

/** Closes the tour; `finished` (Done, Skip, Esc) also stops the empty screen from offering it again. */
export function closeTour(finished = true) {
  if (!card) return;
  if (target) target.classList.remove('tour-target');
  card.remove(); card = null; target = null;
  window.removeEventListener('resize', place);
  if (finished) setTourDone();
  if (opener && opener.isConnected && !opener.disabled && opener.offsetParent !== null) opener.focus({ preventScroll: true });
  else document.getElementById('canvas-wrap')?.focus({ preventScroll: true });
  opener = null;
}

/** Starts the tour at its first step. Returns the card. */
export function startTour() {
  if (card) { show(0); card.querySelector('#tour-next').focus(); return card; }
  const active = document.activeElement;
  opener = active && active !== document.body && !active.closest('.menu-list, .palette-backdrop') ? active : null;
  document.querySelectorAll('.palette-backdrop, .shortcuts-backdrop').forEach(b => b.remove());
  card = el('div', 'tour-card');
  card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'false');
  card.setAttribute('aria-labelledby', 'tour-title'); card.setAttribute('aria-describedby', 'tour-text');
  const count = el('p', 'tour-count hint'); count.setAttribute('aria-live', 'polite');
  const title = el('h2', 'tour-title'); title.id = 'tour-title';
  const text = el('p', 'tour-text'); text.id = 'tour-text';
  const skip = button('tour-skip', 'Skip tour', 'Close the tour (Esc); View ▸ Take the tour starts it again', 'tour-skip');
  const back = button('tour-back', 'Back', 'Previous step (←)');
  const next = button('tour-next', 'Next', 'Next step (→)', 'primary-button');
  const row = el('div', 'btn-row tour-buttons'); row.append(skip, back, next);
  card.append(count, title, text, row);
  skip.addEventListener('click', () => closeTour(true));
  back.addEventListener('click', () => show(step - 1));
  next.addEventListener('click', () => { if (step === TOUR_STEPS.length - 1) closeTour(true); else show(step + 1); });
  card.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeTour(true); }
    else if (event.key === 'ArrowRight' && step < TOUR_STEPS.length - 1) { event.preventDefault(); event.stopPropagation(); show(step + 1); }
    else if (event.key === 'ArrowLeft' && step > 0) { event.preventDefault(); event.stopPropagation(); show(step - 1); }
  });
  document.body.append(card);
  window.addEventListener('resize', place);
  show(0);
  next.focus();
  return card;
}

export const tourOpen = () => !!card;

// The card is not modal, so Tab can leave it; Esc still closes the tour from anywhere (before the canvas
// takes it to deselect), except when it closes an open menu or dialog instead.
document.addEventListener('keydown', event => {
  if (!card || event.key !== 'Escape' || card.contains(event.target)) return;
  if (document.querySelector('.modal-backdrop, .context-menu, [aria-expanded="true"].menu-button')) return;
  closeTour(true);
}, true);
