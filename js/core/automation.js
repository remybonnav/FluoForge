/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Driving FluoForge from a coding agent (P5-T12): the automation API, `window.FluoForge` (docs/AGENTS.md).

   Every call does what the interface does, through the same code: commands run from the action registry
   (js/core/actions.js, js/ui/commands.js), a quick figure with the dialog's defaults, a scale bar by filling the
   Scale bar panel and clicking "Place at corner", letters with the Letters panel, channels with the Channels
   panel's own fields, and exports through MFC_EXPORT.exportWith, the Export dialog's, so the bytes are those of a
   downloaded file. So the API can do nothing the interface cannot, and a figure made with it is the figure made
   by hand. Each call that changes the figure is one History step, or the steps the interface records.

   Every call is async. A call that cannot be done throws an Error (name "FluoForgeError") with the reason the
   interface would show (its toast or error message, caught during the call), never fails silently.
   Nothing leaves the browser: the API is a page object; the app opens no port and accepts no remote control.
   Versioned: `apiVersion` changes when a call is removed or changes meaning; new calls keep it. */

import { actionAvailable, actionById, allActions, keyText, labelOf, runAction, titleOf } from './actions.js';
import { canvas, docProps, getAppVersion, registry } from './state.js';
import { docPropsToPixels, pageCount, pageIndexForBox } from './pages.js';
import { contextOf } from '../image/display-settings.js';
import { montageOptions, quickFigure as makeQuickFigure } from '../image/montage.js';
import { addLetters, letterStyle, setLetterStyle } from '../layout/letters.js';
import { refreshChannelPanel } from '../image/channels.js';
import { refreshScaleBarRefList } from '../tools/scalebar.js';
import { setTool } from '../tools/tool-switch.js';
import { LUT_NAMES } from '../image/luts.js';

export const API_VERSION = 1;

/** An error an agent can act on: what failed and why, in the interface's words. */
function failure(message) { const error = new Error(message); error.name = 'FluoForgeError'; return error; }

/**
 * Runs `fn`, catching what the interface would tell the user meanwhile (toasts, error reports): { result, messages }.
 * The messages still reach the page as usual.
 */
async function listening(fn) {
  const messages = [], toast = MFC_UI.toast, report = MFC_ERRORS.report;
  MFC_UI.toast = (message, ...rest) => { messages.push(String(message)); return toast(message, ...rest); };
  MFC_ERRORS.report = (error, options = {}) => { messages.push((options.title ? options.title + ': ' : '') + (error && error.message ? error.message : String(error))); return report(error, options); };
  try { const result = await fn(); await idle(); return { result, messages }; }
  finally { MFC_UI.toast = toast; MFC_ERRORS.report = report; }
}
/** Until every composite, projection and planned redraw is done (and the frame after it drawn). */
async function idle() {
  await MFC_TIFF.whenIdle();
  await new Promise(resolve => (document.hidden ? setTimeout(resolve, 0) : requestAnimationFrame(() => setTimeout(resolve, 0))));
  await MFC_TIFF.whenIdle();
}
const needFigure = () => { if (!MFC.hasDocument) throw failure('No figure is open: call newFigure() or open a project first.'); };
const objectsById = () => new Map(canvas.getObjects().filter(o => o.mfcId).map(o => [o.mfcId, o]));
function objectFor(id) {
  needFigure();
  const obj = objectsById().get(String(id));
  if (!obj) throw failure(`There is no object "${id}" in the figure. summary() lists the objects and their ids.`);
  return obj;
}
const isImage = o => o && o.mfcType === 'mfcImage' && registry[o.mfcId];
const round = (v, d = 3) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : v);

/** Bytes from what a caller may hold: a Uint8Array, an ArrayBuffer, a Blob, or base64 text. */
async function bytesOf(data) {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (data instanceof Blob) return new Uint8Array(await data.arrayBuffer());
  if (typeof data === 'string') {
    const text = atob(data.replace(/\s+/g, '')), out = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
    return out;
  }
  throw failure('importFile needs the file\'s bytes: a Uint8Array, an ArrayBuffer, a Blob or base64 text.');
}
function base64Of(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
/** Files as the caller asked for them: bytes, or base64 text with encoding: 'base64'. */
async function filesOut(list, encoding) {
  const out = [];
  for (const { name, blob } of list) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    out.push({ name, type: blob.type, size: bytes.length, ...(encoding === 'base64' ? { base64: base64Of(bytes) } : { bytes }) });
  }
  return out;
}

