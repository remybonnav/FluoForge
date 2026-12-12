/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* 3D views of a Z stack (PI-T15). "Add 3D view" (Channels ▸ Z section) puts a new panel next to a Z stack panel: a
   view of the same file (stored once), the whole stack seen in 3D in a black frame, by maximum intensity or
   blending (alpha compositing), its depth to scale (Z step ÷ pixel size). It can be turned, zoomed and panned
   freely: its cube badge (or "Turn, zoom and pan") starts navigation (js/image/view3d-navigate.js), and the
   Channels panel's "3D view" section sets the same by numbers (turn, tilt, roll, zoom) and gives the frame's size.
   The panel's channels show planes rendered from the stack's raw planes at full resolution (MFC_TIFF.ensureView3D,
   js/image/volume-model.js); every preview and export composites those, so exports come from the source data.
   The panel joins a comparison group with its stack panel, so their range, LUT and gamma stay the same.
   Its settings are `rawImage.view3d` ({ mode, rotation, zoom, pan, frame, opacity, tIndex, helpers }), saved as
   `display.view3d` (schema 11; helpers schema 16); each change is one undo step.
   Spatial helpers (P6-T8): a wireframe box, an X/Y/Z axes symbol and a floor grid, each on or off in the section,
   drawn by the panel over its pixels (js/image/view3d-helpers-model.js) and, while it is turned, over the live
   viewer; the exports write them as vector lines. Changing them never renders the view again. */

import { pushHistory } from '../core/history.js';
import { canvas, getDocProps, registry, takeId } from '../core/state.js';
import { refreshLayersPanel } from '../ui/layers.js';
import { recomposite, showPicture } from './import.js';
import { groupOf, nextGroupId, refreshComparisonViews } from './comparison.js';
import { refreshChannelPanel, selectedImages } from './channels.js';
import { positive } from './calibration-model.js';
import { updateScaleBarsForImage } from '../tools/scalebar.js';
import { FRAME_MAX, FRAME_MIN, GRID_SPACING_MAX, HELPER_WIDTH_MAX, HELPER_WIDTH_MIN, VIEW3D_HELPERS_NEW, VIEW3D_MODES, VIEW3D_PRESETS, ZOOM_MAX, ZOOM_MIN, eulerOf, normalizeHelpers, normalizeView3D, quatFromEuler, resolveCamera } from './volume-model.js';
import { gridSpacing, helperDrawing } from './view3d-helpers-model.js';
import { finishNavigation, isNavigating, navigationCamera, onNavigationChange, refreshNavigationDisplay, setNavigationHooks, startNavigation, syncNavigation } from './view3d-navigate.js';
import { icon } from '../ui/icons.js';


const $ = id => document.getElementById(id);
const rawOf = img => (img && registry[img.mfcId] ? registry[img.mfcId].rawImage : null);
/** Whether `img` is a 3D view. */
export const isView3D = img => { const raw = rawOf(img); return !!(raw && raw.stack && raw.view3d); };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const fmt = n => String(Math.round(n * 1000) / 1000);
const deg = n => String(Math.round(n * 10) / 10);

/** Why no 3D view can be made of `img`, or null. */
export function view3dRefusal(img) {
  const raw = rawOf(img), name = (img && img.mfcFileName) || 'The image';
  if (!raw || img.mfcType !== 'mfcImage') return 'Select an image that is a Z stack.';
  if (raw.view3d) return `${name} is already a 3D view: turn it with its cube badge or the 3D view section.`;
  if (!raw.stack || raw.stack.sizeZ < 2) return `${name} is not a Z stack.`;
  if (img.group && img.group.type !== 'activeSelection') return `${name} is inside a group: ungroup it first.`;
  return null;
}

/** The words for a view (its view3dInfo): "maximum intensity, turned 30°, tilted 20°, zoom 86 %". */
export function describeView3D(info) {
  const parts = [`${VIEW3D_MODES[info.mode].toLowerCase()}${info.mode === 'blend' ? ` (opacity ${Math.round(info.opacity * 100)} %)` : ''}`, `turned ${deg(info.turn)}°`, `tilted ${deg(info.tilt)}°`];
  if (Math.abs(info.roll) >= 0.05) parts.push(`rolled ${deg(info.roll)}°`);
  parts.push(`zoom ${Math.round(info.zoom * 1000) / 10} %`);
  return parts.join(', ');
}

