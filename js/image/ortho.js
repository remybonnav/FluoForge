/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Orthogonal views of a Z stack (P5-T11). "Add orthogonal views" (Channels ▸ Z section, next to "Add 3D view")
   puts a new panel next to a Z stack panel, as a 3D view does (PI-T15): a view of the same file (stored once),
   linked to the stack panel in a comparison group so their range, LUT and gamma stay the same. It shows, as in
   Fiji, XY at slice Z, XZ at row Y below it and YZ at column X on its right, the depth to scale (Z step ÷ pixel
   size), with a crosshair at X and Y and Z marked on the side views (js/image/ortho-model.js).
   The panel's channels hold planes cut from the stack's raw planes at full resolution (MFC_TIFF.ensureOrtho), so
   every preview and export composites the raw data. The crosshair is never in the pixels: the panel draws it on
   the page, and the exports write it as vector lines (js/export.js), its width in points whatever the panel's size.
   Its crosshair badge (or "Explore" in the Channels panel's "Orthogonal views" section) enters the panel
   (js/image/ortho-explore.js); the section sets X, Y, Z, the side views' thickness, the crosshair, the gap, the zoom
   and the time point by numbers. Its settings are `rawImage.ortho`, saved as `display.ortho` (schema 12); each
   change is one undo step.
   P6-T7: the gap and the empty corner show one colour (Gap and corner colour, black by default), drawn over the
   panel under the crosshair and written as vector rectangles by the exports; the pixels there stay 0. */

import { pushHistory } from '../core/history.js';
import { canvas, getDocProps, registry, takeId } from '../core/state.js';
import { refreshLayersPanel } from '../ui/layers.js';
import { recomposite } from './import.js';
import { groupOf, nextGroupId, refreshComparisonViews } from './comparison.js';
import { refreshChannelPanel, selectedImages } from './channels.js';
import { calibrationChanged } from './view3d.js';
import { positive } from './calibration-model.js';
import { updateScaleBarsForImage } from '../tools/scalebar.js';
import { ORTHO_ZOOM_MAX, ORTHO_ZOOM_MIN, GAP_MAX, THICKNESS_MAX, WIDTH_PT_MAX, normalizeOrtho, panelCrosshair, panelGapFill } from './ortho-model.js';
import { exploringSettings, finishExploring, isExploring, setExploreHooks, startExploring, syncExploring } from './ortho-explore.js';
import { icon } from '../ui/icons.js';

const $ = id => document.getElementById(id);
const rawOf = img => (img && registry[img.mfcId] ? registry[img.mfcId].rawImage : null);
/** Whether `img` is an orthogonal views panel. */
export const isOrtho = img => { const raw = rawOf(img); return !!(raw && raw.stack && raw.ortho); };
const fmt = n => String(Math.round(n * 1000) / 1000);
const dimsOf = raw => ({ width: raw.stackSize.width, height: raw.stackSize.height, sizeZ: raw.stack.sizeZ, sizeT: raw.stack.sizeT });

/** Why no orthogonal views can be made of `img`, or null. */
export function orthoRefusal(img) {
  const raw = rawOf(img), name = (img && img.mfcFileName) || 'The image';
  if (!raw || img.mfcType !== 'mfcImage') return 'Select an image that is a Z stack.';
  if (raw.ortho) return `${name} is already orthogonal views: move its crosshair with its badge or the Orthogonal views section.`;
  if (raw.view3d) return `${name} is a 3D view: add orthogonal views from its Z stack panel.`;
  if (!raw.stack || raw.stack.sizeZ < 2) return `${name} is not a Z stack.`;
  if (img.group && img.group.type !== 'activeSelection') return `${name} is inside a group: ungroup it first.`;
  return null;
}

/** The words for a panel (its orthoInfo): "X 450 px, Y 450 px, slice 159 of 316, one plane". */
export function describeOrtho(info) {
  const o = info.settings;
  return `X ${o.x} px, Y ${o.y} px, slice ${o.z + 1} of ${info.sizeZ}, ` +
    (o.thickness > 1 ? `side views the maximum over ${o.thickness} planes` : 'side views one plane thick') + (o.zoom > 1 ? `, zoom ${Math.round(o.zoom * 1000) / 10} %` : '');
}

/** Waits until the panels have their new planes on the page, then their scale bars follow and (with `record`) one step is recorded. */
async function settle(images, record) {
  images.forEach(img => { img.dirty = true; recomposite(img); });
  await MFC_TIFF.whenIdle();
  images.forEach(img => updateScaleBarsForImage(img)); // a new zoom changes what a micrometre is in the views
  canvas.requestRenderAll();
  if (record) pushHistory();
  refreshChannelPanel();
}

/**
 * Adds orthogonal views of the Z stack `img` next to it (to its right), linked to it in a comparison group, at the
 * stack panel's slice (its single slice, else the middle) and time point. One History step. Returns the new panel,
 * or null (with a message) when it cannot be made.
 */
export async function addOrtho(img = selectedImages()[0], settings = {}) {
  const refusal = orthoRefusal(img);
  if (refusal) { MFC_UI.toast(refusal); return null; }
  const entry = registry[img.mfcId], raw = entry.rawImage;
  const dims = { width: raw.width, height: raw.height, sizeZ: raw.stack.sizeZ, sizeT: raw.stack.sizeT };
  const view = { ...raw, channels: raw.channels.map(c => ({ ...c })), stackSize: { width: raw.width, height: raw.height },
    ortho: { ...normalizeOrtho({ tIndex: raw.tIndex || 0, ...(raw.zMode === 'slice' ? { z: raw.zIndex } : {}), ...settings }, dims), zStepUm: positive(img.mfcZStepUm) } };
  delete view.orthoInfo; delete view.view3dInfo;
  await MFC_TIFF.selectPlane(view); // cuts the three views from the raw planes
  const workingScale = MFC_TIFF.workingScale(raw.width, raw.height); // the stack's: the panel's XY is as sharp as the stack panel
  const element = await MFC_TIFF.composite(view, workingScale, null, null, null, { cache: true });
  const id = 'img' + takeId();
  registry[id] = { rawImage: view, sourceId: entry.sourceId, sourceBlob: entry.sourceBlob, workingScale };
  // The same print scale as the stack panel (document px per source px), placed to its right, tops aligned.
  img.setCoords();
  const box = img.getBoundingRect(true, true), perSource = img.scaleX * entry.workingScale, gap = Math.max(8, box.width * 0.04);
  const panel = new fabric.Image(element, { originX: 'left', originY: 'top', left: box.left + box.width + gap, top: box.top,
    scaleX: perSource / workingScale, scaleY: perSource / workingScale,
    cornerStyle: img.cornerStyle || 'circle', transparentCorners: false, cornerColor: img.cornerColor || '#5b8cff', borderColor: img.borderColor || '#5b8cff' });
  Object.assign(panel, { mfcId: id, mfcType: 'mfcImage', mfcFileName: img.mfcFileName, mfcRawWidth: view.width, mfcRawHeight: view.height });
  if (positive(img.mfcZStepUm)) panel.mfcZStepUm = img.mfcZStepUm;
  panel.__view3dGeometry = `${view.width}x${view.height}`;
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
  const info = view.orthoInfo;
  MFC_UI.toast(`Added orthogonal views of ${img.mfcFileName || 'the stack'}: ${describeOrtho(info)}` +
    (info.toScale ? `, depth to scale (${fmt(info.spacing)} px per slice).` : `. Their depth is not to scale: ${info.capped ? 'it is limited to 8192 px' : 'set the Z step and pixel size in the Channels panel'}.`) +
    ' Click its crosshair badge to move the crosshair.' +
    (img.cropX || img.cropY || img.width < (img.getElement()?.width || img.width) ? ' It shows the whole stack, not the panel\'s crop.' : ''),
    { kind: info.toScale ? 'info' : 'warning' }); // a depth not to scale is a warning (P6-T1)
  return panel;
}

/**
 * Changes the settings of the selected ortho panels: any of x, y, z, tIndex, thickness, gap, gapColor, gapTransparent, zoom, center,
 * crosshair (any of show, color, width: the others stay), `fit` (zoom 1). With `record`, one History step once
 * their new planes are on the page; without (a slider being dragged), only the panel updates.
 */
export async function setOrtho(change, record = true, images = selectedImages().filter(isOrtho)) {
  if (!images.length) return;
  const { fit, crosshair, ...rest } = change;
  for (const img of images) {
    const raw = rawOf(img), live = isExploring(img) ? exploringSettings() : null, now = live || normalizeOrtho(raw.ortho, dimsOf(raw));
    const next = normalizeOrtho({ ...now, ...rest, ...(crosshair ? { crosshair: { ...now.crosshair, ...crosshair } } : {}), ...(fit ? { zoom: 1 } : {}) }, dimsOf(raw));
    raw.ortho = { ...next, zStepUm: raw.ortho.zStepUm ?? null };
    if (live) syncExploring(next);
  }
  await settle(images, record);
}

/**
 * The Z step or pixel size of these images changed: their ortho panels take the new depth. Returns a promise that
 * resolves once they show it, or null when none of them is an ortho panel.
 */
export function orthoCalibrationChanged(images) {
  const panels = images.filter(isOrtho);
  if (!panels.length) return null;
  panels.forEach(img => { if (isExploring(img)) finishExploring(); });
  for (const img of panels) { const raw = rawOf(img); raw.ortho = { ...raw.ortho, zStepUm: positive(img.mfcZStepUm) }; }
  panels.forEach(img => recomposite(img));
  return MFC_TIFF.whenIdle().then(() => { panels.forEach(img => updateScaleBarsForImage(img)); canvas.requestRenderAll(); });
}

/**
 * The Z step or pixel size of these images changed: their 3D views (PI-T15) and ortho panels take the new depth.
 * A promise that resolves once they show it, or null when there are none (the caller goes on at once).
 */
export function depthChanged(images) {
  const views = calibrationChanged(images), panels = orthoCalibrationChanged(images);
  return views || panels ? Promise.all([views, panels]) : null;
}

// ---- the crosshair, drawn by the panel ----
/** The panel's crosshair in its own coordinates (from its centre), or null: what it draws and what the exports write. */
export function crosshairOf(img, entry = registry[img.mfcId], dpi = getDocProps().dpi) {
  const raw = entry && entry.rawImage, info = raw && raw.ortho && raw.stack ? raw.orthoInfo : null;
  if (!info) return null;
  // While exploring, the crosshair follows the pointer at once; the planes follow when they are cut.
  const live = isExploring(img) ? exploringSettings() : null;
  const settings = live ? { ...info.settings, x: live.x, y: live.y, z: live.z, crosshair: live.crosshair } : info.settings;
  // Preview px per source px, as js/export.js measures them.
  const m = img.calcTransformMatrix(), sx = Math.round(raw.width * entry.workingScale) / raw.width, sy = Math.round(raw.height * entry.workingScale) / raw.height;
  return panelCrosshair({ layout: info.layout, settings }, [sx, sy], [img.cropX || 0, img.cropY || 0, img.width, img.height], [Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3])], dpi);
}
/** The panel's gap and corner in its own coordinates (from its centre), or null: what it fills and what the exports write (P6-T7). */
export function gapFillOf(img, entry = registry[img.mfcId]) {
  const raw = entry && entry.rawImage, info = raw && raw.ortho && raw.stack ? raw.orthoInfo : null;
  if (!info) return null;
  // While exploring, a colour picked shows at once.
  const live = isExploring(img) ? exploringSettings() : null;
  const settings = live ? { ...info.settings, gapColor: live.gapColor, gapTransparent: live.gapTransparent } : info.settings;
  const sx = Math.round(raw.width * entry.workingScale) / raw.width, sy = Math.round(raw.height * entry.workingScale) / raw.height;
  return panelGapFill({ layout: info.layout, settings }, [sx, sy], [img.cropX || 0, img.cropY || 0, img.width, img.height]);
}
function drawCrosshair(img, ctx) {
  if (img.mfcType !== 'mfcImage' || !img.mfcId) return;
  const fill = gapFillOf(img);
  if (fill) { ctx.save(); ctx.fillStyle = fill.color; for (const r of fill.rects) ctx.fillRect(r.x, r.y, r.width, r.height); ctx.restore(); }
  const drawn = crosshairOf(img);
  if (!drawn) return;
  ctx.save();
  ctx.strokeStyle = drawn.color; ctx.lineCap = 'butt';
  for (const s of drawn.segments) { ctx.lineWidth = s.width; ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke(); }
  ctx.restore();
}
let patched = false;
/** Every image draws its gap and corner, then its crosshair, after its pixels when it is an ortho panel (once). */
function patchImageRender() {
  if (patched) return;
  patched = true;
  const base = fabric.Image.prototype._render;
  fabric.Image.prototype._render = function (ctx) { base.call(this, ctx); drawCrosshair(this, ctx); };
}

