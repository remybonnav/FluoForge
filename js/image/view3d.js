/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* 3D views of a Z stack (PI-T15). "Add 3D view" (Channels ▸ Z section) puts a new panel next to a Z stack panel: a
   view of the same file (stored once), showing the stack turned by an angle about the vertical or horizontal
   axis, by maximum intensity or blending (alpha compositing), its depth to scale (Z step ÷ pixel size). The
   panel's channels show planes rendered from the stack's raw planes at full resolution (MFC_TIFF.ensureView3D,
   js/image/volume-model.js); every preview and export composites those, so exports come from the source data.
   The panel joins a comparison group with its stack panel, so their range, LUT and gamma stay the same.
   Its settings are `rawImage.view3d` ({ mode, axis, angle, opacity, tIndex }), saved as `display.view3d`
   (schema 11); the Channels panel's "3D view" section edits them, one undo step each. The view's size follows
   its angle, axis and depth; the panel keeps its centre and print scale when it changes (import.js). */

import { pushHistory } from '../core/history.js';
import { canvas, registry, takeId } from '../core/state.js';
import { refreshLayersPanel } from '../ui/layers.js';
import { recomposite } from './import.js';
import { groupOf, nextGroupId, refreshComparisonViews } from './comparison.js';
import { refreshChannelPanel, selectedImages } from './channels.js';
import { positive } from './calibration-model.js';
import { DEFAULT_VIEW3D, VIEW3D_AXES, VIEW3D_MODES, normalizeView3D } from './volume-model.js';

const $ = id => document.getElementById(id);
const rawOf = img => (img && registry[img.mfcId] ? registry[img.mfcId].rawImage : null);
/** Whether `img` is a 3D view. */
export const isView3D = img => { const raw = rawOf(img); return !!(raw && raw.stack && raw.view3d); };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const fmt = n => String(Math.round(n * 1000) / 1000);

/** Why no 3D view can be made of `img`, or null. */
export function view3dRefusal(img) {
  const raw = rawOf(img), name = (img && img.mfcFileName) || 'The image';
  if (!raw || img.mfcType !== 'mfcImage') return 'Select an image that is a Z stack.';
  if (raw.view3d) return `${name} is already a 3D view: change its angle in the 3D view section.`;
  if (!raw.stack || raw.stack.sizeZ < 2) return `${name} is not a Z stack.`;
  if (img.group && img.group.type !== 'activeSelection') return `${name} is inside a group: ungroup it first.`;
  return null;
}

/** The words for a view's settings, for the panel and the toasts: "maximum intensity, 30° about the vertical axis". */
export function describeView3D(v) {
  const s = normalizeView3D(v);
  return `${VIEW3D_MODES[s.mode].toLowerCase()}${s.mode === 'blend' ? ` (opacity ${Math.round(s.opacity * 100)} %)` : ''}, ${fmt(s.angle)}° about the ${VIEW3D_AXES[s.axis]}`;
}

/** Waits until the views have their new planes on the page (their size may have changed), then records one step. */
async function settle(images, record) {
  images.forEach(img => recomposite(img));
  await MFC_TIFF.whenIdle();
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
    view3d: { ...normalizeView3D({ ...DEFAULT_VIEW3D, tIndex: raw.tIndex || 0, ...settings }), zStepUm: positive(img.mfcZStepUm) } };
  delete view.view3dInfo;
  await MFC_TIFF.selectPlane(view); // renders the planes from the raw ones
  const workingScale = MFC_TIFF.workingScale(raw.width, raw.height); // the stack's: a view's preview stays about the stack's size
  const element = await MFC_TIFF.composite(view, workingScale, null, null, null, { cache: true });
  const id = 'img' + takeId();
  registry[id] = { rawImage: view, sourceId: entry.sourceId, sourceBlob: entry.sourceBlob, workingScale };
  // The same print scale as the stack panel (document px per source px), placed to its right.
  img.setCoords();
  // Document px per source px of the stack panel: its scale × its preview's source px per preview px.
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
  MFC_UI.toast(`Added a 3D view of ${img.mfcFileName || 'the stack'}: ${describeView3D(view.view3d)}` +
    (info.toScale ? `, depth to scale (${fmt(info.spacing)} px per slice).` : '. Its depth is not to scale: set the Z step and pixel size in the Channels panel.') +
    (img.cropX || img.cropY || img.width < (img.getElement()?.width || img.width) ? ' It shows the whole stack, not the panel\'s crop.' : ''));
  return panel;
}

/**
 * Changes the settings of the selected 3D views (`change`: any of mode, axis, angle, opacity, tIndex). With
 * `record`, one History step once their new planes are on the page; without (a slider being dragged), only the
 * view updates.
 */
