/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Copy, paste and duplicate: clipboard snapshots share image sources but restore independent view settings. */

import { pushHistory } from './history.js';
import { canvas, takeId } from './state.js';
import { refreshChannelPanel } from '../image/channels.js';
import { refreshScaleBarRefList } from '../tools/scalebar.js';
import { remapPastedGrids, withGridMembers } from '../layout/grid.js';
import { renumberLetters } from '../layout/letters.js';

// Clipboard snapshots share immutable sources but restore independent view settings.
export let clipboardObj = null;
export function copySelection() {
  const objects = withGridMembers(canvas.getActiveObjects()); // a grid is copied with its panels and labels
  if (objects.length) clipboardObj = objects.map(o => MFC_PROJECT.serializeObject(o, true));
}
/**
 * Pastes the copied objects as one History step. at: a page point (the place right-clicked, P5-T7) to centre
 * them on; without it they land a little offset from the originals, as Ctrl+V puts them.
 */
export async function pasteSelection({ at = null } = {}) {
  if (!clipboardObj) return;
  const items = JSON.parse(JSON.stringify(clipboardObj)), idMap = new Map(), labelSets = new Map();
  const visit = (o, fn) => { fn(o); (o.objects || []).forEach(child => visit(child, fn)); if (o.clipPath) visit(o.clipPath, fn); };
  items.forEach(item => visit(item, o => {
    if (o.mfcId) { const id = (o.mfcType || 'obj') + takeId(); idMap.set(o.mfcId, id); o.mfcId = id; }
  }));
  items.forEach(item => visit(item, o => {
    for (const key of ['mfcAttachedTo','mfcInsetSourceId','mfcInsetContourId','mfcInsetTargetId','mfcLetterFor','mfcRoiFor','mfcAnnotationFor'])
      if (idMap.has(o[key])) o[key] = idMap.get(o[key]);
    // An auto-label or ROI label pasted without its image or outline is plain text.
    if (o.mfcAutoLabel && typeof o.mfcAutoLabel === 'object') { if (idMap.has(o.mfcAutoLabel.for)) o.mfcAutoLabel.for = idMap.get(o.mfcAutoLabel.for); else delete o.mfcAutoLabel; }
    if (o.mfcRoiFor && ![...idMap.values()].includes(o.mfcRoiFor)) { delete o.mfcRoiFor; delete o.mfcRoiOffset; }
    // A side label follows the pasted panels (a condition label those of its panels pasted with it); with none, it is plain text.
    if (o.mfcSideLabel && typeof o.mfcSideLabel === 'object') {
      const ids = (Array.isArray(o.mfcSideLabel.for) ? o.mfcSideLabel.for : [o.mfcSideLabel.for]).filter(id => idMap.has(id)).map(id => idMap.get(id));
      if (!ids.length) delete o.mfcSideLabel; else o.mfcSideLabel.for = Array.isArray(o.mfcSideLabel.for) ? ids : ids[0];
      // Pasted labels made together stay together, apart from the ones they were copied from (P6-T6a).
      if (o.mfcSideLabel && typeof o.mfcSideLabel.set === 'string') {
        if (!labelSets.has(o.mfcSideLabel.set)) labelSets.set(o.mfcSideLabel.set, 'lbl' + takeId());
        o.mfcSideLabel.set = labelSets.get(o.mfcSideLabel.set);
      }
    }
    // A mark pasted without its image is a free mark.
    if (o.mfcAnnotationFor && ![...idMap.values()].includes(o.mfcAnnotationFor)) { delete o.mfcAnnotationFor; delete o.mfcAnnotationAnchor; }
    // A letter pasted without its panel is plain text (the panel keeps its own letter).
    if (o.mfcLetterFor && ![...idMap.values()].includes(o.mfcLetterFor)) delete o.mfcLetterFor;
    if (o.mfcType === 'insetContour' && ![...idMap.values()].includes(o.mfcInsetTargetId)) o.mfcInsetTargetId = null;
  }));
  remapPastedGrids(items, idMap); // a pasted grid holds the pasted panels, not the originals
  // Pasted Quick-figure panels (and headers) form a montage of their own: linked to each other, not to the
  // montage they were copied from (one new montage id per original montage).
  const montages = new Map();
  items.forEach(item => visit(item, o => {
    if (typeof o.mfcMontageGroup !== 'string') return;
    if (!montages.has(o.mfcMontageGroup)) montages.set(o.mfcMontageGroup, 'mtg' + takeId());
    o.mfcMontageGroup = montages.get(o.mfcMontageGroup);
  }));

  canvas.discardActiveObject();
  const pasted = [];
  for (const item of items) {
    item.left += 24; item.top += 24;
    const obj = await MFC_PROJECT.restoreObject(item); canvas.add(obj); pasted.push(obj);
  }
  if (at && Number.isFinite(at.x) && Number.isFinite(at.y) && pasted.length) centreOn(pasted, at);
  canvas.setActiveObject(pasted.length === 1 ? pasted[0] : new fabric.ActiveSelection(pasted, { canvas }));
  renumberLetters(); // pasted lettered panels take their place in the reading order
  canvas.requestRenderAll(); pushHistory(); refreshChannelPanel(); refreshScaleBarRefList();
}
/** Moves objects together so the centre of their bounding box is at the page point `at`. */
function centreOn(objects, at) {
  const boxes = objects.map(o => { o.setCoords(); return o.getBoundingRect(true, true); });
  const left = Math.min(...boxes.map(b => b.left)), top = Math.min(...boxes.map(b => b.top));
  const right = Math.max(...boxes.map(b => b.left + b.width)), bottom = Math.max(...boxes.map(b => b.top + b.height));
  const dx = at.x - (left + right) / 2, dy = at.y - (top + bottom) / 2;
  objects.forEach(o => { o.set({ left: o.left + dx, top: o.top + dy }); o.setCoords(); });
}
export async function duplicateSelection() { copySelection(); await pasteSelection(); }
