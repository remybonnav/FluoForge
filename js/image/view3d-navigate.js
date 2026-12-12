/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Turning, zooming and panning a 3D view (PI-T15), like in a 3D program, without touching the rest of the figure.
   Every 3D view on the page has a cube badge in its top-left corner (a DOM button over the canvas, like the link
   badges: never part of the figure or of an export). Clicking it, or "Turn, zoom and pan" in the Channels panel's
   3D view section, starts navigation of that view: a live WebGL viewer (js/image/volume-gl.js) covers the panel,
   outlined, with a small toolbar (Reset, Front, Top, Side, Done). While it is on, the mouse, the wheel and the
   keys over it move the view, never the panel or the page:
     drag: turn freely (a trackball: the point under the pointer follows it); right-drag, middle-drag or
     Shift+drag: pan; wheel or pinch: zoom about the pointer; arrows: turn 5°; Shift+arrows: pan; + and −: zoom;
     Home: the starting view; Esc, Enter, Done or a click outside the panel: finish. The Channels panel stays
     usable (ranges, colours, channels shown and the 3D view section's fields): the viewer follows each change at
     once (P5-T1: js/image/channels.js calls refreshNavigationDisplay). The badge also selects its view, so the
     Channels panel edits the view being turned. Until the view moves, the viewer stays hidden and the panel's own
     exact render shows through it: entering never changes the picture (the viewer's copy of a large stack is
     reduced, js/image/volume-gl.js viewerSize, so its picture can differ a little while the view moves).
   Finishing keeps the new view as one History step. The panel shows the viewer's last picture at once, then the
   exact render (from the raw planes on the CPU, as every export) when it is ready. Without WebGL2 (no graphics
   card) the viewer is drawn by the processor instead (js/image/volume-cpu.js): from a smaller copy of the stack,
   coarse while the view moves (its size follows how long a picture takes), sharp when it stops.
   The view's spatial helpers (P6-T8: box, axes, floor grid) are drawn over the viewer as SVG lines from the live
   camera at every picture, as the panel draws them over its own render (hidden with the viewer while it is at rest,
   when the panel's own lines show). */

import { canvas, registry } from '../core/state.js';
import { pushHistory } from '../core/history.js';
import { channelLUT } from './luts.js';
import { VolumeViewer, webgl2Available } from './volume-gl.js';
import { CPU_VIEWER, CpuVolumeViewer } from './volume-cpu.js';
import { VIEW3D_PRESETS, ZOOM_MAX, ZOOM_MIN, eulerOf, fitZoom, normalizeView3D, quatAxisAngle, quatFromEuler, quatMultiply } from './volume-model.js';

const rawOf = img => (img && registry[img.mfcId] ? registry[img.mfcId].rawImage : null);
const isView = img => { const raw = rawOf(img); return !!(raw && raw.stack && raw.view3d); };
const CUBE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8 20 7.2v9.6L12 21.2 4 16.8V7.2z"/><path d="M4 7.2 12 11.6 20 7.2M12 11.6v9.6"/></svg>';
const listeners = new Set();
let session = null, layer = null, cached = null, releaseTimer = 0, toldCpu = false;
const CPU_FRAME_MS = 70; // the processor's picture while the view moves: about 14 a second
let hooks = { applied: null, showPicture: null, recomposite: null, refresh: null, helpers: null };

/** Connects what navigation calls back (js/image/view3d.js): a view got a new camera, show a picture on a panel, render it exactly, refresh the controls, its helpers for a camera. */
export function setNavigationHooks(h) { hooks = { ...hooks, ...h }; }
/** Whether `img` (or any view, without it) is being navigated. */
export const isNavigating = img => !!session && (!img || session.img === img);
/** The camera being navigated: { rotation, zoom, pan, frame }, or null. */
export const navigationCamera = () => (session ? { ...session.camera } : null);
/** The viewer's picture of the whole frame being navigated, `width` × `height` (RGBA rows from the top), or null. */
export const navigationPicture = (width, height) => (session ? session.viewer.pixels({ ...session.camera, mode: session.view.mode, opacity: session.view.opacity }, width, height) : Promise.resolve(null));
/** Called while the camera moves (the 3D view section shows its angles and zoom). */
export function onNavigationChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// ---- badges ----
function pageBox(o) {
  const m = o.calcTransformMatrix(), d = o._getNonTransformedDimensions(), w = d.x / 2, h = d.y / 2;
  return fabric.util.makeBoundingBoxFromPoints([[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => fabric.util.transformPoint(new fabric.Point(x, y), m)));
}
function badgeLayer() {
  if (layer && layer.isConnected) return layer;
  layer = document.createElement('div');
  layer.className = 'view3d-badges';
  canvas.wrapperEl.append(layer);
  return layer;
}
/** Places a cube badge on every 3D view on the page (canvas 'after:render'); also keeps the viewer on its panel. */
export function placeView3DBadges() {
  if (!canvas || !canvas.wrapperEl) return;
  if (session) followPanel();
  const host = badgeLayer();
  const k = canvas.upperCanvasEl.getBoundingClientRect().width / canvas.getWidth() || 1, vpt = canvas.viewportTransform;
  const views = canvas.getObjects().filter(o => o.mfcType === 'mfcImage' && o.visible !== false && isView(o) && !isNavigating(o));
  while (host.children.length > views.length) host.lastChild.remove();
  views.forEach((img, i) => {
    let badge = host.children[i];
    if (!badge) {
      badge = document.createElement('button');
      badge.type = 'button'; badge.className = 'view3d-badge'; badge.tabIndex = -1; badge.innerHTML = CUBE;
      badge.title = 'Turn, zoom and pan this 3D view: drag to turn, wheel to zoom, right-drag to pan; Esc or a click outside to finish';
      badge.setAttribute('aria-label', 'Turn, zoom and pan this 3D view');
      // The canvas must not start a drag or a selection under the badge.
      for (const type of ['pointerdown', 'mousedown', 'dblclick', 'contextmenu']) badge.addEventListener(type, e => { e.preventDefault(); e.stopPropagation(); });
      badge.addEventListener('click', e => {
        e.preventDefault(); e.stopPropagation();
        const target = canvas.getObjects().find(o => o.mfcId === badge.dataset.id);
        if (target) selectView(target);
        if (target) startNavigation(target).catch(error => MFC_ERRORS.report(error, { title: 'Could not turn the 3D view' }));
      });
      host.append(badge);
    }
    badge.dataset.id = img.mfcId;
    const b = pageBox(img);
    badge.style.left = Math.round((b.left * vpt[0] + vpt[4]) * k + 8) + 'px';
    badge.style.top = Math.round((b.top * vpt[3] + vpt[5]) * k + 8) + 'px';
  });
}
/** Selects the view whose badge was clicked (unless the selection already has it), so the Channels panel edits it. */
function selectView(img) {
  const active = canvas.getActiveObject();
  if (active === img || (active && active.type === 'activeSelection' && active.contains(img))) return;
  canvas.discardActiveObject();
  canvas.setActiveObject(img);
  canvas.requestRenderAll();
}
/** Removes the badges (a new or closed document). */
export function clearView3DBadges() { if (layer) layer.replaceChildren(); }

// ---- the viewer ----
/**
 * The viewer, kept for a minute after navigation so turning the same view again starts at once: WebGL2 when the
 * browser has it, else the processor's.
 */
function viewerFor() {
  clearTimeout(releaseTimer);
  const gpu = webgl2Available();
  if (cached && !cached.viewer.lost && !cached.viewer.cpu === gpu) return cached;
  if (cached) cached.viewer.dispose();
  const make = cpu => {
    const el = document.createElement('canvas');
    el.className = 'view3d-nav-canvas';
    return { el, viewer: cpu ? new CpuVolumeViewer(el) : new VolumeViewer(el) };
  };
  try { cached = make(!gpu); } catch (error) { if (!gpu) throw error; cached = make(true); } // WebGL2 was there, but not for this canvas
  return cached;
}
function releaseLater() {
  clearTimeout(releaseTimer);
  releaseTimer = setTimeout(() => { if (cached && !session) { cached.viewer.dispose(); cached = null; } }, 60000);
}
let stackIds = new WeakMap(), nextStackId = 1;
/** How the viewer's copy groups slices for a rendering mode: a maximum-intensity view keeps each pixel's brightest. */
const poolFor = mode => (mode === 'blend' ? 'mean' : 'max');
/** Gives the viewer the stack's frame info.tIndex (its planes decoded if they are not kept, P4-T5), reduced for `mode`. */
async function uploadVolume(viewer, raw, info, mode) {
  const stack = raw.stack;
  if (!stackIds.has(stack)) stackIds.set(stack, nextStackId++);
  const planes = await Promise.all(Array.from({ length: stack.sizeC }, (_, c) => stack.planesAt(c, info.tIndex)));
  const channels = planes.map(zs => ({ planes: zs, integer: !stack.float }));
  const pool = poolFor(mode);
  return viewer.setVolume({ key: `${stackIds.get(stack)}|${info.tIndex}|${info.spacing}|${pool}`, width: raw.stackSize.width, height: raw.stackSize.height, sizeZ: stack.sizeZ, spacing: info.spacing, channels, pool });
}
function displayOf(raw, mode) {
  const out = [];
  raw.channels.forEach((ch, c) => {
    if (c >= raw.stack.sizeC || ch.enabled === false) return;
    const float = mode === 'blend' || raw.stack.float;
    out.push({ index: c, min: ch.min, max: ch.max, gamma: ch.gamma ?? 1, invert: !!ch.invert, lut: channelLUT(ch.color, ch.lut),
      emptyLevel: float ? 0 : Math.min(1, Math.max(0, (0 - ch.min) / ((ch.max - ch.min) || 1))) });
  });
  return out;
}

// ---- the overlay over the panel ----
/** The panel's local box → CSS pixels of the canvas wrapper: [a, b, c, d, e, f] for (x, y) from its top-left, in its own pixels. */
function panelMatrix(img) {
  const k = canvas.upperCanvasEl.getBoundingClientRect().width / canvas.getWidth() || 1;
  const m = fabric.util.multiplyTransformMatrices(canvas.viewportTransform, img.calcTransformMatrix());
  const t = fabric.util.multiplyTransformMatrices(m, [1, 0, 0, 1, -img.width / 2, -img.height / 2]);
  return t.map(v => v * k);
}
/** The frame pixels the panel shows: [x, y, width, height] (its crop, in frame pixels). */
function regionOf(img, raw) {
  const entry = registry[img.mfcId], pw = Math.round(raw.width * entry.workingScale), ph = Math.round(raw.height * entry.workingScale);
  const rx = raw.width / pw, ry = raw.height / ph;
  return [(img.cropX || 0) * rx, (img.cropY || 0) * ry, img.width * rx, img.height * ry];
}
function followPanel() {
  const s = session, img = s.img;
  if (!canvas.contains(img, true) || !registry[img.mfcId] || rawOf(img) !== s.raw) { finishNavigation({ keep: false }); return; }
  const t = panelMatrix(img);
  Object.assign(s.box.style, { width: img.width + 'px', height: img.height + 'px', transform: `matrix(${t.join(',')})` });
  s.matrix = t;
  // The toolbar: above the panel's box on screen, inside the visible canvas area.
  const corners = [[0, 0], [img.width, 0], [img.width, img.height], [0, img.height]].map(([x, y]) => [t[0] * x + t[2] * y + t[4], t[1] * x + t[3] * y + t[5]]);
  const left = Math.min(...corners.map(c => c[0])), top = Math.min(...corners.map(c => c[1]));
  // The visible part of the canvas, in the wrapper's coordinates (it scrolls inside its parent).
  const wrap = canvas.wrapperEl.parentElement, barH = s.bar.offsetHeight || 30, own = canvas.wrapperEl.getBoundingClientRect(), seen = wrap ? wrap.getBoundingClientRect() : own;
  const minTop = Math.max(0, seen.top - own.top), minLeft = Math.max(0, seen.left - own.left);
  s.bar.style.left = Math.max(minLeft + 4, left) + 'px';
  s.bar.style.top = Math.max(minTop + 4, top - barH - 6) + 'px';
  s.scale = Math.hypot(t[0], t[1]) || 1; // CSS px per panel px
  s.box.style.outline = `${2 / s.scale}px solid var(--accent)`; // 2 px on screen, whatever the panel's scale
  schedule();
}
/** Pointer → the panel's own pixels (from its top-left), through the inverse of its matrix. */
function localPoint(e) {
  const s = session, r = canvas.wrapperEl.getBoundingClientRect(), [a, b, c, d, ex, fy] = s.matrix;
  const x = e.clientX - r.left - ex, y = e.clientY - r.top - fy, det = a * d - b * c;
  return [(d * x - c * y) / det, (-b * x + a * y) / det];
}
/** The panel's pixels → frame pixels (continuous). */
function toFrame([x, y]) { const s = session, [rx, ry, rw, rh] = s.region; return [rx + x * rw / s.img.width, ry + y * rh / s.img.height]; }

// ---- drawing ----
let frameRequest = 0;
function schedule() { if (session && !frameRequest) frameRequest = requestAnimationFrame(draw); }
function draw(time) {
  frameRequest = 0;
  const s = session;
  if (!s) return;
  if (s.viewer.lost) { // the graphics card took the viewer back (driver reset, too much memory)
    finishNavigation();
    MFC_UI.toast('The graphics card stopped the 3D viewer. The view is kept as it was last drawn; turn it again, or use the fields of the 3D view section.', { kind: 'warning' });
    return;
  }
  if (s.last && s.moving) { const dt = time - s.last; s.quality = dt > 45 ? Math.max(0.25, s.quality * 0.8) : dt < 22 ? Math.min(1, s.quality * 1.15) : s.quality; }
  s.last = time;
  showAtRest(s);
  drawHelpers(s);
  if (s.viewer.cpu) { drawOnCpu(s); return; }
  const q = s.moving ? s.quality : 1, dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.min(2048, Math.round(s.img.width * s.scale * dpr * q))), h = Math.max(1, Math.min(2048, Math.round(s.img.height * s.scale * dpr * q)));
  if (s.el.width !== w || s.el.height !== h) { s.el.width = w; s.el.height = h; }
  s.region = regionOf(s.img, s.raw);
  s.viewer.draw({ ...s.camera, mode: s.view.mode, opacity: s.view.opacity }, s.region, w, h);
  listeners.forEach(fn => fn(s.camera));
}
/** Whether the view is still as the panel shows it: the same camera, mode, opacity and time point as at the start. */
function atRest(s) {
  const c = s.camera, a = s.start, v = s.view, w = s.startView, same = (x, y) => x.length === y.length && x.every((n, i) => n === y[i]);
  return same(c.rotation, a.rotation) && c.zoom === a.zoom && same(c.pan, a.pan) && same(c.frame, a.frame) &&
    v.mode === w.mode && v.opacity === w.opacity && v.tIndex === w.tIndex;
}
/** At rest, the viewer is hidden and the panel's exact render (which follows every channel edit) shows through it. */
function showAtRest(s) {
  const rest = atRest(s);
  s.el.style.opacity = rest ? '0' : ''; // not hidden: it keeps the keyboard focus and the pointer
  s.overlay.style.visibility = rest ? 'hidden' : ''; // the panel draws its own helpers then
  s.box.classList.toggle('view3d-nav-rest', rest);
}

const SVG_NS = 'http://www.w3.org/2000/svg';
/** The view's helpers over the viewer (P6-T8), from the live camera, in the panel's own pixels (the box's). */
function drawHelpers(s) {
  const drawn = hooks.helpers ? hooks.helpers(s.img, s.camera) : null, w = s.img.width, h = s.img.height;
  s.overlay.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('transform', `translate(${w / 2} ${h / 2})`);
  for (const group of drawn ? drawn.groups : []) for (const seg of group.segments) {
    const line = document.createElementNS(SVG_NS, 'line');
    for (const [k, v] of [['x1', seg.x1], ['y1', seg.y1], ['x2', seg.x2], ['y2', seg.y2], ['stroke', group.color], ['stroke-width', group.width], ['stroke-linecap', 'round'], ['data-view3d-helper', group.kind]]) line.setAttribute(k, String(v));
    g.append(line);
  }
  s.overlay.replaceChildren(g);
}

/**
 * The processor's picture: one at a time (a move during one draws again after it). While the view moves (and for
 * the first picture) its size follows how long the last one took (CPU_FRAME_MS); once it stops, the panel's size
 * on screen (at most CPU_VIEWER.largest pixels across).
 */
function drawOnCpu(s) {
  // Still drawing the last picture: the next one follows it, but the 3D view section shows the turn now.
  if (s.busy) { s.again = true; listeners.forEach(fn => fn(s.camera)); return; }
  const coarse = s.moving || !s.viewer.drawn, q = coarse ? s.cpuQuality : 1, dpr = window.devicePixelRatio || 1;
  const fullW = s.img.width * s.scale * dpr, fullH = s.img.height * s.scale * dpr, k = Math.min(1, CPU_VIEWER.largest / Math.max(fullW, fullH)) * q;
  const w = Math.max(1, Math.round(fullW * k)), h = Math.max(1, Math.round(fullH * k)), started = performance.now();
  s.region = regionOf(s.img, s.raw);
  s.busy = true; s.again = false;
  s.viewer.draw({ ...s.camera, mode: s.view.mode, opacity: s.view.opacity }, s.region, w, h).then(drew => {
    if (session !== s) return;
    s.busy = false;
    if (drew && coarse) s.cpuQuality = Math.min(1, Math.max(0.08, q * Math.sqrt(CPU_FRAME_MS / Math.max(1, performance.now() - started))));
    if (s.again || (coarse && !s.moving)) schedule(); // stopped: the sharp picture
  }, error => {
    if (session !== s) return;
    finishNavigation();
    MFC_ERRORS.report(error, { title: 'Could not draw the 3D view' });
  });
  listeners.forEach(fn => fn(s.camera));
}
function moved() { const s = session; s.changed = true; s.moving = true; clearTimeout(s.idle); s.idle = setTimeout(() => { if (session === s) { s.moving = false; schedule(); } }, 180); schedule(); }

// ---- input ----
function sphere([x, y]) {
  const s = session, r = Math.min(s.img.width, s.img.height) / 2, px = (x - s.img.width / 2) / r, py = (y - s.img.height / 2) / r, d = px * px + py * py;
  return d <= 1 ? [px, py, -Math.sqrt(1 - d)] : [px / Math.sqrt(d), py / Math.sqrt(d), 0]; // toward the viewer is −t
}
/** Turns the view about a screen axis (view space): x, y or the axis between two trackball points. */
function turnView(axis, deg) { const s = session; s.camera.rotation = quatMultiply(quatAxisAngle(axis, deg), s.camera.rotation); moved(); }
function zoomAbout(factor, framePoint) {
  const s = session, c = s.camera, zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, c.zoom * factor));
  const [u, v] = framePoint || [c.frame[0] / 2, c.frame[1] / 2];
  // The point under the pointer stays: (u − W/2)/zoom − pan is unchanged.
  c.pan = [c.pan[0] + (u - c.frame[0] / 2) * (1 / zoom - 1 / c.zoom), c.pan[1] + (v - c.frame[1] / 2) * (1 / zoom - 1 / c.zoom)];
  c.zoom = zoom; moved();
}
function onPointerDown(e) {
  const s = session;
  e.preventDefault(); e.stopPropagation();
  s.el.focus({ preventScroll: true });
  try { s.el.setPointerCapture(e.pointerId); } catch { /* not a live pointer (a scripted event) */ }
  const point = localPoint(e);
  s.drag = { id: e.pointerId, pan: e.button === 1 || e.button === 2 || e.shiftKey, point, ball: sphere(point) };
}
function onPointerMove(e) {
  const s = session, d = s && s.drag;
  if (!d || d.id !== e.pointerId) return;
  e.preventDefault();
  const point = localPoint(e);
  if (d.pan) {
    const [u0, v0] = toFrame(d.point), [u1, v1] = toFrame(point), c = s.camera;
    c.pan = [c.pan[0] + (u1 - u0) / c.zoom, c.pan[1] + (v1 - v0) / c.zoom]; moved();
  } else {
    const a = d.ball, b = sphere(point), axis = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], n = Math.hypot(...axis);
    if (n > 1e-9) turnView(axis.map(v => v / n), Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180 / Math.PI);
    d.ball = b;
  }
  d.point = point;
}
function onPointerUp(e) { const s = session; if (s && s.drag && s.drag.id === e.pointerId) { s.drag = null; try { s.el.releasePointerCapture(e.pointerId); } catch { /* not captured */ } } }
function onWheel(e) {
  e.preventDefault(); e.stopPropagation();
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
  zoomAbout(Math.exp(-e.deltaY * unit * 0.002), toFrame(localPoint(e)));
}
function onKey(e) {
  const s = session;
  if (!s || e.key === 'Tab') return;
  e.stopPropagation(); // the figure's shortcuts (Delete, arrows, tools) do not act while navigating
  const c = s.camera, step = Math.min(c.frame[0], c.frame[1]) / 10 / c.zoom;
  const keys = {
    ArrowLeft: () => (e.shiftKey ? (c.pan = [c.pan[0] - step, c.pan[1]], moved()) : turnView([0, 1, 0], 5)),
    ArrowRight: () => (e.shiftKey ? (c.pan = [c.pan[0] + step, c.pan[1]], moved()) : turnView([0, 1, 0], -5)),
    ArrowUp: () => (e.shiftKey ? (c.pan = [c.pan[0], c.pan[1] - step], moved()) : turnView([1, 0, 0], -5)),
    ArrowDown: () => (e.shiftKey ? (c.pan = [c.pan[0], c.pan[1] + step], moved()) : turnView([1, 0, 0], 5)),
    '+': () => zoomAbout(1.25), '=': () => zoomAbout(1.25), '-': () => zoomAbout(0.8), _: () => zoomAbout(0.8),
    Home: () => { Object.assign(c, { ...s.start, pan: s.start.pan.slice() }); moved(); },
    Escape: () => finishNavigation(), Enter: () => finishNavigation()
  };
  const act = keys[e.key];
  if (act) { e.preventDefault(); act(); }
}
function onOutside(e) {
  const s = session;
  if (!s || s.root.contains(e.target)) return;
  const panel = document.getElementById('panel-channels');
  if (panel && panel.contains(e.target)) return; // its fields (the view, ranges, LUTs, channels shown) change the view being navigated
  if (e.target.closest && e.target.closest('.modal-backdrop, .color-palette, .lut-popover')) return; // the Channels panel's LUT list too (P5-T1)
  finishNavigation();
}