// ---------------- what the figure holds ----------------
function kindOf(o) {
  if (o.mfcType === 'mfcImage') return 'image';
  if (o.mfcType === 'mfcVector') return 'vector';
  if (o.mfcType === 'scalebar') return 'scaleBar';
  if (o.mfcLetterFor) return 'letter';
  if (o.mfcType === 'text' || o.type === 'textbox') return 'text';
  if (o.mfcType === 'layoutGrid') return 'grid';
  if (o.mfcType === 'imageFrame') return 'frame';
  if (o.mfcType === 'calibrationBar') return 'calibrationBar';
  if (o.mfcType === 'insetContour') return 'inset';
  if (o.mfcType === 'shape') return o.mfcShapeKind === 'path' ? 'path' : 'shape';
  if (o.type === 'group') return 'group';
  return o.mfcType || o.type;
}
/** One object as JSON: its id, kind, page, box (document px) and what matters for its kind. */
function describe(o) {
  const box = o.getBoundingRect(true, true), out = {
    id: o.mfcId, kind: kindOf(o), page: pageIndexForBox(box), box: { left: round(box.left), top: round(box.top), width: round(box.width), height: round(box.height) },
    angle: round(o.angle || 0), visible: o.visible !== false, locked: !!(o.lockMovementX && o.lockMovementY)
  };
  if (isImage(o)) {
    const raw = registry[o.mfcId].rawImage, stack = raw.stack;
    Object.assign(out, { fileName: o.mfcFileName || raw.fileName || null, sourceWidth: o.mfcRawWidth || raw.width, sourceHeight: o.mfcRawHeight || raw.height,
      pixelSizeUm: raw.voxelSizeUm ?? null,
      channels: raw.channels.map((c, index) => ({ index, name: c.name || `Ch ${index + 1}`, enabled: !!c.enabled, color: c.color, min: c.min, max: c.max,
        gamma: Number.isFinite(c.gamma) && c.gamma > 0 ? c.gamma : 1, invert: !!c.invert })) });
    if (stack) Object.assign(out, { sizeZ: stack.sizeZ, sizeT: stack.sizeT, zMode: raw.zMode, zIndex: raw.zIndex, tIndex: raw.tIndex,
      view: raw.view3d ? '3d' : raw.ortho ? 'orthogonal' : 'plane' });
    if (o.mfcMontageGroup) out.montage = o.mfcMontageGroup;
    if (Number.isInteger(o.mfcCompareGroup)) out.comparisonGroup = o.mfcCompareGroup;
    if (o.mfcLetter) out.lettered = !o.mfcLetter.skip;
  }
  if (out.kind === 'scaleBar') Object.assign(out, { lengthUm: o.mfcLengthUm ?? null, attachedTo: o.mfcAttachedTo || null, corner: o.mfcCorner || null });
  if (out.kind === 'letter') out.letterFor = o.mfcLetterFor;
  if (typeof o.text === 'string') out.text = o.text;
  return out;
}
/** The figure as JSON: its settings, its pages, the selection and every object (in stacking order, back first). */
export function summary() {
  if (!MFC.hasDocument) return { apiVersion: API_VERSION, appVersion: getAppVersion(), figure: null, objects: [] };
  const size = docPropsToPixels(docProps);
  return {
    apiVersion: API_VERSION, appVersion: getAppVersion(),
    figure: { name: docProps.name, unit: docProps.unit, width: docProps.width, height: docProps.height, dpi: docProps.dpi, pages: pageCount(docProps),
      pageWidthPx: size.width, pageHeightPx: size.height },
    selection: canvas.getActiveObjects().map(o => o.mfcId).filter(Boolean),
    objects: canvas.getObjects().filter(o => o.mfcId && !o.mfcIsPageBounds).map(describe)
  };
}

