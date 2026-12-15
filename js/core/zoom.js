/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Zoom: canvas size and viewport for a zoom level, zoom anchors (selection, cursor or view centre) and scrolling. */

import { docExtent, pageBounds, pageCount, pageIndexForBox } from './pages.js';
import { canvas, documentOpen } from './state.js';

// ---- zoom (resizes the actual canvas element too, so the document boundary
// visibly scales with it — not just the objects inside a fixed-size canvas) ----
//
// PAGE_PAD adds a pasteboard margin (in doc-space px, so it scales with zoom like
// everything else) around the document on all sides. Object coordinates stay
// doc-relative (0,0 = top-left of the page) exactly as before — we only shift the
// canvas *viewport* by PAGE_PAD so the page renders inset from the canvas edge.
// Before this, the fabric canvas element was sized to EXACTLY the document, so
// anything positioned outside [0,docW]x[0,docH] fell outside the canvas's own pixel
// bounds — it couldn't be drawn or receive mouse events, which is why dragging an
// object past the document edge made it vanish and become permanently unselectable.
export const PAGE_PAD = 260;
export let zoomLevel = 1;

// ---- the pasteboard (P-board): every object stays in view, also off the page ----
// The canvas covers the pages plus PAGE_PAD on each side, grown to take in every object (plus PAGE_PAD
// around it), so an object left off the page is drawn whole and can be clicked. Only the pages are exported.
// `board` is that box in document px; doc (0,0) is drawn -board.left, -board.top in from the canvas edge.
// The canvas element must stay drawable: its growth beyond the pages stops at MAX_SIDE device px per side.
const BOARD_STEP = 100;   // the board grows and shrinks in steps of this (doc px), so small moves change nothing
const MAX_SIDE = 16000;   // device px: under the largest canvas browsers draw (16384 in Chromium)
let board = null;
/** Where document (0, 0) is, in document px from the canvas's top-left corner. */
export function boardOrigin() { return board ? { x: -board.left, y: -board.top } : { x: PAGE_PAD, y: PAGE_PAD }; }
/** The document box the canvas covers now ({ left, top, width, height }, document px). */
export function boardBounds() { return board ? { ...board } : null; }
const shown = o => !o.mfcIsPageBounds && o.visible !== false;
/** The box the canvas should cover at zoom `z`: the pages, every object, PAGE_PAD around them, within MAX_SIDE. */
export function boardFor(z = zoomLevel) {
  const docPx = docExtent();
  const pages = { left: -PAGE_PAD, top: -PAGE_PAD, right: docPx.width + PAGE_PAD, bottom: docPx.height + PAGE_PAD };
  const want = { ...pages };
  for (const o of canvas.getObjects()) {
    if (!shown(o)) continue;
    const b = o.getBoundingRect(true, true);
    if (![b.left, b.top, b.width, b.height].every(Number.isFinite)) continue;
    // Only an object reaching past the pages' margin grows the board (so a figure on its page keeps it as it was).
    if (b.left < pages.left) want.left = Math.min(want.left, Math.floor((b.left - PAGE_PAD) / BOARD_STEP) * BOARD_STEP);
    if (b.top < pages.top) want.top = Math.min(want.top, Math.floor((b.top - PAGE_PAD) / BOARD_STEP) * BOARD_STEP);
    if (b.left + b.width > pages.right) want.right = Math.max(want.right, Math.ceil((b.left + b.width + PAGE_PAD) / BOARD_STEP) * BOARD_STEP);
    if (b.top + b.height > pages.bottom) want.bottom = Math.max(want.bottom, Math.ceil((b.top + b.height + PAGE_PAD) / BOARD_STEP) * BOARD_STEP);
  }
  // Growth past the pages' own box shares what is left under MAX_SIDE; the pages' box itself is never cut.
  const limit = MAX_SIDE / (z * (fabric.devicePixelRatio || 1));
  for (const [lo, hi] of [['left', 'right'], ['top', 'bottom']]) {
    const before = pages[lo] - want[lo], after = want[hi] - pages[hi], room = Math.max(0, limit - (pages[hi] - pages[lo]));
    if (before + after > room) {
      const k = room / (before + after);
      want[lo] = pages[lo] - Math.floor(before * k); want[hi] = pages[hi] + Math.floor(after * k);
    }
  }
  return { left: want.left, top: want.top, width: want.right - want.left, height: want.bottom - want.top };
}

export function updateZoomDisplay() {
  const el = document.getElementById('zoom-display');
  if (el) el.textContent = Math.round(zoomLevel * 100) + '%';
}
export function zoomIn() { setZoom(zoomLevel * 1.2, zoomAnchor()); }
export function zoomOut() { setZoom(zoomLevel / 1.2, zoomAnchor()); }
export function zoomReset() { setZoom(1, zoomAnchor()); }