/** The zoom that fits the whole stack in the frame for this rotation. */
const fitted = (rotation, frame) => fitZoom({ width: session.raw.stackSize.width, height: session.raw.stackSize.height, sizeZ: session.raw.stack.sizeZ, spacing: session.info.spacing }, rotation, frame);

/** One of the toolbar's views: reset (turned 30°, tilted 20°), front, top or side, the whole volume fitted. */
export function presetView(name) {
  const s = session;
  if (!s || !VIEW3D_PRESETS[name]) return;
  const rotation = quatFromEuler(VIEW3D_PRESETS[name]);
  Object.assign(s.camera, { rotation, pan: [0, 0], zoom: fitted(rotation, s.camera.frame) });
  s.changed = true; schedule();
}

/** Sets the navigated camera and settings (a field of the 3D view section changed them; that change has its own History step). */
export function syncNavigation(camera, view) {
  const s = session;
  if (!s) return;
  s.view = view;
  Object.assign(s.camera, { rotation: camera.rotation, zoom: camera.zoom, pan: camera.pan.slice(), frame: camera.frame.slice() });
  const tIndex = Math.min(view.tIndex, s.raw.stack.sizeT - 1);
  if (tIndex !== s.info.tIndex || poolFor(view.mode) !== s.pool) {
    const info = s.info = { ...s.info, tIndex };
    s.pool = poolFor(view.mode);
    uploadVolume(s.viewer, s.raw, info, view.mode).then(() => { if (session === s && s.info === info) { s.viewer.setDisplay(displayOf(s.raw, s.view.mode)); schedule(); } })
      .catch(error => MFC_UI.toast(error.message));
    return;
  }
  s.viewer.setDisplay(displayOf(s.raw, view.mode));
  schedule();
}
/** The display (range, LUT, gamma, channels shown) changed: the viewer follows. */
export function refreshNavigationDisplay() { if (session) { session.viewer.setDisplay(displayOf(session.raw, session.view.mode)); schedule(); } }