// ---------------- commands ----------------
/** Every command of the menus, palette and shortcuts: { id, label, category, keys, title, available }. */
export function commands() {
  const ctx = MFC.hasDocument ? contextOf() : null;
  return allActions().filter(a => a.category && !a.gesture).map(a => {
    let available = false, label = a.id, title = '';
    try { label = String(labelOf(a, ctx) ?? a.id); title = String(titleOf(a, ctx) ?? ''); available = (MFC.hasDocument || a.global) && actionAvailable(a, ctx); } catch { /* listed, not available */ }
    return { id: a.id, label, category: a.category, keys: (a.keys || []).map(keyText), title, available };
  });
}
/**
 * Runs a command by id, as its menu item does. Commands that open a dialog open it (the dedicated calls below
 * make a quick figure, a scale bar, letters and exports without one). Returns { id, label, dialog }.
 */
export async function run(id) {
  const action = actionById(String(id));
  if (!action || !action.category || action.gesture) throw failure(`There is no command "${id}". commands() lists them.`);
  const ctx = MFC.hasDocument ? contextOf() : null, label = labelOf(action, ctx);
  if (!MFC.hasDocument && !action.global) throw failure(`"${label}" needs an open figure: call newFigure() first.`);
  if (!actionAvailable(action, ctx)) {
    const control = action.control && document.getElementById(action.control);
    throw failure(`"${label}" (${id}) cannot run now${control && control.title ? ': ' + control.title : ': it does not apply to the selection (select what it acts on with select()).'}`);
  }
  const { messages } = await listening(() => runAction(action, ctx));
  const dialog = document.querySelector('.modal-backdrop [role="dialog"] h2, .modal-backdrop h2');
  return { id: action.id, label, dialog: dialog ? dialog.textContent : null, messages };
}

// ---------------- figure, import, selection ----------------
/** A new figure, as File ▸ New figure… does: { name, width, height, unit ('cm', 'in' or 'px', as the dialog offers), dpi, pages }. */
export async function newFigure({ name = 'Untitled Figure', width = 18, height = 12, unit = 'cm', dpi = 300, pages = 1 } = {}) {
  const props = { name: String(name).trim() || 'Untitled Figure', width: Number(width), height: Number(height), unit, dpi: Math.round(Number(dpi)),
    pages: Math.min(50, Math.max(1, Math.round(Number(pages)) || 1)) };
  if (!['cm', 'in', 'px'].includes(unit)) throw failure(`Unknown unit "${unit}": use cm, in or px, as the New figure dialog does (18 cm, not 180 mm).`);
  const pixels = docPropsToPixels(props);
  if (!Number.isFinite(pixels.width + pixels.height) || pixels.width < 1 || pixels.height < 1 || !(props.dpi > 0)) throw failure('Enter a positive width, height, and DPI.');
  await MFC_PROJECT.createProject(props);
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove()); // a fresh figure: no recovery offer over it
  await idle();
  return summary().figure;
}
/**
 * Imports one file from its bytes, as File ▸ Import does (TIFF, JPEG, PNG, BMP, SVG, PDF, EPS, EMF, WMF).
 * `name` gives the format by its extension. Returns the objects it added (as summary() describes them).
 */
export async function importFile(data, name) {
  needFigure();
  if (!name || typeof name !== 'string') throw failure('importFile needs the file name, with its extension (for example "cells.tif").');
  const bytes = await bytesOf(data), before = new Set(objectsById().keys());
  const { messages } = await listening(() => MFC.importFiles([new File([bytes], name)]));
  const added = canvas.getObjects().filter(o => o.mfcId && !before.has(o.mfcId));
  if (!added.length) throw failure(`Could not import ${name}${messages.length ? ': ' + messages.join(' ') : '.'}`);
  return added.map(describe);
}
/** Selects these objects (an empty list clears the selection). Returns their ids. */
export async function select(ids = []) {
  needFigure();
  const objects = (Array.isArray(ids) ? ids : [ids]).map(objectFor);
  canvas.discardActiveObject();
  if (objects.length === 1) canvas.setActiveObject(objects[0]);
  else if (objects.length > 1) canvas.setActiveObject(new fabric.ActiveSelection(objects, { canvas }));
  canvas.requestRenderAll();
  refreshChannelPanel();
  await idle();
  return objects.map(o => o.mfcId);
}