// The canvas element grows/shrinks with zoom inside the scrolling #canvas-wrap, so a
// zoom anchor is a document point plus where it should appear in the visible area;
// after resizing, the wrap is scrolled to put that point back there.
export function canvasViewMetrics() {
  const wrap = document.getElementById('canvas-wrap');
  const wrapRect = wrap.getBoundingClientRect(), elRect = canvas.lowerCanvasEl.getBoundingClientRect();
  return { wrap, rect: wrapRect,
    offsetX: elRect.left - wrapRect.left - wrap.clientLeft + wrap.scrollLeft,
    offsetY: elRect.top - wrapRect.top - wrap.clientTop + wrap.scrollTop };
}
export function viewCenterAnchor() {
  const m = canvasViewMetrics();
  const view = { x: m.wrap.clientWidth / 2, y: m.wrap.clientHeight / 2 };
  const o = boardOrigin();
  return { view, doc: { x: (m.wrap.scrollLeft + view.x - m.offsetX) / zoomLevel - o.x,
    y: (m.wrap.scrollTop + view.y - m.offsetY) / zoomLevel - o.y } };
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
    return { doc: { x: p.x, y: p.y }, view: { x: pointerEvent.clientX - m.rect.left, y: pointerEvent.clientY - m.rect.top } };
  }
  return viewCenterAnchor();
}
export function scrollToAnchor(anchor) {
  const m = canvasViewMetrics();
  const o = boardOrigin();
  m.wrap.scrollLeft = m.offsetX + (anchor.doc.x + o.x) * zoomLevel - anchor.view.x;
  m.wrap.scrollTop = m.offsetY + (anchor.doc.y + o.y) * zoomLevel - anchor.view.y;
}
/** Fit the selection in the visible area, centered. */
export function zoomToSelection() {
  const active = canvas.getActiveObject();
  if (!active) { MFC_UI.toast('Select an object to zoom to it.'); return; }
  const b = active.getBoundingRect(true, true), wrap = document.getElementById('canvas-wrap');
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
  const b = pageBounds(index), wrap = document.getElementById('canvas-wrap');
  const z = 0.92 * Math.min(wrap.clientWidth / Math.max(1, b.width), wrap.clientHeight / Math.max(1, b.height));
  setZoom(z, { doc: { x: b.left + b.width / 2, y: b.top + b.height / 2 }, view: { x: wrap.clientWidth / 2, y: wrap.clientHeight / 2 } });
}

export function setZoom(z, anchor = null) {
  zoomLevel = Math.min(20, Math.max(0.05, z));
  if (!documentOpen) {
    board = null;
    canvas.setDimensions({ width: Math.max(1, document.getElementById('canvas-wrap').clientWidth),
      height: Math.max(1, document.getElementById('canvas-wrap').clientHeight) });
    canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
    canvas.requestRenderAll();
    updateZoomDisplay();
    return;
  }
  board = boardFor(zoomLevel);
  canvas.setZoom(zoomLevel);
  canvas.setWidth(board.width * zoomLevel);
  canvas.setHeight(board.height * zoomLevel);
  // Pan the viewport so doc-space (0,0) lands inside the pasteboard (PAGE_PAD in from the canvas edge, or
  // more where objects lie off the page). The export compositor uses document coordinates directly and
  // clips the generated SVG/PDF/TIFF to the page bounds.
  const vpt = canvas.viewportTransform;
  vpt[4] = -board.left * zoomLevel;
  vpt[5] = -board.top * zoomLevel;
  canvas.setViewportTransform(vpt);
  if (anchor) scrollToAnchor(anchor);
  canvas.calcOffset();
  canvas.requestRenderAll();
  updateZoomDisplay();
}
export function getZoomLevel() { return zoomLevel; }

/**
 * Grows or shrinks the pasteboard to the objects (after one is added, moved, resized or removed, an undo or
 * a project opened), keeping what is in view where it is. Waits for the end of a drag: the canvas does not
 * move under the pointer. Called often; it does nothing unless the board changes.
 */
let boardQueued = false;
export function fitBoard() {
  if (!documentOpen || !board || boardQueued) return;
  boardQueued = true;
  requestAnimationFrame(() => {
    boardQueued = false;
    if (!documentOpen || !board || canvas._currentTransform) return;
    const next = boardFor(zoomLevel);
    if (next.left === board.left && next.top === board.top && next.width === board.width && next.height === board.height) return;
    setZoom(zoomLevel, viewCenterAnchor());
    canvas.renderAll(); // now, so what is placed over the canvas (badges, outlines) follows in the same frame
  });
}