/** Waits until the views have their new planes on the page, then their scale bars follow and (with `record`) one step is recorded. */
async function settle(images, record) {
  images.forEach(img => recomposite(img));
  // A committed change (not a slider being dragged) shows "please wait" if its exact render takes a while (P6-T2).
  if (record) await MFC_UI.whileWaiting('Drawing the 3D view…', MFC_TIFF.whenIdle());
  else await MFC_TIFF.whenIdle();
  images.forEach(img => updateScaleBarsForImage(img)); // a new zoom changes what a micrometre is in the view
  canvas.requestRenderAll();
  if (record) pushHistory();
  refreshChannelPanel();
}

/**
 * Adds a 3D view of the Z stack `img` next to it (to its right), linked to it in a comparison group. One History
 * step. Returns the new panel, or null (with a message) when it cannot be made.
 */
export async function addView3D(img = selectedImages()[0], settings = {}) {
  const refusal = view3dRefusal(img);
  if (refusal) { MFC_UI.toast(refusal); return null; }
  const entry = registry[img.mfcId], raw = entry.rawImage;
  const view = { ...raw, channels: raw.channels.map(c => ({ ...c })), stackSize: { width: raw.width, height: raw.height },
    view3d: { ...normalizeView3D({ tIndex: raw.tIndex || 0, helpers: VIEW3D_HELPERS_NEW, ...settings }), zStepUm: positive(img.mfcZStepUm) } }; // a new view shows the box and the axes (P6-T8)
  delete view.view3dInfo;
  const workingScale = MFC_TIFF.workingScale(raw.width, raw.height); // the stack's: a view's preview stays about the stack's size
  // A large stack takes a while to render: after half a second, a "please wait" message until it is done (P6-T2).
  const element = await MFC_UI.whileWaiting(`Making the 3D view of ${img.mfcFileName || 'the stack'}…`, async () => {
    await MFC_TIFF.selectPlane(view); // renders the planes from the raw ones
    return MFC_TIFF.composite(view, workingScale, null, null, null, { cache: true });
  });
  const id = 'img' + takeId();
  registry[id] = { rawImage: view, sourceId: entry.sourceId, sourceBlob: entry.sourceBlob, workingScale };
  // The same print scale as the stack panel (document px per source px), placed to its right.
  img.setCoords();
  const box = img.getBoundingRect(true, true), perSource = img.scaleX * entry.workingScale, gap = Math.max(8, box.width * 0.04);
  const panel = new fabric.Image(element, { originX: 'left', originY: 'top', left: box.left + box.width + gap, top: box.top,
    scaleX: perSource / workingScale, scaleY: perSource / workingScale,
    cornerStyle: img.cornerStyle || 'circle', transparentCorners: false, cornerColor: img.cornerColor || '#5b8cff', borderColor: img.borderColor || '#5b8cff' });
  Object.assign(panel, { mfcId: id, mfcType: 'mfcImage', mfcFileName: img.mfcFileName, mfcRawWidth: view.width, mfcRawHeight: view.height });
  if (positive(img.mfcZStepUm)) panel.mfcZStepUm = img.mfcZStepUm;
  panel.__view3dGeometry = `${view.width}x${view.height}`;
  // Linked to its stack panel: the same range, LUT and gamma (its channels are copies of the panel's).
  const group = groupOf(img) ?? nextGroupId();
  img.mfcCompareGroup = group; panel.mfcCompareGroup = group;
  canvas.add(panel);
  canvas.discardActiveObject();
  canvas.setActiveObject(panel);
  canvas.requestRenderAll();
  pushHistory();
  refreshLayersPanel();
  refreshComparisonViews();
  refreshChannelPanel();
  const info = view.view3dInfo;
  MFC_UI.toast(`Added a 3D view of ${img.mfcFileName || 'the stack'}: ${describeView3D(info)}` +
    (info.toScale ? `, depth to scale (${fmt(info.spacing)} px per slice).` : '. Its depth is not to scale: set the Z step and pixel size in the Channels panel.') +
    ' Click its cube badge to turn, zoom and pan it.' +
    (img.cropX || img.cropY || img.width < (img.getElement()?.width || img.width) ? ' It shows the whole stack, not the panel\'s crop.' : ''),
    { kind: info.toScale ? 'info' : 'warning' }); // a depth not to scale is a warning (P6-T1)
  return panel;
}

