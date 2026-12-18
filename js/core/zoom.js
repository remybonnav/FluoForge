/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Zoom and the view: an infinite canvas. The canvas element is the size of the visible area (#canvas-wrap) at
   every zoom, and the view moves over the document: the viewport transform says which part is shown. So an object
   anywhere is drawn whole as soon as it is in view (also while it is dragged), and the canvas never has more pixels
   than the screen shows, at any zoom.
   The scroll bars stay: #canvas-scroll is an empty block as large as the scroll range (the pages and every object,
   one view around them, and the view itself), and the canvas sticks to the visible area inside it (CSS sticky).
   A scroll sets the viewport transform from the scroll position. Only the pages are exported. */

import { docExtent, pageBounds, pageCount, pageIndexForBox } from './pages.js';
import { canvas, documentOpen } from './state.js';

// The least margin around the pages and objects in the scroll range (doc px), whatever the size of the view.
export const PAGE_PAD = 260;
export let zoomLevel = 1;

// The scroll range, in screen px at the current zoom: the document point (x, y) is at (x * zoom - range.x0,
// y * zoom - range.y0) inside #canvas-scroll, whose size is range.w × range.h.
let range = null;
let lastScroll = 0; // when the view was last scrolled (ms): the range is not changed under a scroll in progress

const wrapEl = () => document.getElementById('canvas-wrap');
const spacerEl = () => document.getElementById('canvas-scroll');
/** The visible area's size (CSS px), without the scroll bars. */
function viewSize() { const w = wrapEl(); return { w: Math.max(1, w.clientWidth), h: Math.max(1, w.clientHeight) }; }

/** Where document (0, 0) is, in document px from the canvas's top-left corner. */
export function viewOrigin() { const v = canvas.viewportTransform; return { x: v[4] / v[0], y: v[5] / v[3] }; }
/** The document box in view now ({ left, top, width, height }, document px). */
export function viewRect() {
  const v = canvas.viewportTransform, s = viewSize();
  return { left: -v[4] / v[0], top: -v[5] / v[3], width: s.w / v[0], height: s.h / v[3] };
}
/** The scroll range now ({ x0, y0, w, h }, screen px at the zoom), or null with no figure open. */
export function scrollRange() { return range ? { ...range } : null; }

const shown = o => !o.mfcIsPageBounds && o.visible !== false;
/** An object's box in document px, from its own absolute transform (also inside a selection or a group).
    The line of an object drawn with strokeUniform keeps its width whatever the object's scale (boxes, ellipses,
    Pen paths, lines): as in Fabric's own bounding box, it is added to the outline once scaled (and skewed), before
    the rotation, instead of being scaled with it. Scaled, a flat line stretched by a side handle (a vertical scale
    of 1716 for a height of 0) counted as thousands of px tall, and the scroll range grew with it (P7-T2). */
export function absoluteBox(o) {
  const m = o.calcTransformMatrix();
  let corners;
  if (o.strokeUniform) {
    const q = fabric.util.qrDecompose(m), line = o.stroke && o.stroke !== 'transparent' ? (o.strokeWidth || 0) : 0;
    const shape = fabric.util.composeMatrix({ scaleX: q.scaleX, scaleY: q.scaleY, skewX: q.skewX });
    const w = o.width || 0, h = o.height || 0;
    const xs = [], ys = [];
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = fabric.util.transformPoint(new fabric.Point(sx * w / 2, sy * h / 2), shape);
      xs.push(p.x); ys.push(p.y);
    }
    const hx = (Math.max(...xs) - Math.min(...xs) + line) / 2, hy = (Math.max(...ys) - Math.min(...ys) + line) / 2;
    const turn = fabric.util.composeMatrix({ angle: q.angle, translateX: q.translateX, translateY: q.translateY });
    corners = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]].map(([x, y]) => fabric.util.transformPoint(new fabric.Point(x, y), turn));
  } else {
    const d = o._getNonTransformedDimensions();
    corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => fabric.util.transformPoint(new fabric.Point(sx * d.x / 2, sy * d.y / 2), m));
  }
  const xs = corners.map(p => p.x), ys = corners.map(p => p.y);
  const left = Math.min(...xs), top = Math.min(...ys);
  return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}
/** The pages and every object shown ({ left, top, right, bottom }, document px). */
export function contentBounds() {
  const d = docExtent(), c = { left: 0, top: 0, right: d.width, bottom: d.height };
  for (const o of canvas.getObjects()) {
    if (!shown(o)) continue;
    const b = absoluteBox(o);
    if (![b.left, b.top, b.width, b.height].every(Number.isFinite)) continue;
    c.left = Math.min(c.left, b.left); c.top = Math.min(c.top, b.top);
    c.right = Math.max(c.right, b.left + b.width); c.bottom = Math.max(c.bottom, b.top + b.height);
  }
  return c;
}
/** The scroll range for a view whose top-left corner is at (x, y) screen px at zoom z: the content, one view
    (and at least PAGE_PAD) around it, and the view itself, so setting it never moves what is in view. */
