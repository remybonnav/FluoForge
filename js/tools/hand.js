/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The Hand tool (H, P4-T1): dragging on the canvas scrolls the page in its frame (#canvas-wrap), as the
   scroll bars do. Nothing is selected, moved or changed, and nothing goes into the History. */

import { canvas } from '../core/state.js';

let active = false, drag = null, wired = false;

function down(event) {
  if (!active || event.button !== 0) return;
  const wrap = document.getElementById('canvas-wrap');
  drag = { x: event.clientX, y: event.clientY, left: wrap.scrollLeft, top: wrap.scrollTop };
  try { canvas.upperCanvasEl.setPointerCapture(event.pointerId); } catch (_) { /* A synthetic event has no pointer to capture. */ }
  canvas.setCursor('grabbing');
  event.preventDefault();
}
function move(event) {
  if (!drag) return;
  const wrap = document.getElementById('canvas-wrap');
  wrap.scrollLeft = drag.left - (event.clientX - drag.x);
  wrap.scrollTop = drag.top - (event.clientY - drag.y);
}
function up() {
  if (!drag) return;
  drag = null;
  if (active) canvas.setCursor('grab');
}

export function activate() {
  if (!wired) {
    const el = canvas.upperCanvasEl;
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    wired = true;
  }
  active = true;
  canvas.skipTargetFind = true; // no object reacts to the pointer: hovering and dragging only scroll
  canvas.defaultCursor = 'grab';
  canvas.setCursor('grab');
}

export function deactivate() {
  if (!active) return;
  active = false; drag = null;
  canvas.skipTargetFind = false;
}

export const isPanning = () => !!drag;