// ---- the Channels panel's section ----
const FIELDS = { x: 'ch-ortho-x', y: 'ch-ortho-y', z: 'ch-ortho-z', thickness: 'ch-ortho-thickness', gap: 'ch-ortho-gap', zoom: 'ch-ortho-zoom', width: 'ch-ortho-width' };
function showSettings(o) {
  const values = { x: o.x, y: o.y, z: o.z + 1, thickness: o.thickness, gap: o.gap, zoom: Math.round(o.zoom * 1000) / 10, width: o.crosshair.width };
  for (const [key, id] of Object.entries(FIELDS)) if (document.activeElement !== $(id)) $(id).value = String(values[key]);
  $('ch-ortho-show').checked = o.crosshair.show;
  if (document.activeElement !== $('ch-ortho-color')) $('ch-ortho-color').value = o.crosshair.color;
  if (document.activeElement !== $('ch-ortho-gap-color')) $('ch-ortho-gap-color').value = o.gapColor;
  // Transparent (P6-T7b): the colour field and its palette are greyed out, the colour kept for when it is turned off.
  $('ch-ortho-gap-transparent').checked = !!o.gapTransparent;
  const colour = $('ch-ortho-gap-color'), palette = colour.closest('label').nextElementSibling;
  colour.disabled = !!o.gapTransparent;
  if (palette && palette.classList.contains('color-palette')) palette.querySelectorAll('button').forEach(b => { b.disabled = !!o.gapTransparent; });
}

