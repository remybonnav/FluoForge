/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Drawing the editing canvas cheaply on large and multi-page figures (P4-T5). View only: exports, the project and
   Copy out draw from the full previews (or recomposite from the source data) as before.
   - Only what is in the visible part of the scrolling area is drawn. The canvas element was once as large as
     every page at the zoom, so pages scrolled out of view were drawn on every change; it is now the visible area
     itself (js/core/zoom.js), and this keeps the drawing to it.
   - An image shown at half its preview's resolution or less is drawn from a smaller copy of the preview
     (createImageBitmap, high-quality resizing), made once per size and kept with the preview: zoomed out, a
     2048 px preview is no longer scaled down to a few hundred pixels on every redraw, and it is not aliased. */

import { canvas } from './state.js';
import { canvasViewMetrics } from './zoom.js';

/** Counters for the tests: smaller copies made, images drawn from one or from the full preview. */
export const viewStats = { reducedMade: 0, reducedDrawn: 0, fullDrawn: 0 };
export const viewOptions = { cull: true, reduce: true };

const MARGIN = 0.5; // of the visible width and height, drawn on each side so short scrolls need no redraw
let drawnRect = null; // the scene area of the last drawing of the canvas, or null when it drew everything

/** True while the canvas draws itself on screen (not in toDataURL / toCanvasElement, which set contextTop to null). */
const onScreen = c => c === canvas && c.contextTop && c.interactive !== false;

/** The scene (document) area visible in #canvas-wrap, grown by MARGIN; null when it cannot be measured. */
export function visibleSceneRect(margin = MARGIN) {
  const wrap = document.getElementById('canvas-wrap');
  if (!wrap || !canvas || !wrap.clientWidth || !wrap.clientHeight) return null;
  const m = canvasViewMetrics(), vpt = canvas.viewportTransform, z = vpt[0] || 1;
  const x0 = wrap.scrollLeft - m.offsetX, y0 = wrap.scrollTop - m.offsetY;
  const dx = wrap.clientWidth * margin, dy = wrap.clientHeight * margin;
  return { left: (x0 - dx - vpt[4]) / z, top: (y0 - dy - vpt[5]) / z,
    right: (x0 + wrap.clientWidth + dx - vpt[4]) / z, bottom: (y0 + wrap.clientHeight + dy - vpt[5]) / z };
}

/** The smaller copy of `element` to draw it at `ratio` device pixels per preview pixel, or null for the preview itself. */
function reducedCopy(element, ratio, obj) {
  if (!viewOptions.reduce || typeof createImageBitmap !== 'function' || !(element instanceof HTMLCanvasElement)) return null;
  if (!(ratio > 0) || ratio > 0.5 || element.width < 64 || element.height < 64) return null;
  // Powers of two: 1/2, 1/4, ...; never fewer device pixels than drawn.
  const factor = Math.max(2 ** -Math.floor(Math.log2(1 / ratio)), 16 / Math.min(element.width, element.height));
  if (factor >= 1) return null;
  let entry = element.mfcReduced;
  const usable = entry && entry.bitmap && entry.width === element.width && entry.height === element.height ? entry : null;
  if (!entry || entry.factor !== factor || entry.width !== element.width || entry.height !== element.height) {
    const previous = usable, next = { factor, width: element.width, height: element.height, bitmap: null };
    element.mfcReduced = next;
    createImageBitmap(element, { resizeWidth: Math.max(1, Math.round(element.width * factor)), resizeHeight: Math.max(1, Math.round(element.height * factor)), resizeQuality: 'high' })
      .then(bitmap => {
        if (element.mfcReduced !== next) { bitmap.close(); return; }
        next.bitmap = bitmap; viewStats.reducedMade++;
        if (previous && previous.bitmap) previous.bitmap.close();
        obj.dirty = true;
        canvas.requestRenderAll();
        if (typeof MFC_TIFF.onMemoryChange === 'function') MFC_TIFF.onMemoryChange();
      })
      .catch(() => { if (element.mfcReduced === next) element.mfcReduced = null; });
    entry = next;
  }
  return entry.bitmap ? entry : usable; // the earlier size until the new one is ready
}

export function installViewRendering() {
  if (!canvas || canvas.__mfcViewRendering) return;
  canvas.__mfcViewRendering = true;

  // ---- images drawn small: from a smaller copy of their preview ----
  const baseFill = fabric.Image.prototype._renderFill;
  fabric.Image.prototype._renderFill = function (ctx) {
    const element = this._element;
    if (!element || !onScreen(this.canvas) || this.canvas !== canvas) return baseFill.call(this, ctx);
    const t = ctx.getTransform(), fx = this._filterScalingX || 1, fy = this._filterScalingY || 1;
    const copy = reducedCopy(element, Math.min(Math.hypot(t.a, t.b) / fx, Math.hypot(t.c, t.d) / fy), this);
    if (!copy) { viewStats.fullDrawn++; return baseFill.call(this, ctx); }
    // As Fabric's own _renderFill, with the source rectangle in the copy's pixels.
    const w = this.width, h = this.height, ew = element.width, eh = element.height;
    const cx = Math.max(this.cropX, 0), cy = Math.max(this.cropY, 0), sx = cx * fx, sy = cy * fy;
    const sw = Math.min(w * fx, ew - sx), sh = Math.min(h * fy, eh - sy);
    const kx = copy.bitmap.width / ew, ky = copy.bitmap.height / eh;
    viewStats.reducedDrawn++;
    ctx.drawImage(copy.bitmap, sx * kx, sy * ky, sw * kx, sh * ky, -w / 2, -h / 2, Math.min(w, ew / fx - cx), Math.min(h, eh / fy - cy));
  };

  // ---- only the visible part of the scrolling area ----
  const baseBounds = canvas.calcViewportBoundaries;
  canvas.calcViewportBoundaries = function () {
    const result = baseBounds.call(this);
    if (!onScreen(this)) return result; // toCanvasElement: everything, and the part drawn on screen is unchanged
    drawnRect = null;
    if (!viewOptions.cull) return result;
    const r = visibleSceneRect();
    const c = this.vptCoords;
    if (!r || !c || !c.tl || !c.br) return result;
    const left = Math.max(c.tl.x, r.left), top = Math.max(c.tl.y, r.top), right = Math.min(c.br.x, r.right), bottom = Math.min(c.br.y, r.bottom);
    if (!(right > left && bottom > top)) return result;
    this.vptCoords = { tl: new fabric.Point(left, top), tr: new fabric.Point(right, top), bl: new fabric.Point(left, bottom), br: new fabric.Point(right, bottom) };
    drawnRect = { left, top, right, bottom, bounds: { left: c.tl.x, top: c.tl.y, right: c.br.x, bottom: c.br.y } };
    return this.vptCoords;
  };
  const wrap = document.getElementById('canvas-wrap');
  if (wrap) wrap.addEventListener('scroll', () => {
    if (!drawnRect) return;
    const v = visibleSceneRect(0), b = drawnRect.bounds;
    const r = v && { left: Math.max(v.left, b.left), top: Math.max(v.top, b.top), right: Math.min(v.right, b.right), bottom: Math.min(v.bottom, b.bottom) };
    if (r && (r.left < drawnRect.left || r.top < drawnRect.top || r.right > drawnRect.right || r.bottom > drawnRect.bottom)) canvas.requestRenderAll();
  }, { passive: true });
  window.addEventListener('resize', () => { if (drawnRect) canvas.requestRenderAll(); });
}