/**
 * Changes the settings of the selected 3D views. `change`: any of mode, opacity, tIndex, rotation, zoom, pan,
 * frame, and `angles` ({ turn, tilt, roll }, any of them: the others stay), `preset` (a toolbar view, the whole
 * stack fitted), `fit` (zoom to fit, no pan). With `record`, one History step once their new planes are on the
 * page; without (a slider being dragged), only the view updates. A view being navigated takes it at once.
 */
export async function setView3D(change, record = true, images = selectedImages().filter(isView3D)) {
  if (!images.length) return;
  const { angles, preset, fit, ...rest } = change;
  for (const img of images) {
    const raw = rawOf(img), live = isNavigating(img) ? navigationCamera() : null;
    const v = normalizeView3D(live ? { ...raw.view3d, rotation: live.rotation, zoom: live.zoom, pan: live.pan } : raw.view3d);
    if (angles) v.rotation = quatFromEuler({ ...(raw.view3dInfo && !live ? raw.view3dInfo : eulerOf(v.rotation)), ...angles });
    if (preset && VIEW3D_PRESETS[preset]) Object.assign(v, { rotation: quatFromEuler(VIEW3D_PRESETS[preset]), zoom: null, pan: [0, 0] });
    if (fit) Object.assign(v, { zoom: null, pan: [0, 0] });
    raw.view3d = { ...normalizeView3D({ ...v, ...rest }), zStepUm: raw.view3d.zStepUm ?? null };
    if (live) {
      const info = raw.view3dInfo, size = raw.stackSize;
      syncNavigation(resolveCamera(raw.view3d, { width: size.width, height: size.height, sizeZ: raw.stack.sizeZ, spacing: info.spacing }), normalizeView3D(raw.view3d));
    }
  }
  await settle(images, record);
}

/**
 * The Z step or pixel size of these images changed (P3-T9a): their 3D views take the new depth. Returns a promise
 * that resolves once the views show it (so a History step recorded after it has their new state), or null when
 * none of them is a 3D view (the caller goes on at once, as before).
 */
export function calibrationChanged(images) {
  const views = images.filter(isView3D);
  if (!views.length) return null;
  views.forEach(img => { if (isNavigating(img)) finishNavigation(); });
  for (const img of views) { const raw = rawOf(img); raw.view3d = { ...raw.view3d, zStepUm: positive(img.mfcZStepUm) }; }
  views.forEach(img => recomposite(img));
  return MFC_TIFF.whenIdle().then(() => { views.forEach(img => updateScaleBarsForImage(img)); canvas.requestRenderAll(); });
}

// ---- spatial helpers (P6-T8) ----
/** What helperDrawing needs for a view: its camera (`camera` while it is turned, else the one its pixels show), its volume, its helpers; or null. */
export function helperViewOf(img, camera = null) {
  const raw = rawOf(img), info = raw && raw.stack && raw.view3d ? raw.view3dInfo : null;
  if (!info || !raw.stackSize) return null;
  const c = camera || info;
  return { camera: { rotation: c.rotation, zoom: c.zoom, pan: c.pan, frame: c.frame },
    volume: { width: raw.stackSize.width, height: raw.stackSize.height, sizeZ: raw.stack.sizeZ, spacing: info.spacing },
    pixelSizeUm: info.toScale ? info.pixelSizeUm : null, helpers: normalizeHelpers(raw.view3d.helpers) };
}
/** The panel's helpers in its own coordinates (from its centre), or null: what it draws and what the exports write. */
export function helpersOf(img, entry = registry[img.mfcId], dpi = getDocProps().dpi, camera = null) {
  const view = helperViewOf(img, camera);
  if (!view || !entry) return null;
  const raw = entry.rawImage, m = img.calcTransformMatrix();
  // Preview px per frame px, as js/export.js measures them.
  const sx = Math.round(raw.width * entry.workingScale) / raw.width, sy = Math.round(raw.height * entry.workingScale) / raw.height;
  return helperDrawing(view, [sx, sy], [img.cropX || 0, img.cropY || 0, img.width, img.height], [Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3])], dpi);
}
/** Strokes helperDrawing's lines on a 2D context whose origin is the panel's centre. */
export function strokeHelpers(ctx, drawn) {
  if (!drawn) return;
  ctx.save();
  ctx.lineCap = 'round';
  for (const g of drawn.groups) {
    ctx.strokeStyle = g.color; ctx.lineWidth = g.width;
    ctx.beginPath();
    for (const s of g.segments) { ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); }
    ctx.stroke();
  }
  ctx.restore();
}
let patched = false;
/** Every image draws its helpers after its pixels when it is a 3D view (once). */
function patchImageRender() {
  if (patched) return;
  patched = true;
  const base = fabric.Image.prototype._render;
  fabric.Image.prototype._render = function (ctx) { base.call(this, ctx); if (this.mfcType === 'mfcImage' && this.mfcId && isView3D(this)) strokeHelpers(ctx, helpersOf(this)); };
}