/**
 * Starts navigating the 3D view `img`. Resolves once the viewer is over it (without WebGL2, drawn by the processor,
 * with a message the first time). Only one view at a time: another one being navigated finishes first.
 */
export async function startNavigation(img) {
  if (!isView(img)) return false;
  if (session) { if (session.img === img) return true; finishNavigation(); }
  const raw = rawOf(img), info = raw.view3dInfo || await MFC_TIFF.ensureView3D(raw);
  if (!canvas.contains(img, true) || rawOf(img) !== raw) return false;
  const { el, viewer } = viewerFor();
  if (viewer.cpu) viewer.clear();
  if (viewer.cpu && !toldCpu) {
    toldCpu = true;
    MFC_UI.toast('This browser has no WebGL2 (no graphics card, or WebGL turned off): the 3D view is drawn by the processor while you move it, coarser and slower. The panel and exports are not affected.', { kind: 'warning' });
  }
  const view = normalizeView3D(raw.view3d);
  await uploadVolume(viewer, raw, info, view.mode);
  if (!canvas.contains(img, true) || rawOf(img) !== raw) return false;
  if (session) { if (session.img === img) return true; finishNavigation(); } // started again while the planes were read
  viewer.setDisplay(displayOf(raw, view.mode));
  const root = document.createElement('div');
  root.className = 'view3d-nav-clip';
  const box = document.createElement('div');
  box.className = 'view3d-nav';
  el.tabIndex = 0;
  el.title = 'Drag to turn · right-drag or Shift+drag to pan · wheel to zoom · arrows turn, Shift+arrows pan, + and − zoom, Home goes back · Esc or Enter to finish' +
    (viewer.cpu ? ' (drawn by the processor: no WebGL2 in this browser)' : '');
  el.setAttribute('role', 'application');
  el.setAttribute('aria-label', '3D view being turned. ' + el.title);
  const overlay = document.createElementNS(SVG_NS, 'svg');
  overlay.setAttribute('class', 'view3d-nav-helpers'); overlay.setAttribute('aria-hidden', 'true');
  box.append(el, overlay);
  const bar = document.createElement('div');
  bar.className = 'view3d-nav-bar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', '3D view');
  const button = (label, title, act) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.title = title; b.addEventListener('click', act); bar.append(b); return b; };
  button('Reset', 'Back to the first view: turned 30°, tilted 20°, the whole stack in the frame', () => presetView('reset'));
  button('Front', 'Look along Z: the stack as a maximum projection (slice 1 in front)', () => presetView('front'));
  button('Top', 'Look down from the top edge: X across, the depth up the frame', () => presetView('top'));
  button('Side', 'Look from the right side: the depth across, Y down', () => presetView('side'));
  button('Done', 'Keep this view (Esc or Enter, or a click outside the panel)', () => finishNavigation()).classList.add('primary');
  root.append(box, bar);
  canvas.wrapperEl.append(root);
  session = { img, raw, info, view, startView: view, pool: poolFor(view.mode), el, viewer, root, box, bar, overlay, start: { rotation: info.rotation, zoom: info.zoom, pan: info.pan.slice(), frame: info.frame.slice() },
    camera: { rotation: info.rotation, zoom: info.zoom, pan: info.pan.slice(), frame: info.frame.slice() }, changed: false, quality: 1, cpuQuality: 0.4, busy: false, again: false,
    moving: false, matrix: [1, 0, 0, 1, 0, 0], scale: 1, region: regionOf(img, raw) };
  showAtRest(session); // hidden until the view moves: no black frame before its first picture
  // The panel's handles would sit over the viewer: hidden while navigating.
  session.controls = { hasControls: img.hasControls, hasBorders: img.hasBorders };
  img.hasControls = false; img.hasBorders = false;
  el.addEventListener('pointerdown', onPointerDown);
  el.addEventListener('pointermove', onPointerMove);
  el.addEventListener('pointerup', onPointerUp);
  el.addEventListener('pointercancel', onPointerUp);
  el.addEventListener('wheel', onWheel, { passive: false });
  el.addEventListener('keydown', onKey);
  for (const type of ['contextmenu', 'dblclick', 'mousedown']) box.addEventListener(type, e => { e.preventDefault(); e.stopPropagation(); });
  document.addEventListener('pointerdown', onOutside, true);
  followPanel();
  canvas.requestRenderAll(); // its badge goes away
  el.focus({ preventScroll: true });
  if (hooks.refresh) hooks.refresh();
  await new Promise(r => requestAnimationFrame(() => r()));
  return true;
}

