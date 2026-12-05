/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Freehand tool (P5-T10): drag with the mouse, a pen or one finger to draw a line. When it is released, the drawn
   points are smoothed into a few curves (js/tools/smooth-path.js) within the Smoothing tolerance, in screen pixels
   (so it acts the same at every zoom; 0 keeps every point), and the line becomes an ordinary path, the kind the Pen
   tool makes (js/tools/path.js): its stroke, arrowheads, Modify points, undo, save and vector exports are the
   Pen's. **Smooth** smooths a selected path again from its current points. Nothing new is saved.
   Closing, as with the Pen: once the line has gone away from its start, coming back within CLOSE_DISTANCE_PX
   (screen px) of it highlights the start; releasing there closes the path, the approach to the start dropped so the
   loop joins it smoothly. Moving away again cancels it. **Close the path** closes every line. */

import { pushHistory } from '../core/history.js';
import { canvas, currentTool } from '../core/state.js';
import { zoomLevel } from '../core/zoom.js';
import { setTool } from './tool-switch.js';
import { CLOSE_DISTANCE_PX, clearPathHelpers, helperObject, makeEditablePath, pathStyleFromPanel, rebuildEditablePath, refreshPathPanel, setPathStatus } from './path.js';
import { smoothPoints } from './smooth-path.js';
import { refuseLocked } from '../ui/locks.js';

const $ = id => document.getElementById(id);
const MIN_STEP_PX = 0.5; // a pointer move shorter than this (on screen) adds no point

let stroke = null; // { points, away, closing } while a line is being drawn

/** The Smoothing setting: a tolerance in screen pixels (0 keeps every point). */
export function smoothingPx() { const el = $('freehand-smoothing'); return Math.max(0, parseFloat(el && el.value) || 0); }

function drawPreview() {
  clearPathHelpers();
  if (!stroke || stroke.points.length < 2) { canvas.requestRenderAll(); return; }
  const points = stroke.closing ? closingPoints(stroke.points) : stroke.points;
  const commands = points.map((p, i) => [i ? 'L' : 'M', p.x, p.y]);
  if (stroke.closing) commands.push(['Z']); // the line snapped onto its start
  const style = pathStyleFromPanel();
  const preview = new fabric.Path(commands, { ...style, opacity: Math.max(0.3, style.opacity) });
  preview.mfcIsPathDraft = true;
  helperObject(preview);
  if (stroke.closing) { // the start, highlighted as the Pen highlights its first node: releasing here closes the path
    const first = stroke.points[0];
    const ring = helperObject(new fabric.Circle({ left: first.x, top: first.y, originX: 'center', originY: 'center', radius: 11 / zoomLevel,
      fill: 'rgba(91, 140, 255, 0.18)', stroke: '#5b8cff', strokeWidth: 2 / zoomLevel }));
    ring.mfcPathCloseHint = true;
  }
  canvas.requestRenderAll();
}

/** The points of a line closed on its start: the last ones, within the snapping distance of the start, are the
    approach to it and are left out, so the closing curve joins the start smoothly (at least three points stay). */
function closingPoints(points) {
  const first = points[0], radius = CLOSE_DISTANCE_PX / zoomLevel;
  let end = points.length;
  while (end > 3 && Math.hypot(points[end - 1].x - first.x, points[end - 1].y - first.y) <= radius) end--;
  return points.slice(0, end);
}

/** A press with the Freehand tool starts a line. */
export function beginFreehand(p) {
  stroke = { points: [{ x: p.x, y: p.y }], away: false, closing: false };
  setPathStatus('Drawing: release to finish the line.', true);
}

/** Each move adds a point (unless it is under half a screen pixel from the last). Returns whether a line is being drawn. */
export function moveFreehand(p) {
  if (!stroke) return false;
  const last = stroke.points[stroke.points.length - 1];
  if (Math.hypot(p.x - last.x, p.y - last.y) * zoomLevel < MIN_STEP_PX) return true;
  stroke.points.push({ x: p.x, y: p.y });
  // Closing: after going away from the start (twice the snapping distance), coming back near it.
  const first = stroke.points[0], fromStart = Math.hypot(p.x - first.x, p.y - first.y) * zoomLevel;
  if (fromStart > 2 * CLOSE_DISTANCE_PX) stroke.away = true;
  const closing = stroke.away && fromStart <= CLOSE_DISTANCE_PX && stroke.points.length > 3;
  if (closing !== stroke.closing) setPathStatus(closing ? 'Release to close the path.' : 'Drawing: release to finish the line.', true);
  stroke.closing = closing;
  drawPreview();
  return true;
}