/**
 * Changes the helpers of the selected 3D views: `change` { box, axes, grid }, each any of its settings (the others
 * stay). One History step; the view is not rendered again (the helpers are drawn over it).
 */
export function setView3DHelpers(change, images = selectedImages().filter(isView3D)) {
  if (!images.length) return;
  for (const img of images) {
    const raw = rawOf(img), now = normalizeHelpers(raw.view3d.helpers);
    const next = Object.fromEntries(Object.keys(now).map(key => [key, { ...now[key], ...(change[key] || {}) }]));
    raw.view3d = { ...raw.view3d, helpers: normalizeHelpers(next) };
  }
  canvas.requestRenderAll();
  pushHistory();
  refreshNavigationDisplay(); // the helpers over the viewer being turned
  refreshChannelPanel();
}

/** The helpers' controls of the section, from the first view. */
function showHelpers(img) {
  const raw = rawOf(img), h = normalizeHelpers(raw.view3d.helpers), view = helperViewOf(img);
  const set = (id, value) => { if (document.activeElement !== $(id)) $(id).value = value; };
  for (const key of ['box', 'axes', 'grid']) $('ch-view3d-' + key).checked = h[key].show;
  set('ch-view3d-box-color', h.box.color); set('ch-view3d-box-width', String(h.box.width));
  set('ch-view3d-axes-width', String(h.axes.width));
  set('ch-view3d-grid-color', h.grid.color); set('ch-view3d-grid-width', String(h.grid.width));
  set('ch-view3d-grid-spacing', h.grid.spacing === null ? '' : String(h.grid.spacing));
  // A helper turned off greys out its own fields; the grid's spacing is in µm only when the depth is to scale.
  const inMicrons = !!(view && view.pixelSizeUm);
  for (const id of ['ch-view3d-box-color', 'ch-view3d-box-width']) $(id).disabled = !h.box.show;
  $('ch-view3d-axes-width').disabled = !h.axes.show;
  for (const id of ['ch-view3d-grid-color', 'ch-view3d-grid-width']) $(id).disabled = !h.grid.show;
  $('ch-view3d-grid-spacing').disabled = !h.grid.show || !inMicrons;
  const info = $('ch-view3d-grid-info');
  info.classList.toggle('hidden', !h.grid.show || !view);
  if (!h.grid.show || !view) { info.textContent = ''; return; }
  const g = gridSpacing(view.volume, view.pixelSizeUm, h.grid.spacing);
  info.textContent = g.um === null ? `Floor grid every ${fmt(g.px)} px (automatic: set the pixel size and Z step for a grid in µm).`
    : g.limited ? `${fmt(h.grid.spacing)} µm would draw more than 200 squares: the floor grid is every ${fmt(g.um)} µm (automatic).`
    : `Floor grid every ${fmt(g.um)} µm${g.auto ? ' (automatic)' : ''}.`;
}