/** The "Orthogonal views" section of the Channels panel, and the "Add orthogonal views" button of its Z section. */
export function refreshOrthoControls(images) {
  const section = $('channel-ortho'), add = $('ch-add-ortho');
  if (!section) return;
  const stacks = images.filter(img => !isOrtho(img) && !rawOf(img).view3d && rawOf(img).stack && rawOf(img).stack.sizeZ > 1);
  add.classList.toggle('hidden', stacks.length !== 1 || images.length !== 1);
  const panels = images.filter(isOrtho);
  section.classList.toggle('hidden', !panels.length);
  if (!panels.length) return;
  const raw = rawOf(panels[0]), info = raw.orthoInfo || null, exploring = isExploring(panels[0]);
  const o = exploring ? exploringSettings() : normalizeOrtho(raw.ortho, dimsOf(raw));
  const explore = $('ch-ortho-explore');
  explore.textContent = exploring ? 'Done' : 'Explore';
  explore.setAttribute('aria-pressed', String(exploring));
  $('ch-ortho-x').max = raw.stackSize.width - 1; $('ch-ortho-y').max = raw.stackSize.height - 1; $('ch-ortho-z').max = raw.stack.sizeZ;
  showSettings(o);
  const frames = raw.stack.sizeT;
  $('ch-ortho-time-row').classList.toggle('hidden', frames < 2);
  for (const el of [$('ch-ortho-time'), $('ch-ortho-time-val')]) { el.max = frames; el.value = Math.min(o.tIndex, frames - 1) + 1; }
  const um = (v, size) => (size ? ` (${fmt(v * size)} µm)` : '');
  const depth = !info ? '' : info.toScale
    ? `Depth to scale: ${fmt(info.spacing)} px per slice (Z step ${fmt(info.zStepUm)} µm ÷ pixel size ${fmt(info.pixelSizeUm)} µm).`
    : info.capped ? 'Depth not to scale: it would be more than 8192 px, so it is limited to that.'
      : `Depth not to scale: ${info.zStepUm ? 'the pixel size' : 'the Z step'} is not set, so each slice is 1 px deep. Set it below (Pixel size, Z step).`;
  $('ch-ortho-info').textContent = (panels.length > 1 ? `${panels.length} orthogonal views panels selected; changes apply to all. ` : '') +
    `XY at slice ${o.z + 1} of ${raw.stack.sizeZ}${um(o.z, info && info.zStepUm)}, XZ at Y ${o.y}${um(o.y, info && info.pixelSizeUm)}, YZ at X ${o.x}${um(o.x, info && info.pixelSizeUm)}` +
    `${frames > 1 ? `, time frame ${Math.min(o.tIndex, frames - 1) + 1} of ${frames}` : ''}. ${depth}`;
  $('ch-ortho-info').classList.toggle('calib-warning', !!info && !info.toScale);
  if (info && !info.toScale) $('ch-ortho-info').prepend(icon('i-warning', 'icon icon-small'));
}