/** Releasing ends the line: smoothed, made a path, one History step; the Select tool comes back with it selected. */
export function endFreehand(p) {
  if (!stroke) return false;
  if (p) moveFreehand(p);
  const snapped = stroke.closing, points = snapped ? closingPoints(stroke.points) : stroke.points, drawn = stroke.points.length;
  stroke = null; clearPathHelpers();
  const length = points.reduce((sum, q, i) => (i ? sum + Math.hypot(q.x - points[i - 1].x, q.y - points[i - 1].y) : 0), 0);
  if (points.length < 2 || length * zoomLevel < 2) { setPathStatus('Drag to draw a line.'); canvas.requestRenderAll(); return false; }
  const closed = snapped || !!($('freehand-close') && $('freehand-close').checked);
  const smoothed = smoothPoints(points, smoothingPx() / zoomLevel, { closed });
  if (smoothed.nodes.length < 2) { setPathStatus('Drag to draw a line.'); canvas.requestRenderAll(); return false; }
  const path = makeEditablePath(smoothed.nodes, pathStyleFromPanel(), smoothed.closed);
  canvas.add(path); canvas.setActiveObject(path); canvas.requestRenderAll(); pushHistory();
  setTool('select'); refreshPathPanel();
  setPathStatus(`Freehand ${smoothed.closed ? 'outline (closed)' : 'line'}: ${drawn} points drawn, ${smoothed.nodes.length} kept` +
    (smoothingPx() > 0 ? ` (smoothing ${smoothingPx()} px).` : ' (no smoothing).'));
  return true;
}

/** Drops a line still being drawn (leaving the tool). */
export function cancelFreehand() {
  if (!stroke) return false;
  stroke = null; clearPathHelpers(); canvas.requestRenderAll();
  return true;
}

/** Why the selected path cannot be smoothed now, or '' when it can. */
export function smoothRefusal(path) {
  if (!path || path.mfcShapeKind !== 'path' || !path.mfcPathNodes) return 'Select one path first';
  if (path.__mfcNodeEdit) return 'End modifying points first';
  if (!(smoothingPx() > 0)) return 'Smoothing is 0: set it above 0 to smooth';
  if (path.mfcPathNodes.length < 3) return 'A path of two points is already as smooth as it can be';
  return '';
}

/** Smooth: the selected path again, from its current points, with the Smoothing tolerance (one History step). */
export function smoothSelectedPath(path = canvas.getActiveObject()) {
  const why = smoothRefusal(path);
  if (why) { MFC_UI.toast(why + '.'); return false; }
  if (refuseLocked(path, 'reshaped')) return false;
  // The tolerance is on screen: in the path's own units, divided by the zoom and the path's scale.
  const d = fabric.util.qrDecompose(path.calcTransformMatrix()), scale = (Math.abs(d.scaleX) + Math.abs(d.scaleY)) / 2 || 1;
  const before = path.mfcPathNodes.length, was = JSON.stringify(path.mfcPathNodes);
  const smoothed = smoothPoints(path.mfcPathNodes.map(n => ({ x: n.x, y: n.y })), smoothingPx() / zoomLevel / scale, { closed: !!path.mfcPathClosed });
  if (smoothed.nodes.length < 2) return false;
  if (JSON.stringify(smoothed.nodes) === was) { setPathStatus(`Already smooth within ${smoothingPx()} px: nothing changed.`); return false; }
  path.mfcPathNodes = smoothed.nodes; path.mfcPathClosed = smoothed.closed;
  rebuildEditablePath(path, 0); // the first point stays where it is
  canvas.requestRenderAll(); pushHistory(); refreshPathPanel();
  setPathStatus(`Smoothed: ${before} points, now ${smoothed.nodes.length}.`);
  return true;
}

/** The Pen / Path panel's Freehand parts: Smoothing and Close the path with the tool; Smooth for a selected path. */
export function refreshFreehandPanel(activePath) {
  const tool = currentTool === 'freehand';
  $('path-freehand-options').classList.toggle('hidden', !(tool || activePath));
  $('freehand-close-label').classList.toggle('hidden', !tool);
  $('path-mode-row').classList.toggle('hidden', tool);
  $('freehand-hint').classList.toggle('hidden', !tool);
  $('path-pen-hint').classList.toggle('hidden', tool);
  $('freehand-smoothing-value').textContent = smoothingPx() > 0 ? smoothingPx() + ' px' : '0 (every point)';
  const button = $('path-smooth'), why = activePath ? smoothRefusal(activePath === canvas.getActiveObject() ? activePath : null) : 'Select one path first';
  button.disabled = !!why;
  button.title = why || `Smooth path: smooth the selected path again from its points, within ${smoothingPx()} screen px (one History step)`;
}

/** Wires the panel's Freehand controls (once, at start-up). */
export function installFreehand() {
  $('freehand-smoothing').addEventListener('input', () => refreshPathPanel());
  $('path-smooth').addEventListener('click', () => smoothSelectedPath());
}

// ---- tool interface (used by tools/tool-switch.js) ----
function activateFreehandTool() { setPathStatus('Drag to draw a line; it is smoothed when you release it.', true); }
export { activateFreehandTool as activate, cancelFreehand as deactivate };