/** Turn, tilt, roll and zoom in the section (not the field being typed in). */
function showCamera(camera) {
  const angles = eulerOf(camera.rotation);
  for (const key of ['turn', 'tilt', 'roll']) { const el = $('ch-view3d-' + key); if (document.activeElement !== el) el.value = deg(angles[key]); }
  const zoom = $('ch-view3d-zoom');
  if (document.activeElement !== zoom) zoom.value = String(Math.round(camera.zoom * 1000) / 10);
}

/** The "3D view" section of the Channels panel, and the "Add 3D view" button of its Z section. */
export function refreshView3DControls(images) {
  const section = $('channel-view3d'), add = $('ch-add-view3d');
  if (!section) return;
  const stacks = images.filter(img => !isView3D(img) && rawOf(img).stack && rawOf(img).stack.sizeZ > 1);
  add.classList.toggle('hidden', stacks.length !== 1 || images.length !== 1);
  const views = images.filter(isView3D);
  section.classList.toggle('hidden', !views.length);
  if (!views.length) return;
  const raw = rawOf(views[0]), v = normalizeView3D(raw.view3d), info = raw.view3dInfo || null;
  $('ch-view3d-mode').value = v.mode;
  $('ch-view3d-mode').classList.toggle('mixed', !views.every(img => normalizeView3D(rawOf(img).view3d).mode === v.mode));
  const navigating = isNavigating(views[0]), nav = $('ch-view3d-navigate');
  nav.textContent = navigating ? 'Done turning' : 'Turn, zoom and pan';
  nav.setAttribute('aria-pressed', String(navigating));
  if (info) showCamera(navigating ? navigationCamera() : info);
  const size = info ? info.frame : [raw.width, raw.height];
  for (const [id, value] of [['ch-view3d-width', size[0]], ['ch-view3d-height', size[1]]]) if (document.activeElement !== $(id)) $(id).value = String(value);
  $('ch-view3d-opacity').value = Math.round(v.opacity * 100);
  if (document.activeElement !== $('ch-view3d-opacity-val')) $('ch-view3d-opacity-val').value = Math.round(v.opacity * 100);
  $('ch-view3d-opacity-row').classList.toggle('hidden', v.mode !== 'blend');
  const frames = raw.stack.sizeT;
  $('ch-view3d-time-row').classList.toggle('hidden', frames < 2);
  for (const el of [$('ch-view3d-time'), $('ch-view3d-time-val')]) { el.max = frames; el.value = Math.min(v.tIndex, frames - 1) + 1; }
  const depth = !info ? '' : info.toScale
    ? `Depth to scale: ${fmt(info.spacing)} px per slice (Z step ${fmt(info.zStepUm)} µm ÷ pixel size ${fmt(info.pixelSizeUm)} µm).`
    : `Depth not to scale: ${info.zStepUm ? 'the pixel size' : 'the Z step'} is not set, so the slices are drawn 1 px apart. Set it below (Pixel size, Z step).`;
  $('ch-view3d-info').textContent = (views.length > 1 ? `${views.length} 3D views selected; changes apply to all. ` : '') +
    `${plural(raw.stack.sizeZ, 'Z slice')}${frames > 1 ? `, time frame ${Math.min(v.tIndex, frames - 1) + 1} of ${frames}` : ''}${info && info.fitted ? ', zoomed to fit' : ''}. ${depth}`;
  $('ch-view3d-info').classList.toggle('calib-warning', !!info && !info.toScale);
  if (info && !info.toScale) $('ch-view3d-info').prepend(icon('i-warning', 'icon icon-small')); // the sprite's warning sign (P4-T1)
  showHelpers(views[0]);
  refreshNavigationDisplay();
}