/** Connects the button, the section's controls, exploring and the crosshair's drawing (once). */
export function installOrtho() {
  const add = $('ch-add-ortho');
  if (!add || add.__ff) return;
  add.__ff = true;
  patchImageRender();
  setExploreHooks({
    // Exploring moved the crosshair or the zoom: the panel cuts its views again (the latest settings win).
    changed: img => { img.dirty = true; recomposite(img); canvas.requestRenderAll(); refreshOrthoControls(selectedImages()); },
    finished: (img, changed) => {
      if (!changed) { refreshChannelPanel(); return; }
      settle([img], true).catch(error => MFC_ERRORS.report(error, { title: 'Could not update the orthogonal views' }));
    },
    refresh: () => refreshChannelPanel()
  });
  add.addEventListener('click', () => { addOrtho().catch(error => MFC_ERRORS.report(error, { title: 'Could not add the orthogonal views' })); });
  const run = (change, record) => setOrtho(change, record).catch(error => MFC_ERRORS.report(error, { title: 'Could not update the orthogonal views' }));
  $('ch-ortho-explore').addEventListener('click', () => {
    const panel = selectedImages().find(isOrtho);
    if (!panel) return;
    if (isExploring(panel)) finishExploring();
    else startExploring(panel).catch(error => MFC_ERRORS.report(error, { title: 'Could not explore the orthogonal views' }));
  });
  const number = (id, toChange) => {
    $(id).addEventListener('change', e => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) run(toChange(v), true); else refreshChannelPanel(); });
    $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  };
  number('ch-ortho-x', v => ({ x: Math.round(v) }));
  number('ch-ortho-y', v => ({ y: Math.round(v) }));
  number('ch-ortho-z', v => ({ z: Math.round(v) - 1 }));
  number('ch-ortho-thickness', v => ({ thickness: Math.max(1, Math.min(THICKNESS_MAX, Math.round(v))) }));
  number('ch-ortho-gap', v => ({ gap: Math.max(0, Math.min(GAP_MAX, Math.round(v))) }));
  number('ch-ortho-zoom', v => ({ zoom: Math.max(ORTHO_ZOOM_MIN, Math.min(ORTHO_ZOOM_MAX, v / 100)) }));
  number('ch-ortho-width', v => ({ crosshair: { width: Math.max(0.05, Math.min(WIDTH_PT_MAX, v)) } }));
  $('ch-ortho-show').addEventListener('change', e => run({ crosshair: { show: e.target.checked } }, true));
  $('ch-ortho-color').addEventListener('input', e => run({ crosshair: { color: e.target.value } }, false));
  $('ch-ortho-color').addEventListener('change', e => run({ crosshair: { color: e.target.value } }, true));
  // P6-T7: the gap and corner colour shows while it is picked; one undo step when it is chosen.
  $('ch-ortho-gap-color').addEventListener('input', e => run({ gapColor: e.target.value }, false));
  $('ch-ortho-gap-color').addEventListener('change', e => run({ gapColor: e.target.value }, true));
  // P6-T7b: a transparent gap and corner, one undo step.
  $('ch-ortho-gap-transparent').addEventListener('change', e => run({ gapTransparent: e.target.checked }, true));
  $('ch-ortho-fit').addEventListener('click', () => run({ fit: true }, true));
  const pair = (slider, field, key, toValue) => {
    $(slider).addEventListener('input', e => { $(field).value = e.target.value; run({ [key]: toValue(e.target.value) }, false); });
    $(slider).addEventListener('change', e => run({ [key]: toValue(e.target.value) }, true));
    $(field).addEventListener('change', e => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) run({ [key]: toValue(v) }, true); else refreshChannelPanel(); });
    $(field).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  };
  pair('ch-ortho-time', 'ch-ortho-time-val', 'tIndex', v => Math.max(0, Math.round(Number(v)) - 1));
}
