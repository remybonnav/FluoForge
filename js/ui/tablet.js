/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Tablets (P4-T8): fingers, a pen, a narrow screen.
   - Two fingers on the canvas zoom (pinch) and scroll (drag) the view, around the point between them. Nothing on the
     page is selected, moved or drawn by them.
   - A finger that lands on the page waits a moment (HOLD_MS, or until it moves) before it acts as the mouse does, so
     that a second finger arriving makes the pair a pinch instead. A pen and a mouse act at once, as before.
   - One finger on an empty spot of the pasteboard (off the pages, on no object, with the Select tool) scrolls the
     view. The canvas is the whole visible area (js/core/zoom.js), so the spot is found on it.
   - Below 1100 px wide, the Inspector is a drawer over the right of the canvas, shown and hidden by the Inspector
     button of the top bar (style.css does the layout; this keeps the button and the focus right).
   - On a phone (a touch screen less than 600 px on its short side), a large bubble says FluoForge does not work
     properly there.
   The fingers are followed with pointer events. Fabric 5.1.0 takes touches as touch events: the first finger's
   touchstart is kept back here and handed to Fabric (its _onTouchStart) when the finger is a single one. */

import { canvas, currentTool, documentOpen } from '../core/state.js';
import { pageIndexForBox } from '../core/pages.js';
import { viewOrigin, getZoomLevel, setZoom } from '../core/zoom.js';
import { isPanning, stopPan } from '../tools/hand.js';

export const HOLD_MS = 120;  // how long a lone finger waits for a second one before it acts
const MOVE_PX = 10;          // ... or how far it moves
const DRAWER_QUERY = '(max-width: 1099.98px)';

const $ = id => document.getElementById(id);
const wrap = () => $('canvas-wrap');
const onCanvas = el => !!canvas && el === canvas.upperCanvasEl;
const onBackground = el => el === wrap() || el === $('canvas-scroll');
/** A finger on an empty spot of the pasteboard: off every page and on no object, with the Select tool. */
function onEmptyPasteboard(event) {
  if (currentTool !== 'select' || !onCanvas(event.target)) return false;
  const p = canvas.getPointer(event);
  return pageIndexForBox({ left: p.x, top: p.y, width: 1, height: 1 }) < 0 && !canvas.findTarget(event, false);
}

const touches = new Map(); // pointerId → { x, y, target } for the fingers down in the canvas area
let pinch = null;          // { ids, dist, zoom, doc } while two fingers zoom and scroll
let spent = false;         // the fingers of a pinch do nothing more until every finger is up
let held = null;           // { event, id, x, y, timer }: a lone finger's touchstart kept back from Fabric
let fabricTouch = false;   // Fabric has the current finger (it moves, selects or draws)
let slide = null;          // { id, x, y, left, top }: one finger scrolling from the pasteboard
let lastPointerType = '';
let frame = 0;

