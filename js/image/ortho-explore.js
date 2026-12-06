/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Exploring an orthogonal views panel (P5-T11), as the 3D view is turned (js/image/view3d-navigate.js), without
   touching the rest of the figure. Every ortho panel on the page has a crosshair badge in its top-left corner (a
   DOM button over the canvas: never part of the figure or of an export). Clicking it, or "Explore" in the Channels
   panel's Orthogonal views section, enters the panel: it is outlined, with a small toolbar (Fit, Done), and the
   mouse, the wheel and the keys over it act on the views, never on the panel or the page:
     drag in XY: X and Y; in XZ: X and Z; in YZ: Y and Z (the crosshair follows the pointer);
     wheel, PageUp / PageDown, or , and .: the slice Z (Shift: 10 at a time); arrows: X and Y (Shift: 10);
     Ctrl+wheel, + and −: zoom about the pointer; Space+drag, middle-drag or right-drag: pan; 0 or Home: fit;
     Esc, Enter, Done or a click outside the panel: finish.
   The crosshair moves at once; the views are cut again from the raw planes as fast as they can be (the latest
   position wins). The Channels panel stays usable (ranges, colours, channels shown and the section's fields): the
   panel shows each change, as it is its own render. Finishing keeps the new position as one History step. */

import { canvas, registry } from '../core/state.js';
import { normalizeOrtho, orthoWindow, panBy, viewAt, voxelAt, zoomAbout } from './ortho-model.js';

const rawOf = img => (img && registry[img.mfcId] ? registry[img.mfcId].rawImage : null);
const isOrthoPanel = img => { const raw = rawOf(img); return !!(raw && raw.stack && raw.ortho); };
const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="1.5"/><path d="M12 3.5v17M3.5 12h17"/><circle cx="12" cy="12" r="2.6"/></svg>';
let session = null, layer = null;
let hooks = { changed: null, finished: null, refresh: null };

/** Connects what exploring calls back (js/image/ortho.js): the settings moved, exploring finished, refresh the controls. */
export function setExploreHooks(h) { hooks = { ...hooks, ...h }; }
/** Whether `img` (or any panel, without it) is being explored. */
export const isExploring = img => !!session && (!img || session.img === img);
/** The settings being explored (a copy), or null. */
export const exploringSettings = () => (session ? { ...session.o, crosshair: { ...session.o.crosshair }, center: session.o.center.slice() } : null);
/** A field of the section changed the settings while exploring (that change has its own History step). */
export function syncExploring(next) { if (session) session.o = normalizeOrtho(next, dimsOf(session.raw)); }

const dimsOf = raw => ({ width: raw.stackSize.width, height: raw.stackSize.height, sizeZ: raw.stack.sizeZ, sizeT: raw.stack.sizeT });
const stripped = o => ({ x: o.x, y: o.y, z: o.z, zoom: o.zoom, center: o.center });

// ---- badges ----
function pageBox(o) {
  const m = o.calcTransformMatrix(), d = o._getNonTransformedDimensions(), w = d.x / 2, h = d.y / 2;
  return fabric.util.makeBoundingBoxFromPoints([[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => fabric.util.transformPoint(new fabric.Point(x, y), m)));
}
function badgeLayer() {
  if (layer && layer.isConnected) return layer;
  layer = document.createElement('div');
  layer.className = 'view3d-badges ortho-badges';
  canvas.wrapperEl.append(layer);
  return layer;
}
/** Places a crosshair badge on every ortho panel on the page (canvas 'after:render'); also keeps the explored panel's outline on it. */
export function placeOrthoBadges() {
  if (!canvas || !canvas.wrapperEl) return;
  if (session) followPanel();
  const host = badgeLayer();
  const k = canvas.upperCanvasEl.getBoundingClientRect().width / canvas.getWidth() || 1, vpt = canvas.viewportTransform;
  const panels = canvas.getObjects().filter(o => o.mfcType === 'mfcImage' && o.visible !== false && isOrthoPanel(o) && !isExploring(o));
  while (host.children.length > panels.length) host.lastChild.remove();
  panels.forEach((img, i) => {
    let badge = host.children[i];
    if (!badge) {
      badge = document.createElement('button');
      badge.type = 'button'; badge.className = 'view3d-badge ortho-badge'; badge.tabIndex = -1; badge.innerHTML = CROSS;
      badge.title = 'Explore these orthogonal views: drag to move the crosshair, wheel for the slice, Ctrl+wheel to zoom; Esc or a click outside to finish';
      badge.setAttribute('aria-label', 'Explore these orthogonal views');
      for (const type of ['pointerdown', 'mousedown', 'dblclick', 'contextmenu']) badge.addEventListener(type, e => { e.preventDefault(); e.stopPropagation(); });
      badge.addEventListener('click', e => {
        e.preventDefault(); e.stopPropagation();
        const target = canvas.getObjects().find(o => o.mfcId === badge.dataset.id);
        if (!target) return;
        selectPanel(target);
        startExploring(target).catch(error => MFC_ERRORS.report(error, { title: 'Could not explore the orthogonal views' }));
      });
      host.append(badge);
    }
    badge.dataset.id = img.mfcId;
    const b = pageBox(img);
    badge.style.left = Math.round((b.left * vpt[0] + vpt[4]) * k + 8) + 'px';
    badge.style.top = Math.round((b.top * vpt[3] + vpt[5]) * k + 8) + 'px';
  });
}
function selectPanel(img) {
  const active = canvas.getActiveObject();
  if (active === img || (active && active.type === 'activeSelection' && active.contains(img))) return;
  canvas.discardActiveObject();
  canvas.setActiveObject(img);
  canvas.requestRenderAll();
}

// ---- the outline over the panel ----
function panelMatrix(img) {
  const k = canvas.upperCanvasEl.getBoundingClientRect().width / canvas.getWidth() || 1;
  const m = fabric.util.multiplyTransformMatrices(canvas.viewportTransform, img.calcTransformMatrix());
  return fabric.util.multiplyTransformMatrices(m, [1, 0, 0, 1, -img.width / 2, -img.height / 2]).map(v => v * k);
}
function followPanel() {
  const s = session, img = s.img;
  if (!canvas.contains(img, true) || !registry[img.mfcId] || rawOf(img) !== s.raw) { finishExploring({ keep: false }); return; }
  const t = panelMatrix(img);
  Object.assign(s.box.style, { width: img.width + 'px', height: img.height + 'px', transform: `matrix(${t.join(',')})` });
  s.matrix = t;
  const corners = [[0, 0], [img.width, 0], [img.width, img.height], [0, img.height]].map(([x, y]) => [t[0] * x + t[2] * y + t[4], t[1] * x + t[3] * y + t[5]]);
  const left = Math.min(...corners.map(c => c[0])), top = Math.min(...corners.map(c => c[1]));
  const wrap = canvas.wrapperEl.parentElement, barH = s.bar.offsetHeight || 30, own = canvas.wrapperEl.getBoundingClientRect(), seen = wrap ? wrap.getBoundingClientRect() : own;
  s.bar.style.left = Math.max(Math.max(0, seen.left - own.left) + 4, left) + 'px';
  s.bar.style.top = Math.max(Math.max(0, seen.top - own.top) + 4, top - barH - 6) + 'px';
  const scale = Math.hypot(t[0], t[1]) || 1;
  s.box.style.outline = `${2 / scale}px solid var(--accent)`; // 2 px on screen, whatever the panel's scale
}
/** Pointer → the panel's planes (source px of the three views' layout). */
function layoutPoint(e) {
  const s = session, r = canvas.wrapperEl.getBoundingClientRect(), [a, b, c, d, ex, fy] = s.matrix;
  const x = e.clientX - r.left - ex, y = e.clientY - r.top - fy, det = a * d - b * c;
  const lx = (d * x - c * y) / det, ly = (-b * x + a * y) / det, img = s.img, ws = registry[img.mfcId].workingScale;
  const kx = Math.round(s.raw.width * ws) / s.raw.width, ky = Math.round(s.raw.height * ws) / s.raw.height;
  return [(lx + (img.cropX || 0)) / kx, (ly + (img.cropY || 0)) / ky];
}

// ---- changes ----
function apply(next) {
  const s = session;
  s.o = normalizeOrtho(next, dimsOf(s.raw));
  s.raw.ortho = { ...s.o, zStepUm: s.raw.ortho.zStepUm ?? null };
  s.changed = JSON.stringify(stripped(s.o)) !== s.start;
  if (hooks.changed) hooks.changed(s.img);
}
const layoutOf = () => session.raw.orthoInfo.layout;
function setVoxel(view, point) {
  const v = voxelAt(layoutOf(), session.o, view, point[0], point[1]), next = { ...session.o };
  for (const key of ['x', 'y', 'z']) if (v[key] != null) next[key] = v[key];
  apply(next);
}
function zoomTo(factor, point = null) {
  const o = session.o, z = zoomAbout(layoutOf(), o, o.zoom * factor, point ? point[0] : null, point ? point[1] : null);
  apply({ ...o, ...z });
}

// ---- input ----
function onPointerDown(e) {
  const s = session;
  e.preventDefault(); e.stopPropagation();
  s.box.focus({ preventScroll: true });
  try { s.box.setPointerCapture(e.pointerId); } catch { /* not a live pointer (a scripted event) */ }
  const point = layoutPoint(e), view = viewAt(layoutOf(), point[0], point[1]);
  const pan = e.button === 1 || e.button === 2 || s.space;
  if (!view) { s.drag = null; return; } // the gap or the empty corner
  s.drag = { id: e.pointerId, pan, view, point };
  if (!pan) setVoxel(view, point);
}
function onPointerMove(e) {
  const s = session, d = s && s.drag;
  if (!d || d.id !== e.pointerId) return;
  e.preventDefault();
  const point = layoutPoint(e);
  if (d.pan) {
    // The picture follows the pointer: in panel-plane px of the views, the window moves the other way.
    const dx = point[0] - d.point[0], dy = point[1] - d.point[1], o = s.o;
    if (dx || dy) apply({ ...o, center: panBy(layoutOf(), o, d.view, dx, dy) });
    d.point = point;
    // The point under the pointer stays the same voxel: measure the next move from where the pointer is now.
    return;
  }
  setVoxel(d.view, point);
}
function onPointerUp(e) { const s = session; if (s && s.drag && s.drag.id === e.pointerId) { s.drag = null; try { s.box.releasePointerCapture(e.pointerId); } catch { /* not captured */ } } }
function onWheel(e) {
  const s = session;
  e.preventDefault(); e.stopPropagation();
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1, dy = e.deltaY * unit;
  if (e.ctrlKey || e.metaKey) { zoomTo(Math.exp(-dy * 0.002), layoutPoint(e)); return; }
  // A mouse wheel's notch is one slice; a touchpad's small steps add up to one.
  let steps = 0;
  if (e.deltaMode !== 0 || Math.abs(dy) >= 50) steps = Math.sign(dy);
  else { s.wheel = (s.wheel || 0) + dy; if (Math.abs(s.wheel) >= 50) { steps = Math.sign(s.wheel); s.wheel = 0; } }
  if (steps) apply({ ...s.o, z: s.o.z + steps * (e.shiftKey ? 10 : 1) });
}
function onKey(e) {
  const s = session;
  if (!s || e.key === 'Tab') return;
  e.stopPropagation(); // the figure's shortcuts (Delete, arrows, tools) do not act while exploring
  const o = s.o, step = e.shiftKey ? 10 : 1;
  const keys = {
    ArrowLeft: () => apply({ ...o, x: o.x - step }), ArrowRight: () => apply({ ...o, x: o.x + step }),
    ArrowUp: () => apply({ ...o, y: o.y - step }), ArrowDown: () => apply({ ...o, y: o.y + step }),
    PageUp: () => apply({ ...o, z: o.z - step }), PageDown: () => apply({ ...o, z: o.z + step }),
    ',': () => apply({ ...o, z: o.z - step }), '.': () => apply({ ...o, z: o.z + step }),
    '<': () => apply({ ...o, z: o.z - 10 }), '>': () => apply({ ...o, z: o.z + 10 }),
    '+': () => zoomTo(1.25), '=': () => zoomTo(1.25), '-': () => zoomTo(0.8), _: () => zoomTo(0.8),
    0: () => apply({ ...o, zoom: 1 }), Home: () => apply({ ...o, zoom: 1 }),
    ' ': () => { s.space = true; s.box.classList.add('ortho-explore-pan'); },
    Escape: () => finishExploring(), Enter: () => finishExploring()
  };
  const act = keys[e.key];
  if (act) { e.preventDefault(); act(); }
}
function onKeyUp(e) { const s = session; if (s && e.key === ' ') { s.space = false; s.box.classList.remove('ortho-explore-pan'); } }
function onOutside(e) {
  const s = session;
  if (!s || s.root.contains(e.target)) return;
  const panel = document.getElementById('panel-channels');
  if (panel && panel.contains(e.target)) return; // its fields (X, Y, Z, ranges, LUTs, channels shown) change the panel being explored
  if (e.target.closest && e.target.closest('.modal-backdrop, .color-palette, .lut-popover')) return;
  finishExploring();
}

/**
 * Enters the ortho panel `img`. Resolves once it is outlined and takes the mouse and keys. Only one panel at a
 * time: another one being explored finishes first.
 */
export async function startExploring(img) {
  if (!isOrthoPanel(img)) return false;
  if (session) { if (session.img === img) return true; finishExploring(); }
  const raw = rawOf(img);
  if (!raw.orthoInfo) await MFC_TIFF.ensureOrtho(raw);
  if (!canvas.contains(img, true) || rawOf(img) !== raw) return false;
  if (session) { if (session.img === img) return true; finishExploring(); }
  const root = document.createElement('div');
  root.className = 'view3d-nav-clip';
  const box = document.createElement('div');
  box.className = 'ortho-explore';
  box.tabIndex = 0;
  box.title = 'Drag in a view to move the crosshair · wheel, PageUp/PageDown or , and . change the slice · arrows move X and Y (Shift: by 10) · Ctrl+wheel, + and − zoom · Space+drag or middle-drag pans · 0 fits · Esc or Enter to finish';
  box.setAttribute('role', 'application');
  box.setAttribute('aria-label', 'Orthogonal views being explored. ' + box.title);
  const bar = document.createElement('div');
  bar.className = 'view3d-nav-bar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Orthogonal views');
  const button = (label, title, act) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.title = title; b.addEventListener('click', act); bar.append(b); return b; };
  button('Fit', 'Zoom out to the whole stack (0 or Home)', () => { if (session) apply({ ...session.o, zoom: 1 }); });
  button('Done', 'Keep this position (Esc or Enter, or a click outside the panel)', () => finishExploring()).classList.add('primary');
  root.append(box, bar);
  canvas.wrapperEl.append(root);
  const o = normalizeOrtho(raw.ortho, dimsOf(raw));
  session = { img, raw, o, start: JSON.stringify(stripped(o)), startSettings: { ...raw.ortho }, changed: false, root, box, bar, matrix: [1, 0, 0, 1, 0, 0], drag: null, space: false };
  session.controls = { hasControls: img.hasControls, hasBorders: img.hasBorders, lockMovementX: img.lockMovementX, lockMovementY: img.lockMovementY };
  img.hasControls = false; img.hasBorders = false;
  box.addEventListener('pointerdown', onPointerDown);
  box.addEventListener('pointermove', onPointerMove);
  box.addEventListener('pointerup', onPointerUp);
  box.addEventListener('pointercancel', onPointerUp);
  box.addEventListener('wheel', onWheel, { passive: false });
  box.addEventListener('keydown', onKey);
  box.addEventListener('keyup', onKeyUp);
  for (const type of ['contextmenu', 'dblclick', 'mousedown']) box.addEventListener(type, e => { e.preventDefault(); e.stopPropagation(); });
  document.addEventListener('pointerdown', onOutside, true);
  followPanel();
  img.dirty = true;
  canvas.requestRenderAll(); // its badge goes away
  box.focus({ preventScroll: true });
  if (hooks.refresh) hooks.refresh();
  return true;
}