const SETTABLE = {
  left: 'number', top: 'number', scaleX: 'number', scaleY: 'number', angle: 'number', opacity: 'number',
  text: 'string', fontSize: 'number', fill: 'string', fontFamily: 'string', fontWeight: 'string', fontStyle: 'string', textAlign: 'string'
};
const TEXT_ONLY = new Set(['text', 'fontSize', 'fill', 'fontFamily', 'fontWeight', 'fontStyle', 'textAlign']);
/**
 * Sets an object's place, size or text, as dragging it or the Inspector's fields do: left and top (its top-left
 * corner, document px), scaleX, scaleY, angle, opacity; for text: text, fontSize, fill, fontFamily, fontWeight,
 * fontStyle, textAlign. What is attached to it follows (scale bars, letters). One History step. Returns it.
 */
export async function set(id, props = {}) {
  const obj = objectFor(id), text = typeof obj.text === 'string';
  const changes = {};
  for (const [key, value] of Object.entries(props || {})) {
    if (!(key in SETTABLE)) throw failure(`set() cannot change "${key}". It sets: ${Object.keys(SETTABLE).join(', ')}.`);
    if (TEXT_ONLY.has(key) && !text) throw failure(`"${key}" is for text; ${id} is ${/^[aeiou]/i.test(kindOf(obj)) ? 'an' : 'a'} ${kindOf(obj)}.`);
    if (typeof value !== SETTABLE[key] || (SETTABLE[key] === 'number' && !Number.isFinite(value))) throw failure(`${key} must be a ${SETTABLE[key]}.`);
    if ((key === 'scaleX' || key === 'scaleY' || key === 'fontSize') && !(value > 0)) throw failure(`${key} must be more than 0.`);
    if (key === 'opacity' && !(value >= 0 && value <= 1)) throw failure('opacity must be between 0 and 1.');
    changes[key] = value;
  }
  if (!Object.keys(changes).length) return describe(obj);
  canvas.discardActiveObject();
  const { left, top, ...rest } = changes;
  obj.set(rest);
  if (left != null || top != null) {
    // The top-left corner of its box on the page, whatever its origin.
    const box = obj.getBoundingRect(true, true);
    obj.set({ left: obj.left + (left != null ? left - box.left : 0), top: obj.top + (top != null ? top - box.top : 0) });
  }
  obj.setCoords();
  if (text && obj.initDimensions) obj.initDimensions();
  canvas.setActiveObject(obj);
  await listening(() => canvas.fire('object:modified', { target: obj }));
  return describe(obj);
}

/**
 * Sets one channel of an image as the Channels panel's fields do: { enabled, min, max, gamma, invert, color } (color:
 * a LUT name, as summary() and the LUT list give them). Linked images follow, as in the panel. One History step per
 * field, as the panel records them. Returns the image.
 */