// ---------------- pinch ----------------
function pair() {
  const [a, b] = pinch.ids.map(id => touches.get(id));
  return { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
}
/** The point of the document under a point of the screen, and where that point is in the scrolling frame. */
function anchorAt(client) {
  const w = wrap(), wr = w.getBoundingClientRect(), el = canvas.lowerCanvasEl.getBoundingClientRect(), z = getZoomLevel(), o = viewOrigin();
  return { doc: { x: (client.x - el.left) / z - o.x, y: (client.y - el.top) / z - o.y },
    view: { x: client.x - wr.left - w.clientLeft, y: client.y - wr.top - w.clientTop } };
}
function startPinch() {
  const ids = [...touches.keys()].slice(0, 2);
  if (held) { clearTimeout(held.timer); held = null; }
  stopPan(); slide = null;
  pinch = { ids };
  const { mid, dist } = pair();
  Object.assign(pinch, { dist, zoom: getZoomLevel(), doc: anchorAt(mid).doc });
  spent = true;
}
function followPinch() {
  frame = 0;
  if (!pinch) return;
  const { mid, dist } = pair(), w = wrap(), wr = w.getBoundingClientRect();
  // The document point first under the fingers stays under them: the view zooms and scrolls with them.
  setZoom(pinch.zoom * dist / pinch.dist, { doc: pinch.doc, view: { x: mid.x - wr.left - w.clientLeft, y: mid.y - wr.top - w.clientTop } });
}

// ---------------- a lone finger on the page ----------------
function release() {
  if (!held) return;
  const { event, timer } = held;
  clearTimeout(timer); held = null;
  fabricTouch = true;
  canvas._onTouchStart(event); // Fabric acts from where the finger landed, then follows its moves
}

function pointerDown(event) {
  lastPointerType = event.pointerType;
  if (event.pointerType !== 'touch' || !documentOpen || !canvas) return;
  const target = event.target;
  if (!onCanvas(target) && !onBackground(target)) return; // a badge, a button, the 3D viewer: their own
  touches.set(event.pointerId, { x: event.clientX, y: event.clientY, target });
  if (touches.size === 2 && !pinch && !fabricTouch) { startPinch(); event.preventDefault(); return; }
  if (touches.size === 1 && (onBackground(target) || onEmptyPasteboard(event))) {
    const w = wrap();
    slide = { id: event.pointerId, x: event.clientX, y: event.clientY, left: w.scrollLeft, top: w.scrollTop };
  }
}
function pointerMove(event) {
  const t = touches.get(event.pointerId);
  if (!t) return;
  t.x = event.clientX; t.y = event.clientY;
  if (pinch) { if (!frame) frame = requestAnimationFrame(followPinch); return; }
  if (slide && slide.id === event.pointerId) {
    const w = wrap();
    w.scrollLeft = slide.left - (event.clientX - slide.x);
    w.scrollTop = slide.top - (event.clientY - slide.y);
  }
  if (held && held.id === event.pointerId && Math.hypot(event.clientX - held.x, event.clientY - held.y) > MOVE_PX) release();
}
function pointerUp(event) {
  if (!touches.delete(event.pointerId)) return;
  if (slide && slide.id === event.pointerId) slide = null;
  if (pinch && pinch.ids.includes(event.pointerId)) { if (frame) { cancelAnimationFrame(frame); followPinch(); } pinch = null; }
  if (!touches.size) { spent = false; fabricTouch = false; }
}

// ---------------- the touch events Fabric listens to ----------------
function touchStart(event) {
  if (!onCanvas(event.target)) return;
  const touch = event.changedTouches[0];
  if ((touch && touch.touchType === 'stylus') || lastPointerType === 'pen') return; // a pen acts at once
  const keep = () => { event.stopImmediatePropagation(); event.preventDefault(); };
  if (isPanning() || pinch || spent) { keep(); return; }   // the Hand, or a pinch, has these fingers
  if (slide) { keep(); return; }                           // one finger scrolling from the empty pasteboard
  if (fabricTouch) { keep(); return; }                     // a second finger while the first one acts: ignored
  if (event.touches.length !== 1 || held) { keep(); return; }
  held = { event, id: [...touches.keys()].pop(), x: touch.clientX, y: touch.clientY, timer: setTimeout(release, HOLD_MS) };
  keep();
}
function touchEnd(event) {
  // A quick tap: Fabric gets its touchstart now and this touchend just after (its listener is added in time).
  if (held && onCanvas(event.target)) release();
  if (!event.touches.length) fabricTouch = false;
}
function touchCancel(event) {
  if (held) { clearTimeout(held.timer); held = null; } // the browser took the finger: it never reaches Fabric
  if (!event.touches.length) fabricTouch = false;
}

// ---------------- the Inspector drawer ----------------
let narrow = null;
function setDrawer(open, { focus = false } = {}) {
  const was = document.body.classList.contains('inspector-drawer-open');
  document.body.classList.toggle('inspector-drawer-open', open);
  $('inspector-drawer-btn').setAttribute('aria-expanded', String(open));
  if (open && focus) {
    const tab = document.querySelector('.inspector-tab[aria-selected=true]');
    // The drawer slides in: focus once it is visible.
    requestAnimationFrame(() => (tab || $('side-panel')).focus({ preventScroll: true }));
  }
  if (!open && was && $('side-panel').contains(document.activeElement)) $('inspector-drawer-btn').focus({ preventScroll: true });
}
export const drawerMode = () => !!narrow && narrow.matches;
export const drawerOpen = () => document.body.classList.contains('inspector-drawer-open');
export function toggleInspectorDrawer(open = !drawerOpen()) { setDrawer(open, { focus: open }); }

function installDrawer() {
  narrow = window.matchMedia ? matchMedia(DRAWER_QUERY) : null;
  $('inspector-drawer-btn').addEventListener('click', () => toggleInspectorDrawer());
  $('inspector-drawer-close').addEventListener('click', () => toggleInspectorDrawer(false));
  $('side-panel').addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !drawerMode() || !drawerOpen() || event.defaultPrevented) return;
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName) && event.target.type !== 'checkbox') return; // Escape leaves the field first
    event.preventDefault(); toggleInspectorDrawer(false);
  });
  if (narrow) narrow.addEventListener('change', () => setDrawer(false));
  // An explicit request for a panel of the Inspector (Grid, Letters, Review…, js/main.js focusPanel) opens the drawer.
  document.addEventListener('mfc:show-panel', event => {
    const panel = $(event.detail);
    if (drawerMode() && panel && $('side-panel').contains(panel)) setDrawer(true);
  });
}

