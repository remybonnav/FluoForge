/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Panning the view: dragging scrolls the page in its frame (#canvas-wrap), as the scroll bars do. Nothing is
   selected, moved or changed, and nothing goes into the History. Three ways (P4-T1, P4-T2):
   - the Hand tool (H): a drag with the left button;
   - Space held down, with any tool: a drag with the left button (the tool comes back when Space is let go);
   - the middle button, with any tool;
   - a finger, with the Hand tool (two fingers zoom and scroll with any tool: js/ui/tablet.js, P4-T8).
   The pointer press that starts a pan never reaches Fabric, so no tool draws or selects meanwhile. */

import { canvas, documentOpen } from '../core/state.js';

let active = false, spaceHeld = false, drag = null, swallowMouse = false, savedSkip = null;

const wrap = () => document.getElementById('canvas-wrap');
const onCanvas = event => !!canvas && event.target === canvas.upperCanvasEl;
const typing = el => !!el && (['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) || el.isContentEditable);
function idleCursor() { if (canvas) canvas.setCursor(active || spaceHeld ? 'grab' : canvas.defaultCursor); }

function down(event) {
  if (!drag) swallowMouse = false;
  if (!documentOpen || !onCanvas(event) || drag) return;
  const middle = event.button === 1, left = event.button === 0 && (active || spaceHeld);
  if (!middle && !left) return;
  const w = wrap();
  drag = { x: event.clientX, y: event.clientY, left: w.scrollLeft, top: w.scrollTop, pointer: event.pointerId };
  swallowMouse = true; // the mousedown that follows this pointerdown must not reach Fabric
  try { canvas.upperCanvasEl.setPointerCapture(event.pointerId); } catch (_) { /* A synthetic event has no pointer to capture. */ }
  canvas.setCursor('grabbing');
  event.preventDefault();
}
function move(event) {
  if (!drag || event.pointerId !== drag.pointer) return; // only the finger (or button) that started the pan
  const w = wrap();
  w.scrollLeft = drag.left - (event.clientX - drag.x);
  w.scrollTop = drag.top - (event.clientY - drag.y);
}
function up() {
  if (!drag) return;
  drag = null;
  idleCursor();
}
function blockMouse(event) {
  if (!swallowMouse) return;
  event.stopPropagation(); event.preventDefault(); // no Fabric mousedown, no middle-click paste or autoscroll
  if ((event.type === 'mouseup' && event.button !== 1) || event.type === 'auxclick') swallowMouse = false;
}

/** Space held down: the Hand, until Space is let go. Not while typing, in a dialog, or on a button (Space presses it). */
function spaceDown(event) {
  if (event.code !== 'Space' || event.ctrlKey || event.metaKey || event.altKey || !documentOpen) return;
  const el = document.activeElement;
  if (typing(el) || (el && el !== document.body && el !== wrap()) || document.querySelector('.modal-backdrop')) return;
  if (canvas.getActiveObject() && canvas.getActiveObject().isEditing) return;
  event.preventDefault(); // no page scroll
  if (spaceHeld) return;
  spaceHeld = true;
  if (!active) { savedSkip = canvas.skipTargetFind; canvas.skipTargetFind = true; }
  idleCursor();
}
function spaceUp(event) {
  if (event && event.code !== 'Space') return;
  if (!spaceHeld) return;
  spaceHeld = false;
  if (!active && canvas) { canvas.skipTargetFind = !!savedSkip; savedSkip = null; }
  if (!drag) idleCursor();
}

document.addEventListener('pointerdown', down, true);
document.addEventListener('pointermove', move, true);
document.addEventListener('pointerup', up, true);
document.addEventListener('pointercancel', up, true);
for (const type of ['mousedown', 'mouseup', 'auxclick']) document.addEventListener(type, blockMouse, true);
document.addEventListener('keydown', spaceDown, true);
document.addEventListener('keyup', spaceUp, true);
window.addEventListener('blur', () => spaceUp());

/** The Hand tool (H). */
export function activate() {
  active = true;
  canvas.skipTargetFind = true; // no object reacts to the pointer: hovering and dragging only scroll
  canvas.defaultCursor = 'grab';
  canvas.setCursor('grab');
}

export function deactivate() {
  if (!active) return;
  active = false; drag = null;
  canvas.skipTargetFind = spaceHeld;
}

export const isPanning = () => !!drag;
/** Ends a pan at once (a second finger makes it a pinch, js/ui/tablet.js). */
export function stopPan() { if (drag) up(); }
export const spacePanning = () => spaceHeld;