function rangeFor(z, x, y) {
  const c = contentBounds(), s = viewSize(), mx = Math.max(s.w, PAGE_PAD * z), my = Math.max(s.h, PAGE_PAD * z);
  const x0 = Math.floor(Math.min(c.left * z - mx, x)), y0 = Math.floor(Math.min(c.top * z - my, y));
  const x1 = Math.ceil(Math.max(c.right * z + mx, x + s.w)), y1 = Math.ceil(Math.max(c.bottom * z + my, y + s.h));
  return { x0, y0, w: x1 - x0, h: y1 - y0 };
}
/** Shows the view whose top-left corner is at (x, y) screen px at the current zoom: the scroll range, the scroll
    position and the viewport transform. */
function showView(x, y) {
  const wrap = wrapEl(), spacer = spacerEl(), z = zoomLevel;
  const s = viewSize();
  if (canvas.getWidth() !== s.w || canvas.getHeight() !== s.h) canvas.setDimensions({ width: s.w, height: s.h });
  range = rangeFor(z, x, y);
  spacer.style.width = range.w + 'px';
  spacer.style.height = range.h + 'px';
  wrap.scrollLeft = x - range.x0;
  wrap.scrollTop = y - range.y0;
  followScroll();
}
/** The viewport transform from the scroll position (a scroll moves the view). */
function followScroll() {
  if (!range) return;
  const wrap = wrapEl(), z = zoomLevel;
  canvas.setViewportTransform([z, 0, 0, z, -(range.x0 + wrap.scrollLeft), -(range.y0 + wrap.scrollTop)]);
  canvas.calcOffset(); // the canvas stays in place while the frame scrolls: Fabric's pointer offset changes
}

export function updateZoomDisplay() {
  const el = document.getElementById('zoom-display');
  if (el) el.textContent = Math.round(zoomLevel * 100) + '%';
}
export function zoomIn() { setZoom(zoomLevel * 1.2, zoomAnchor()); }
export function zoomOut() { setZoom(zoomLevel / 1.2, zoomAnchor()); }
export function zoomReset() { setZoom(1, zoomAnchor()); }

// A zoom anchor is a document point plus where it should appear in the visible area.
export function canvasViewMetrics() {
  const wrap = wrapEl();
  const wrapRect = wrap.getBoundingClientRect(), elRect = canvas.lowerCanvasEl.getBoundingClientRect();
  return { wrap, rect: wrapRect,
    offsetX: elRect.left - wrapRect.left - wrap.clientLeft + wrap.scrollLeft,
    offsetY: elRect.top - wrapRect.top - wrap.clientTop + wrap.scrollTop };
}
export function viewCenterAnchor() {
  const s = viewSize(), v = canvas.viewportTransform, view = { x: s.w / 2, y: s.h / 2 };
  return { view, doc: { x: (view.x - v[4]) / v[0], y: (view.y - v[5]) / v[3] } };
}
/** Selection center (brought to the middle of the view) if something is selected, otherwise the cursor (wheel) or the view center (buttons/shortcuts). */
export function zoomAnchor(pointerEvent) {
  if (!documentOpen) return null;
  const active = canvas.getActiveObject();
  const m = canvasViewMetrics();
  if (active) {
    const b = active.getBoundingRect(true, true);
    return { doc: { x: b.left + b.width / 2, y: b.top + b.height / 2 },
      view: { x: m.wrap.clientWidth / 2, y: m.wrap.clientHeight / 2 } };
  }
  if (pointerEvent) {
    const p = canvas.getPointer(pointerEvent);
    return { doc: { x: p.x, y: p.y }, view: { x: pointerEvent.clientX - m.rect.left - m.wrap.clientLeft, y: pointerEvent.clientY - m.rect.top - m.wrap.clientTop } };
  }
  return viewCenterAnchor();
}
/** Moves the view so the anchor's document point is at its place in the visible area. */
export function scrollToAnchor(anchor) {
  if (!documentOpen || !range) return;
  showView(anchor.doc.x * zoomLevel - anchor.view.x, anchor.doc.y * zoomLevel - anchor.view.y);
  canvas.requestRenderAll();
}
/** Fit the selection in the visible area, centered. */
export function zoomToSelection() {
  const active = canvas.getActiveObject();
  if (!active) { MFC_UI.toast('Select an object to zoom to it.'); return; }
  const b = active.getBoundingRect(true, true), wrap = wrapEl();
  const z = 0.85 * Math.min(wrap.clientWidth / Math.max(1, b.width), wrap.clientHeight / Math.max(1, b.height));
  setZoom(z, { doc: { x: b.left + b.width / 2, y: b.top + b.height / 2 }, view: { x: wrap.clientWidth / 2, y: wrap.clientHeight / 2 } });
}