/** Connects the button, the section's controls and navigation (once). */
export function installView3D() {
  const add = $('ch-add-view3d');
  if (!add || add.__ff) return;
  add.__ff = true;
  patchImageRender();
  setNavigationHooks({
    // The helpers over the viewer while it is turned, in the panel's coordinates, from the live camera.
    helpers: (img, camera) => helpersOf(img, undefined, undefined, camera),
    showPicture,
    // A view navigated to a new camera: its scale bars follow now (the History step is recorded next); then its exact render.
    applied: img => updateScaleBarsForImage(img),
    // After turning: the exact render, with "please wait" when it takes more than half a second (P6-T2).
    recomposite: img => { recomposite(img); MFC_UI.whileWaiting('Drawing the 3D view…', MFC_TIFF.whenIdle()).then(() => { canvas.requestRenderAll(); refreshChannelPanel(); }); },
    refresh: () => refreshChannelPanel()
  });
  onNavigationChange(camera => { if (!$('channel-view3d').classList.contains('hidden')) showCamera(camera); });
  add.addEventListener('click', () => { addView3D().catch(error => MFC_ERRORS.report(error, { title: 'Could not add the 3D view' })); });
  const run = (change, record) => setView3D(change, record).catch(error => MFC_ERRORS.report(error, { title: 'Could not update the 3D view' }));
  $('ch-view3d-navigate').addEventListener('click', () => {
    const view = selectedImages().find(isView3D);
    if (!view) return;
    if (isNavigating(view)) finishNavigation();
    else startNavigation(view).catch(error => MFC_ERRORS.report(error, { title: 'Could not turn the 3D view' }));
  });
  $('ch-view3d-mode').addEventListener('change', e => run({ mode: e.target.value }, true));
  const number = (id, toChange) => {
    $(id).addEventListener('change', e => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) run(toChange(v), true); else refreshChannelPanel(); });
    $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  };
  for (const key of ['turn', 'tilt', 'roll']) number('ch-view3d-' + key, v => ({ angles: { [key]: Math.max(-180, Math.min(180, v)) } }));
  number('ch-view3d-zoom', v => ({ zoom: Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, v / 100)) }));
  const size = () => [Math.round(Number($('ch-view3d-width').value)), Math.round(Number($('ch-view3d-height').value))].map(n => Math.max(FRAME_MIN, Math.min(FRAME_MAX, n || FRAME_MIN)));
  number('ch-view3d-width', () => ({ frame: size() }));
  number('ch-view3d-height', () => ({ frame: size() }));
  $('ch-view3d-fit').addEventListener('click', () => run({ fit: true }, true));
  for (const name of ['reset', 'front', 'top', 'side']) $('ch-view3d-' + name).addEventListener('click', () => run({ preset: name }, true));
  const pair = (slider, field, key, toValue) => {
    $(slider).addEventListener('input', e => { $(field).value = e.target.value; run({ [key]: toValue(e.target.value) }, false); });
    $(slider).addEventListener('change', e => run({ [key]: toValue(e.target.value) }, true));
    $(field).addEventListener('change', e => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) run({ [key]: toValue(v) }, true); else refreshChannelPanel(); });
    $(field).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  };
  pair('ch-view3d-opacity', 'ch-view3d-opacity-val', 'opacity', v => Number(v) / 100);
  pair('ch-view3d-time', 'ch-view3d-time-val', 'tIndex', v => Math.max(0, Math.round(Number(v)) - 1));
  // The helpers (P6-T8): each one on or off on its own, its colour and width; the grid's spacing (empty: automatic).
  const helper = change => { try { setView3DHelpers(change); } catch (error) { MFC_ERRORS.report(error, { title: 'Could not change the 3D view\'s helpers' }); } };
  for (const key of ['box', 'axes', 'grid']) $('ch-view3d-' + key).addEventListener('change', e => helper({ [key]: { show: e.target.checked } }));
  for (const key of ['box', 'grid']) $(`ch-view3d-${key}-color`).addEventListener('change', e => helper({ [key]: { color: e.target.value } }));
  for (const key of ['box', 'axes', 'grid']) {
    $(`ch-view3d-${key}-width`).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
    $(`ch-view3d-${key}-width`).addEventListener('change', e => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) helper({ [key]: { width: Math.max(HELPER_WIDTH_MIN, Math.min(HELPER_WIDTH_MAX, v)) } }); else refreshChannelPanel(); });
  }
  const spacing = $('ch-view3d-grid-spacing');
  spacing.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  spacing.addEventListener('change', e => {
    const text = e.target.value.trim(), v = parseFloat(text);
    if (text === '') helper({ grid: { spacing: null } }); // automatic
    else if (v > 0 && Number.isFinite(v)) helper({ grid: { spacing: Math.min(GRID_SPACING_MAX, v) } });
    else refreshChannelPanel();
  });
}