export async function setChannel(id, index, props = {}) {
  const img = objectFor(id);
  if (!isImage(img)) throw failure(`${id} is not an image.`);
  const raw = registry[img.mfcId].rawImage;
  if (!(Number.isInteger(index) && index >= 0 && index < raw.channels.length)) throw failure(`${id} has channels 0 to ${raw.channels.length - 1}; there is no channel ${index}.`);
  const allowed = ['enabled', 'min', 'max', 'gamma', 'invert', 'color'];
  for (const key of Object.keys(props)) if (!allowed.includes(key)) throw failure(`setChannel() cannot change "${key}". It sets: ${allowed.join(', ')}.`);
  if (props.color != null && !LUT_NAMES.includes(props.color)) throw failure(`Unknown colour "${props.color}". The LUTs are: ${LUT_NAMES.join(', ')}.`);
  if (props.min != null && props.max != null && !(props.min < props.max)) throw failure('min must be less than max.');
  await select([img.mfcId]);
  const row = () => document.querySelectorAll('#channel-list .channel-row')[index];
  if (!row()) throw failure(`The Channels panel shows no row for channel ${index}.`);
  const type = (el, value) => { el.value = String(value); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const tick = (el, value) => { if (el.checked !== !!value) { el.checked = !!value; el.dispatchEvent(new Event('change', { bubbles: true })); } };
  const { messages } = await listening(async () => {
    if (props.enabled != null) { tick(row().querySelector('.ch-toggle'), props.enabled); await idle(); }
    // A new minimum above the old maximum would be clamped: the maximum first when it rises.
    const order = props.min != null && props.max != null && props.min >= raw.channels[index].max ? ['max', 'min'] : ['min', 'max'];
    for (const key of order) if (props[key] != null) { type(row().querySelector(`.ch-${key}-val`), props[key]); await idle(); }
    if (props.gamma != null) { type(row().querySelector('.ch-gamma'), props.gamma); await idle(); }
    if (props.invert != null) { tick(row().querySelector('.ch-invert'), props.invert); await idle(); }
    if (props.color != null && props.color !== raw.channels[index].color) {
      row().querySelector('.ch-lut').click();
      const option = document.querySelector(`.lut-popover .lut-option[data-lut="${CSS.escape(props.color)}"]`);
      if (!option) throw failure(`The LUT list has no "${props.color}".`);
      option.click(); await idle();
    }
  });
  const ch = raw.channels[index];
  if (props.min != null && Math.abs(ch.min - props.min) > 1e-6) throw failure(`Channel ${index}'s minimum was kept inside its data type: it is ${ch.min}${messages.length ? ' (' + messages.join(' ') + ')' : ''}.`);
  if (props.max != null && Math.abs(ch.max - props.max) > 1e-6) throw failure(`Channel ${index}'s maximum was kept inside its data type: it is ${ch.max}.`);
  return describe(img);
}

// ---------------- figures ----------------
/**
 * A quick figure, as Image ▸ Quick figure… does: each image becomes a row of linked panels, one per channel and one
 * per merge, with headers. Options as the dialog's fields, the dialog's defaults when left out (the channels shown,
 * one merge of all channels, the last colour, merge and gap used): { channels, merges, grey, mergeFirst, gapMm }.
 * Returns { montages, panels (the images of each row, left to right, the row's first image first), headers }.
 */
export async function quickFigure(imageIds, options = {}) {
  needFigure();
  const images = (Array.isArray(imageIds) ? imageIds : [imageIds]).map(objectFor);
  if (!images.length) throw failure('quickFigure needs one or more image ids.');
  images.forEach(img => { if (!isImage(img)) throw failure(`${img.mfcId} is not an image.`); });
  const raw = registry[images[0].mfcId].rawImage, all = raw.channels.map((c, i) => i);
  const chosen = {
    channels: options.channels ?? (montageOptions.channels || raw.channels.map((c, i) => (c.enabled ? i : -1)).filter(i => i >= 0)),
    merges: options.merges ?? (montageOptions.merges || (all.length > 1 ? [all] : [])).map(m => m.filter(i => i < raw.channels.length)),
    grey: options.grey ?? montageOptions.grey, mergeFirst: options.mergeFirst ?? montageOptions.mergeFirst, gapMm: options.gapMm ?? montageOptions.gapMm
  };
  // The dialog's own checks, with its words.
  if (!Array.isArray(chosen.channels) || !Array.isArray(chosen.merges)) throw failure('channels and merges are lists of channel numbers (from 0).');
  if (!chosen.channels.length && !chosen.merges.length) throw failure('Choose at least one channel, or add a merge.');
  const few = chosen.merges.findIndex(m => !Array.isArray(m) || m.length < 2);
  if (few >= 0) throw failure(`Merge ${few + 1} needs at least two channels: tick more, or remove it.`);
  const same = chosen.merges.findIndex((m, i) => chosen.merges.findIndex(n => n.join() === m.join()) < i);
  if (same >= 0) throw failure(`Merges ${chosen.merges.findIndex(n => n.join() === chosen.merges[same].join()) + 1} and ${same + 1} have the same channels.`);
  const gap = Number(chosen.gapMm);
  if (!(Number.isFinite(gap) && gap >= 0 && gap <= 50)) throw failure('Enter a gap between 0 and 50 mm.');
  const settings = { channels: chosen.channels.map(Number), merges: chosen.merges.map(m => m.map(Number)), grey: !!chosen.grey, mergeFirst: !!chosen.mergeFirst, gapMm: gap };
  Object.assign(montageOptions, settings); // the dialog remembers them too
  const { result: montages, messages } = await listening(() => makeQuickFigure(images, settings));
  if (!montages || !montages.length) throw failure(messages[0] || 'The quick figure could not be made.');
  const members = canvas.getObjects().filter(o => montages.includes(o.mfcMontageGroup));
  const panels = members.filter(isImage).sort((a, b) => a.top - b.top || a.left - b.left).map(o => o.mfcId);
  const headers = members.filter(o => !isImage(o)).map(o => o.mfcId).filter(Boolean);
  return { montages, panels, headers };
}

const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
/**
 * A scale bar on an image, as the Scale bar tool does: its panel's fields are filled in, then "Place at corner" is
 * clicked. { image, lengthUm, thicknessPt, color, label, labelSizePt, labelGapPt, corner, marginPct }; a setting
 * left out keeps the panel's value (as the interface would). The image needs a pixel size. Returns the bar.
 */
export async function scaleBar({ image, lengthUm, thicknessPt, color, label, labelSizePt, labelGapPt, corner, marginPct } = {}) {
  const img = objectFor(image);
  if (!isImage(img)) throw failure(`${image} is not an image.`);
  if (!registry[img.mfcId].rawImage.voxelSizeUm) throw failure(`${img.mfcFileName || image} has no pixel size, so a scale bar cannot be measured: set it in the Channels panel (Pixel size), or import a file that has it.`);
  if (corner != null && !CORNERS.includes(corner)) throw failure(`Unknown corner "${corner}": use ${CORNERS.join(', ')}.`);
  if (lengthUm != null && !(Number(lengthUm) > 0)) throw failure('lengthUm must be more than 0.');
  const px = pt => (Number(pt) / 72) * docProps.dpi, $ = id => document.getElementById(id);
  const before = new Set(objectsById().keys());
  const { messages } = await listening(async () => {
    await select([img.mfcId]);
    setTool('scalebar');
    refreshScaleBarRefList();
    const ref = $('sb-ref-image');
    if (![...ref.options].some(o => o.value === img.mfcId)) throw failure(`The Scale bar panel does not offer ${img.mfcFileName || image} as its reference image.`);
    const field = (id, value) => { if (value == null) return; const el = $(id); if (el.type === 'checkbox') el.checked = !!value; else el.value = String(value); el.dispatchEvent(new Event('change', { bubbles: true })); };
    field('sb-ref-image', img.mfcId);
    field('sb-length', lengthUm);
    field('sb-thickness', thicknessPt != null ? px(thicknessPt) : null);
    field('sb-color', color);
    field('sb-showlabel', label);
    field('sb-label-size', labelSizePt != null ? px(labelSizePt) : null);
    field('sb-label-gap', labelGapPt != null ? px(labelGapPt) : null);
    field('sb-corner', corner);
    field('sb-margin', marginPct);
    $('sb-place-corner').click();
    await idle();
    setTool('select');
  });
  const bar = canvas.getObjects().find(o => o.mfcType === 'scalebar' && !before.has(o.mfcId));
  if (!bar) throw failure(messages[0] || 'The scale bar could not be placed.');
  return describe(bar);
}

const LETTER_STYLE = { case: ['upper', 'lower'], bold: 'boolean', sizePt: [2, 200], position: null, placement: null, offsetMm: [0, 50], color: 'string' };
/**
 * Panel letters, as the Letters panel does: the style first (each field one History step, as the panel records it:
 * { case, bold, sizePt, position, placement, offsetMm, color }), then "Letter selected panels" on these panels (or
 * a grid). Returns the letters, in order.
 */
export async function letters(panelIds, style = {}) {
  needFigure();
  const panels = (Array.isArray(panelIds) ? panelIds : [panelIds]).map(objectFor);
  if (!panels.length) throw failure('letters needs one or more panel ids.');
  const now = letterStyle();
  for (const [key, value] of Object.entries(style || {})) {
    const rule = LETTER_STYLE[key];
    if (!(key in LETTER_STYLE)) throw failure(`Unknown letter style "${key}". The style has: ${Object.keys(LETTER_STYLE).join(', ')}.`);
    if (Array.isArray(rule) && typeof rule[0] === 'string' && !rule.includes(value)) throw failure(`${key} is one of: ${rule.join(', ')}.`);
    if (Array.isArray(rule) && typeof rule[0] === 'number' && !(Number(value) >= rule[0] && Number(value) <= rule[1])) throw failure(`${key} must be between ${rule[0]} and ${rule[1]}.`);
    if (typeof rule === 'string' && typeof value !== rule) throw failure(`${key} must be a ${rule}.`);
    if (rule === null && typeof value !== 'string') throw failure(`${key} must be text, as in the Letters panel.`);
  }
  const { result: count, messages } = await listening(async () => {
    for (const [key, value] of Object.entries(style || {})) if (now[key] !== value) setLetterStyle({ [key]: value });
    await select(panels.map(p => p.mfcId));
    return addLetters(panels);
  });
  if (!count) throw failure(messages[0] || 'No panel could be lettered: letters are for images (panels) and grids.');
  const ids = new Set(panels.map(p => p.mfcId));
  return canvas.getObjects().filter(o => o.mfcLetterFor && ids.has(o.mfcLetterFor)).map(describe).sort((a, b) => String(a.text).localeCompare(String(b.text)));
}

// ---------------- exports and saving ----------------
/**
 * Exports, as the Export dialog does (the same function, so the same bytes as a downloaded file): { format ('svg',
 * 'pdf', 'tiff', 'png'), pages (0-based list; all by default), dpi, transparent, compression ('deflate', 'lzw',
 * 'none'), includeReport, encoding ('base64' for text) }. Returns the files: [{ name, type, size, bytes | base64 }].
 */
export async function exportFigure({ format, pages = null, dpi = null, transparent = false, compression = 'deflate', includeReport = false, encoding = null } = {}) {
  needFigure();
  if (!['svg', 'pdf', 'tiff', 'png'].includes(format)) throw failure(`Unknown export format "${format}": use svg, pdf, tiff or png.`);
  const count = pageCount(docProps);
  if (pages != null && !(Array.isArray(pages) && pages.length && pages.every(p => Number.isInteger(p) && p >= 0 && p < count))) throw failure(`pages are 0-based page numbers; this figure has pages 0 to ${count - 1}.`);
  if (dpi != null && !(Number(dpi) > 0)) throw failure('dpi must be more than 0.');
  canvas.discardActiveObject(); canvas.requestRenderAll();
  const files = [], download = MFC_EXPORT.download;
  MFC_EXPORT.download = (blob, name) => { files.push({ name, blob }); };
  let messages;
  try { ({ messages } = await listening(() => MFC_EXPORT.exportWith({ format, pages, dpi: dpi == null ? null : Number(dpi), transparent: !!transparent, compression, includeReport: !!includeReport }))); }
  finally { MFC_EXPORT.download = download; }
  if (!files.length) throw failure(messages.find(m => !/exported/.test(m)) || `The ${format.toUpperCase()} export failed.`);
  return filesOut(files, encoding);
}
/** The project file, as File ▸ Save as… writes it (.fluoforge): { name, type, size, bytes | base64 }. */
export async function save({ name = null, encoding = null } = {}) {
  needFigure();
  const state = MFC_PROJECT.prepareSave(true, name || docProps.name || 'figure'), blob = await MFC_PROJECT.buildArchive(state);
  await MFC_PROJECT.commitSave(state);
  const fileName = (name || docProps.name || 'figure').replace(/[\\/:*?"<>|]+/g, '_') + '.fluoforge';
  return (await filesOut([{ name: fileName, blob }], encoding))[0];
}

/** Waits until the figure is drawn and every image composited (after changes made outside the API). */
export async function waitIdle() { await idle(); return true; }

/** Puts `window.FluoForge` on the page (once). */
export function installAutomation() {
  if (window.FluoForge) return;
  const api = { apiVersion: API_VERSION, get appVersion() { return getAppVersion(); },
    commands, run, newFigure, importFile, summary, select, set, setChannel, quickFigure, scaleBar, letters, export: exportFigure, save, waitIdle };
  Object.defineProperty(window, 'FluoForge', { value: Object.freeze(api), enumerable: true });
}
