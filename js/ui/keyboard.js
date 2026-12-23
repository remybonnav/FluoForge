/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The keyboard shortcuts (P4-T2): one listener that finds the shortcut's action in the registry
   (js/core/actions.js; the commands are js/ui/commands.js) and runs it, so a shortcut always does what its menu
   item does. Not while typing in a field (except the shortcuts marked anywhere, Ctrl+,), not with a dialog open,
   not inside a menu (its own keys). The Pen tool's keys and the arrow keys (nudge) come first and last.

   The canvas can take the keyboard focus (a click on it, or Tab): Tab and Shift+Tab then select the next and
   previous object, and after the last one move the focus on, so the keyboard is never trapped there. */

import { actionAvailable, actionForKey, runAction } from '../core/actions.js';
import { canvas, documentOpen } from '../core/state.js';
import { contextOf } from '../image/display-settings.js';
import { nudgeSelection } from '../layout/snap.js';
import { handlePathKey } from '../tools/path.js';
import { handleShapeKey } from '../tools/shape.js';

const typing = el => !!el && (['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) || el.isContentEditable);
const canvasWrap = () => document.getElementById('canvas-wrap');
function context() {
  try { return contextOf(); } catch (_) { return { active: null, objects: [], images: [], point: null, copy: null }; }
}

function onKeyDown(event) {
  if (event.defaultPrevented || event.isComposing) return;
  if (document.querySelector('.modal-backdrop')) return;
  const el = document.activeElement, action = actionForKey(event);
  if (typing(el)) {
    if (action && action.anywhere) { event.preventDefault(); runAction(action, context()); }
    return;
  }
  if (el && el.closest && el.closest('.menu-list, .context-menu')) return;
  if (documentOpen && (handlePathKey(event) || handleShapeKey(event))) return;
  if (!action) { nudge(event); return; }
  if (action.dispatch === false || (!documentOpen && !action.global)) return;
  if (action.scope === 'canvas' && el !== canvasWrap()) return;
  const ctx = context();
  if (!actionAvailable(action, ctx)) {
    // Ours even when it cannot run now (Ctrl+S with nothing to save must not open the browser's Save page).
    if (!action.keepDefault && action.scope !== 'canvas') event.preventDefault();
    return;
  }
  const result = runAction(action, ctx);
  if (result !== false && !action.keepDefault) event.preventDefault();
}

/** Arrow keys nudge the selection by 1 px (snapping) or, with Shift, by 10 px (no snapping). */
function nudge(event) {
  if (!documentOpen || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key) || event.ctrlKey || event.metaKey || event.altKey) return;
  if (!canvas.getActiveObject()) return; // nothing selected: the arrows scroll, as usual
  event.preventDefault();
  const step = event.shiftKey ? 10 : 1;
  const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
  const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
  nudgeSelection(dx, dy, !event.shiftKey);
}

window.addEventListener('keydown', onKeyDown);
// A click on the canvas gives it the keyboard focus (Tab then goes from object to object). Not while a text
// box is being edited: its typing goes to Fabric's own field.
document.addEventListener('pointerdown', event => {
  if (!canvas || event.target !== canvas.upperCanvasEl) return;
  const active = canvas.getActiveObject(), wrap = canvasWrap();
  if ((active && active.isEditing) || document.activeElement === wrap) return;
  wrap.focus({ preventScroll: true });
}, true);