/** The CPU viewer's canvas drawn where its region is in a `w` × `h` picture of the whole frame (the panel shows only that part). */
function cpuSnapshot(s, w, h) {
  const picture = document.createElement('canvas'), [rx, ry, rw, rh] = s.region, [W, H] = s.camera.frame;
  picture.width = w; picture.height = h;
  const g = picture.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  g.drawImage(s.el, rx * w / W, ry * h / H, rw * w / W, rh * h / H);
  return picture;
}

/**
 * Finishes navigating. With `keep` (the default) a changed view becomes the view's settings, in one History step:
 * the panel shows the viewer's last picture at once, then the exact render. Without, nothing changes.
 */
export function finishNavigation({ keep = true } = {}) {
  const s = session;
  if (!s) return false;
  session = null;
  cancelAnimationFrame(frameRequest); frameRequest = 0;
  clearTimeout(s.idle);
  document.removeEventListener('pointerdown', onOutside, true);
  const el = s.el;
  for (const [type, fn] of [['pointerdown', onPointerDown], ['pointermove', onPointerMove], ['pointerup', onPointerUp], ['pointercancel', onPointerUp], ['wheel', onWheel], ['keydown', onKey]]) el.removeEventListener(type, fn);
  Object.assign(s.img, s.controls);
  const changed = keep && s.changed && canvas.contains(s.img, true) && rawOf(s.img) === s.raw;
  if (changed) {
    const c = s.camera, fit = fitZoom({ width: s.raw.stackSize.width, height: s.raw.stackSize.height, sizeZ: s.raw.stack.sizeZ, spacing: s.info.spacing }, c.rotation, c.frame) === c.zoom;
    // Zoomed to fit (a toolbar view, not zoomed since) stays "fit": a new Z step then fits again.
    s.raw.view3d = { ...s.raw.view3d, rotation: c.rotation, zoom: fit ? null : c.zoom, pan: c.pan.slice() };
    // What the view is from now on (its exact render follows): its scale bars and the History step use it.
    s.raw.view3dInfo = { ...s.raw.view3dInfo, rotation: c.rotation, zoom: c.zoom, pan: c.pan.slice(), ...eulerOf(c.rotation), fitted: fit };
    if (hooks.applied) hooks.applied(s.img); // its scale bars, before the History step
    pushHistory();
    // The viewer's picture on the panel at once (its preview size), then the exact render, which replaces it.
    const entry = registry[s.img.mfcId], w = Math.max(1, Math.round(s.raw.width * entry.workingScale)), h = Math.max(1, Math.round(s.raw.height * entry.workingScale));
    const img = s.img, viewer = s.viewer;
    // The processor's viewer keeps its last picture (of the panel's part of the frame) on its canvas: that, at once.
    const snapshot = viewer.cpu && viewer.drawn && hooks.showPicture ? cpuSnapshot(s, w, h) : null;
    MFC_TIFF.track((async () => {
      try {
        if (snapshot) { if (canvas.contains(img, true) && rawOf(img) === s.raw) hooks.showPicture(img, snapshot); }
        else if (!viewer.cpu && w <= 4096 && h <= 4096 && hooks.showPicture) {
          const pixels = await viewer.pixels({ ...c, mode: s.view.mode, opacity: s.view.opacity }, w, h), picture = document.createElement('canvas');
          picture.width = w; picture.height = h; picture.getContext('2d').putImageData(new ImageData(pixels, w, h), 0, 0);
          if (canvas.contains(img, true) && rawOf(img) === s.raw) hooks.showPicture(img, picture);
        }
      } catch (error) { MFC_DEBUG.warn('[view3d] no picture from the viewer', error && error.message); }
      if (hooks.recomposite && canvas.contains(img, true)) hooks.recomposite(img);
    })());
  }
  s.root.remove();
  releaseLater();
  if (canvas) canvas.requestRenderAll();
  if (hooks.refresh) hooks.refresh();
  return changed;
}