/** The page in the middle of the view (or, on the pasteboard, the nearest one): 0-based. */
export function currentPageIndex() {
  if (!documentOpen) return 0;
  const { x, y } = viewCenterAnchor().doc, at = pageIndexForBox({ left: x, top: y, width: 1, height: 1 });
  if (at >= 0) return at;
  let best = 0, gap = Infinity;
  for (let i = 0; i < pageCount(); i++) { const b = pageBounds(i), d = Math.max(b.top - y, y - (b.top + b.height), 0); if (d < gap) { gap = d; best = i; } }
  return best;
}
/** Fit page (Ctrl+0, P4-T2): the page in view, as large as fits, centred. */
export function zoomToPage(index = currentPageIndex()) {
  if (!documentOpen) return;
  const b = pageBounds(index), wrap = wrapEl();
  const z = 0.92 * Math.min(wrap.clientWidth / Math.max(1, b.width), wrap.clientHeight / Math.max(1, b.height));
  setZoom(z, { doc: { x: b.left + b.width / 2, y: b.top + b.height / 2 }, view: { x: wrap.clientWidth / 2, y: wrap.clientHeight / 2 } });
}

/** Fit all (P7-T2): the pages and every object shown, as large as fits, centred; finds an object lost far away. */
export function zoomToAll() {
  if (!documentOpen) return;
  const c = contentBounds(), wrap = wrapEl(), w = c.right - c.left, h = c.bottom - c.top;
  const z = 0.92 * Math.min(wrap.clientWidth / Math.max(1, w), wrap.clientHeight / Math.max(1, h));
  setZoom(z, { doc: { x: c.left + w / 2, y: c.top + h / 2 }, view: { x: wrap.clientWidth / 2, y: wrap.clientHeight / 2 } });
}

/** Sets the zoom; `anchor` ({ doc, view }) is the document point kept at its place in the view (by default the
    point in the middle of the view; for a figure just opened, the page's corner PAGE_PAD in from the view's). */
export function setZoom(z, anchor = null) {
  const before = range ? viewCenterAnchor() : null;
  zoomLevel = Math.min(20, Math.max(0.05, z));
  if (!documentOpen) {
    range = null;
    const spacer = spacerEl();
    if (spacer) { spacer.style.width = ''; spacer.style.height = ''; }
    canvas.setDimensions({ width: Math.max(1, wrapEl().clientWidth), height: Math.max(1, wrapEl().clientHeight) });
    canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
    canvas.requestRenderAll();
    updateZoomDisplay();
    return;
  }
  const a = anchor || before || { doc: { x: 0, y: 0 }, view: { x: PAGE_PAD * zoomLevel, y: PAGE_PAD * zoomLevel } };
  showView(a.doc.x * zoomLevel - a.view.x, a.doc.y * zoomLevel - a.view.y);
  canvas.requestRenderAll();
  updateZoomDisplay();
}
export function getZoomLevel() { return zoomLevel; }

/**
 * Fits the scroll range to the pages and objects (after one is added, moved, resized or removed, an undo or a
 * project opened). The view does not move: only the scroll bars change. Waits while the view is being scrolled,
 * so the range never changes under a scroll bar being dragged. Called often; it does nothing unless the range changes.
 */
let rangeQueued = false;
export function fitScrollRange() {
  if (!documentOpen || !range || rangeQueued) return;
  rangeQueued = true;
  const run = () => {
    if (!documentOpen || !range) { rangeQueued = false; return; }
    const quiet = performance.now() - lastScroll;
    if (quiet < 250) { setTimeout(run, 260 - quiet); return; }
    rangeQueued = false;
    const wrap = wrapEl(), x = range.x0 + wrap.scrollLeft, y = range.y0 + wrap.scrollTop;
    const next = rangeFor(zoomLevel, x, y);
    if (next.x0 === range.x0 && next.y0 === range.y0 && next.w === range.w && next.h === range.h) return;
    showView(x, y);
  };
  requestAnimationFrame(run);
}

/** Wires the view to the frame: a scroll moves it, a new size of the visible area resizes the canvas. */
export function installView() {
  const wrap = wrapEl();
  document.getElementById('zoom-page')?.addEventListener('click', () => zoomToPage()); // Fit page, the button of the top bar (P7-T2)
  wrap.addEventListener('scroll', () => {
    if (!range) return;
    lastScroll = performance.now();
    followScroll();
  }, { passive: true });
  window.addEventListener('resize', () => {
    if (!documentOpen || !range) return;
    const s = viewSize();
    if (canvas.getWidth() === s.w && canvas.getHeight() === s.h) return;
    showView(range.x0 + wrap.scrollLeft, range.y0 + wrap.scrollTop); // the view's top-left corner stays
    canvas.requestRenderAll();
  });
}