export async function setView3D(change, record = true, images = selectedImages().filter(isView3D)) {
  if (!images.length) return;
  for (const img of images) {
    const raw = rawOf(img);
    raw.view3d = { ...normalizeView3D({ ...raw.view3d, ...change }), zStepUm: raw.view3d.zStepUm ?? null };
  }
  await settle(images, record);
}

/**
 * The Z step or pixel size of these images changed (P3-T9a): their 3D views take the new depth. Returns a promise
 * that resolves once the views show it (so a History step recorded after it has their new size), or null when
 * none of them is a 3D view (the caller goes on at once, as before).
 */
export function calibrationChanged(images) {
  const views = images.filter(isView3D);
  if (!views.length) return null;
  for (const img of views) { const raw = rawOf(img); raw.view3d = { ...raw.view3d, zStepUm: positive(img.mfcZStepUm) }; }
  views.forEach(img => recomposite(img));
  return MFC_TIFF.whenIdle().then(() => canvas.requestRenderAll());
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
  const raw = rawOf(views[0]), v = normalizeView3D(raw.view3d), info = raw.view3dInfo || {};
  const same = key => views.every(img => normalizeView3D(rawOf(img).view3d)[key] === v[key]);
  $('ch-view3d-mode').value = v.mode; $('ch-view3d-axis').value = v.axis;
  for (const [id, key] of [['ch-view3d-mode', 'mode'], ['ch-view3d-axis', 'axis']]) $(id).classList.toggle('mixed', !same(key));
  if (document.activeElement !== $('ch-view3d-angle-val')) $('ch-view3d-angle-val').value = fmt(v.angle);
  $('ch-view3d-angle').value = v.angle;
  $('ch-view3d-opacity').value = Math.round(v.opacity * 100);
  if (document.activeElement !== $('ch-view3d-opacity-val')) $('ch-view3d-opacity-val').value = Math.round(v.opacity * 100);
  $('ch-view3d-opacity-row').classList.toggle('hidden', v.mode !== 'blend');
  const frames = raw.stack.sizeT;
  $('ch-view3d-frame-row').classList.toggle('hidden', frames < 2);
  for (const el of [$('ch-view3d-frame'), $('ch-view3d-frame-val')]) { el.max = frames; el.value = Math.min(v.tIndex, frames - 1) + 1; }
  const depth = info.toScale
    ? `Depth to scale: ${fmt(info.spacing)} px per slice (Z step ${fmt(info.zStepUm)} µm ÷ pixel size ${fmt(info.pixelSizeUm)} µm).`
    : `⚠ Depth not to scale: ${info.zStepUm ? 'the pixel size' : 'the Z step'} is not set, so the slices are drawn 1 px apart. Set it below (Pixel size, Z step).`;
  $('ch-view3d-info').textContent = (views.length > 1 ? `${views.length} 3D views selected; changes apply to all. ` : '') +
    `${plural(raw.stack.sizeZ, 'Z slice')}${frames > 1 ? `, frame ${Math.min(v.tIndex, frames - 1) + 1} of ${frames}` : ''}, shown ${info.width || raw.width} × ${info.height || raw.height} px. ${depth}`;
  $('ch-view3d-info').classList.toggle('calib-warning', !info.toScale);
}

/** Connects the button and the section's controls (once). */
export function installView3D() {
  const add = $('ch-add-view3d');
  if (!add || add.__ff) return;
  add.__ff = true;
  add.addEventListener('click', () => { addView3D().catch(error => MFC_ERRORS.report(error, { title: 'Could not add the 3D view' })); });
  const run = (change, record) => setView3D(change, record).catch(error => MFC_ERRORS.report(error, { title: 'Could not update the 3D view' }));
  $('ch-view3d-mode').addEventListener('change', e => run({ mode: e.target.value }, true));
  $('ch-view3d-axis').addEventListener('change', e => run({ axis: e.target.value }, true));
  const pair = (slider, field, key, toValue) => {
    $(slider).addEventListener('input', e => { $(field).value = e.target.value; run({ [key]: toValue(e.target.value) }, false); });
    $(slider).addEventListener('change', e => run({ [key]: toValue(e.target.value) }, true));
    $(field).addEventListener('change', e => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) run({ [key]: toValue(v) }, true); else refreshChannelPanel(); });
    $(field).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  };
  pair('ch-view3d-angle', 'ch-view3d-angle-val', 'angle', v => Math.min(180, Math.max(-180, Number(v))));
  pair('ch-view3d-opacity', 'ch-view3d-opacity-val', 'opacity', v => Number(v) / 100);
  pair('ch-view3d-frame', 'ch-view3d-frame-val', 'tIndex', v => Math.max(0, Math.round(Number(v)) - 1));
}