// ---------------- phones ----------------
export function isPhone() {
  return !!window.matchMedia && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
}
export function showPhoneWarning() {
  if (document.querySelector('.phone-warning-backdrop')) return;
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop phone-warning-backdrop';
  const box = document.createElement('div');
  box.className = 'modal phone-warning-modal';
  box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-labelledby', 'phone-warning-title'); box.setAttribute('aria-describedby', 'phone-warning-text');
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('class', 'icon phone-warning-icon'); icon.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use'); use.setAttribute('href', '#i-warning'); icon.append(use);
  const title = document.createElement('h2'); title.id = 'phone-warning-title';
  title.textContent = 'FluoForge does not work properly on a smartphone';
  const text = document.createElement('p'); text.id = 'phone-warning-text';
  text.textContent = 'It is made for computers and tablets. On a phone the screen is too small for the figure and its panels, ' +
    'and many tools cannot be used with a finger. Please open FluoForge on a tablet or a computer.';
  const row = document.createElement('div'); row.className = 'btn-row';
  const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'primary-button'; ok.id = 'phone-warning-continue';
  ok.textContent = 'Continue anyway'; ok.title = 'Close this warning and use FluoForge on this phone anyway';
  row.append(ok); box.append(icon, title, text, row); backdrop.append(box);
  const close = () => backdrop.remove();
  ok.addEventListener('click', close);
  backdrop.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); close(); } });
  document.body.append(backdrop);
  return backdrop;
}

export function installTablet() {
  if (document.documentElement.dataset.mfcTablet) return;
  document.documentElement.dataset.mfcTablet = '1';
  // After the Hand's own listeners (js/tools/hand.js), which are registered first.
  document.addEventListener('pointerdown', pointerDown, true);
  document.addEventListener('pointermove', pointerMove, true);
  document.addEventListener('pointerup', pointerUp, true);
  document.addEventListener('pointercancel', pointerUp, true);
  window.addEventListener('touchstart', touchStart, { capture: true, passive: false });
  window.addEventListener('touchend', touchEnd, true);
  window.addEventListener('touchcancel', touchCancel, true);
  installDrawer();
  if (isPhone()) showPhoneWarning();
}