/**
 * Finishes exploring. With `keep` (the default) a changed position stays, as one History step (once its views are
 * cut). Without, the panel goes back to where it was.
 */
export function finishExploring({ keep = true } = {}) {
  const s = session;
  if (!s) return false;
  session = null;
  document.removeEventListener('pointerdown', onOutside, true);
  const box = s.box;
  for (const [type, fn] of [['pointerdown', onPointerDown], ['pointermove', onPointerMove], ['pointerup', onPointerUp], ['pointercancel', onPointerUp], ['wheel', onWheel], ['keydown', onKey], ['keyup', onKeyUp]]) box.removeEventListener(type, fn);
  Object.assign(s.img, s.controls);
  s.img.dirty = true;
  s.root.remove();
  const alive = canvas.contains(s.img, true) && rawOf(s.img) === s.raw;
  const changed = keep && s.changed && alive;
  if (!keep && s.changed && alive) { s.raw.ortho = s.startSettings; if (hooks.changed) hooks.changed(s.img); }
  if (canvas) canvas.requestRenderAll();
  if (hooks.finished) hooks.finished(s.img, changed);
  return changed;
}

/** For the tests: the window the views show now ({ x0, y0, d0, zoom }), or null when nothing is explored. */
export const exploringWindow = () => (session && session.raw.orthoInfo ? orthoWindow(session.raw.orthoInfo.layout, session.o) : null);
