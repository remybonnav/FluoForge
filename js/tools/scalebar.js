/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Scale bar tool: bars calibrated from an image's pixel size, corner placement, the live preview and the Scale bar panel. */

import { pushHistory } from '../core/history.js';
import { canvas, currentTool, documentOpen, registry, takeId } from '../core/state.js';
import { zoomLevel } from '../core/zoom.js';
import { canvasBounds } from './inset.js';
import { toHexColor } from './text.js';
import { shownPixelSizeUm } from '../image/calibration.js';
import { applyLockState } from '../ui/locks.js';
import { refreshSelectionBar, selectedObjects } from '../ui/selection-bar.js';

// ---- scale bar ----
export function refreshScaleBarRefList() {
  const sel = document.getElementById('sb-ref-image');
  const activeImg = canvas.getActiveObject();
  const prevValue = sel.value;
  sel.innerHTML = '';
  canvas.getObjects().filter(o => o.mfcType === 'mfcImage').forEach(o => {
    const opt = document.createElement('option');
    opt.value = o.mfcId;
    opt.textContent = o.mfcFileName;
    sel.appendChild(opt);
  });
  // Auto-follow whatever image is currently selected on the canvas; otherwise
  // keep whatever was previously chosen (if it still exists).
  if (activeImg && activeImg.mfcType === 'mfcImage') {
    sel.value = activeImg.mfcId;
  } else if (prevValue && Array.from(sel.options).some(o => o.value === prevValue)) {
    sel.value = prevValue;
  }
}

export function computeScaleBarPxLength(refObj, entry, lengthUm) {
  // pixel length at native resolution, then convert to on-canvas pixels via the
  // reference image's current display scale (composite-canvas px -> document px)
  const nativePxLen = lengthUm / shownPixelSizeUm(entry.rawImage); // a 3D view's pixels are its zoom's (PI-T15)
  const compositeToNativeRatio = 1 / entry.workingScale;
  return (nativePxLen / compositeToNativeRatio) * refObj.scaleX;
}

/** The label's default style: 16 document px and no extra gap, as every bar made before P5-T9. */
export const LABEL_SIZE = 16, LABEL_GAP = 0;
/** The label's top sits LABEL_LEAD × its size above the bar, plus the gap: a quarter of the size clears the label's
 * descenders ("µ") at any size, and a 16 px label sits 20 px above the bar, as before P5-T9. */
const LABEL_LEAD = 1.25;

/** A bar of the given page length. Its label, if shown, has `labelSize` px type, and its top sits `LABEL_LEAD × labelSize + labelGap` px above the bar's top. */
export function buildScaleBarGroup(onScreenPxLen, thickness, color, showLabel, lengthUm, id = 'sb' + takeId(), { labelSize = LABEL_SIZE, labelGap = LABEL_GAP } = {}) {
  const bar = new fabric.Rect({
    left: 0, top: 0, width: onScreenPxLen, height: thickness,
    fill: color, originX: 'left', originY: 'top'
  });
  const items = [bar];
  if (showLabel) {
    items.push(new fabric.Text(lengthUm + ' µm', {
      left: 0, top: -(LABEL_LEAD * labelSize + labelGap), fontSize: labelSize, fill: color, fontFamily: 'Liberation Sans', originX: 'left', originY: 'top'
    }));
  }
  const g = new fabric.Group(items, { left: 0, top: 0, originX: 'left', originY: 'top' });
  g.mfcId = id;
  g.mfcType = 'scalebar';
  return g;
}

/** The values of one section of the Scale bar panel: 'sb' is the next bar's, 'sbs' the selected bars'. Sizes are document px. */
export function readScaleBarFormValues(prefix = 'sb') {
  const field = name => document.getElementById(`${prefix}-${name}`);
  const size = parseFloat(field('label-size').value), gap = parseFloat(field('label-gap').value);
  return {
    lengthUm: parseFloat(field('length').value) || 50,
    thickness: parseFloat(field('thickness').value) || 6,
    color: field('color').value,
    showLabel: field('showlabel').checked,
    labelSize: size > 0 ? size : LABEL_SIZE,
    labelGap: Number.isFinite(gap) ? Math.max(0, gap) : LABEL_GAP,
    corner: field('corner').value,
    marginPct: Math.max(0, parseFloat(field('margin').value) || 0)
  };
}
/** The label style of a bar's settings, for buildScaleBarGroup. */
const labelStyle = p => ({ labelSize: p.labelSize, labelGap: p.labelGap });

/** A scale bar's settings, read back from the bar itself, so bars made by any version can be shown and edited. */
export function scaleBarProps(bar) {
  const [rect, label] = bar._objects || [];
  const sy = Math.abs(bar.scaleY || 1), fontPx = label ? label.fontSize * Math.abs(label.scaleY || 1) : 0;
  const lengthUm = bar.mfcLengthUm != null ? bar.mfcLengthUm
    : (label && parseFloat(String(label.text).replace(',', '.')) > 0 ? parseFloat(String(label.text).replace(',', '.')) : null);
  return {
    lengthUm,
    thickness: rect ? rect.height * sy : 6,
    color: rect && typeof rect.fill === 'string' ? rect.fill : '#ffffff',
    showLabel: !!label,
    // The label's style, read from the label itself (it is not a saved field): its font size, and the space between the
    // bar's top and LABEL_LEAD × that size above it. A bar made before P5-T9 reads 16 px and 0 px. Null without a label.
    labelSize: label ? fontPx * sy : null,
    labelGap: label && rect ? Math.max(0, Math.round((rect.top - label.top - LABEL_LEAD * fontPx) * sy * 1000) / 1000) : null,
    corner: bar.mfcCorner || null,
    marginPct: bar.mfcMarginPct != null ? bar.mfcMarginPct : 5,
    lengthPx: rect ? rect.width * Math.abs(bar.scaleX || 1) : 0
  };
}

/** Where a bar of the given size goes in a corner of an image's on-canvas bounds. */
export function scaleBarCornerPosition(b, barW, barH, corner, marginPct) {
  const mx = b.width * (marginPct != null ? marginPct : 5) / 100;
  const my = b.height * (marginPct != null ? marginPct : 5) / 100;
  switch (corner) {
    case 'bottom-left': return { left: b.left + mx, top: b.top + b.height - barH - my };
    case 'top-right': return { left: b.left + b.width - barW - mx, top: b.top + my };
    case 'top-left': return { left: b.left + mx, top: b.top + my };
    default: return { left: b.left + b.width - barW - mx, top: b.top + b.height - barH - my }; // bottom-right
  }
}

/**
 * Place a scale bar directly at a corner of a reference image, offset by a % margin
 * of that image's displayed size, and "attach" it: whenever the image moves or is
 * resized, the bar is automatically repositioned and rescaled to stay calibrated.
 */
export function placeScaleBarAtCorner(corner, marginPct) {
  const refId = document.getElementById('sb-ref-image').value;
  const entry = registry[refId];
  const refObj = canvas.getObjects().find(o => o.mfcId === refId);
  const form = readScaleBarFormValues(), { lengthUm, thickness, color, showLabel } = form;

  if (!refObj || !entry || !entry.rawImage.voxelSizeUm) {
    MFC_UI.toast('No voxel size calibration found for that image — cannot compute scale bar length.', { kind: 'warning' });
    return;
  }
  clearScaleBarPreview();
  const onScreenPxLen = computeScaleBarPxLength(refObj, entry, lengthUm);
  const g = buildScaleBarGroup(onScreenPxLen, thickness, color, showLabel, lengthUm, undefined, labelStyle(form));
  g.mfcAttachedTo = refObj.mfcId;
  g.mfcCorner = corner;
  g.mfcMarginPct = marginPct;
  g.mfcLengthUm = lengthUm;
  canvas.add(g);
  repositionAttachedScaleBars(refObj);
  canvas.setActiveObject(g);
  canvas.requestRenderAll();
  pushHistory();
}

/** Add scale bars to every selected image at once, using the current form settings for each. */
export function placeScaleBarOnSelectedImages(corner, marginPct) {
  const imgs = canvas.getActiveObjects().filter(o => o.mfcType === 'mfcImage');
  if (imgs.length < 2) {
    MFC_UI.toast('Select 2 or more images first to batch-apply a scale bar.');
    return;
  }
  // Release the transient selection so image coordinates become document coordinates
  // before bars are created and attached.
  canvas.discardActiveObject();
  clearScaleBarPreview();
  const form = readScaleBarFormValues(), { lengthUm, thickness, color, showLabel } = form;
  const refSelectEl = document.getElementById('sb-ref-image');
  const created = [];
  let skipped = 0;

  imgs.forEach((refObj) => {
    const entry = registry[refObj.mfcId];
    if (!entry || !entry.rawImage.voxelSizeUm) { skipped++; return; }
    const onScreenPxLen = computeScaleBarPxLength(refObj, entry, lengthUm);
    const g = buildScaleBarGroup(onScreenPxLen, thickness, color, showLabel, lengthUm, undefined, labelStyle(form));
    g.mfcAttachedTo = refObj.mfcId;
    g.mfcLengthUm = lengthUm;
    if (corner) { g.mfcCorner = corner; g.mfcMarginPct = marginPct; }
    canvas.add(g);
    if (corner) repositionAttachedScaleBars(refObj);
    created.push(g);
  });

  if (created.length) {
    canvas.setActiveObject(new fabric.ActiveSelection(created, { canvas }));
    canvas.requestRenderAll();
    pushHistory();
    refSelectEl.value = imgs[imgs.length - 1].mfcId;
  }
  if (skipped) {
    MFC_UI.toast(`Added ${created.length} scale bar(s) — skipped ${skipped} image(s) without voxel-size calibration.`, { kind: 'warning' });
  } else {
    MFC_UI.toast(`Added scale bars to ${created.length} image(s).`);
  }
}

// ---- scale bar preview: while the Scale bar tool is active, the bar that the buttons
// would add is drawn on the target image(s) — never selectable, saved or exported. ----
export let scaleBarPreviews = [];
export function clearScaleBarPreview() {
  if (!scaleBarPreviews.length) return;
  scaleBarPreviews.forEach(o => canvas.remove(o));
  scaleBarPreviews = [];
  canvas.requestRenderAll();
}
/** Images the placement buttons would use: every selected image (2+), else the reference image. */
export function scaleBarPreviewTargets() {
  if (selectedObjects(o => o.mfcType === 'scalebar').length) return [];
  const imgs = selectedObjects(o => o.mfcType === 'mfcImage');
  if (imgs.length >= 2) return imgs;
  const ref = canvas.getObjects().find(o => o.mfcId === document.getElementById('sb-ref-image').value);
  return ref ? [ref] : [];
}
export function refreshScaleBarPreview() {
  clearScaleBarPreview();
  const status = document.getElementById('sb-preview-status');
  if (!documentOpen || currentTool !== 'scalebar') { if (status) status.textContent = ''; return; }
  const form = readScaleBarFormValues();
  const targets = scaleBarPreviewTargets();
  let shown = 0, uncalibrated = 0, firstPx = null;
  targets.forEach(img => {
    const entry = registry[img.mfcId];
    if (!entry || !entry.rawImage.voxelSizeUm) { uncalibrated++; return; }
    // Inside a multi-selection an image's own scale is relative to the selection.
    const scale = fabric.util.qrDecompose(img.calcTransformMatrix()).scaleX;
    const px = form.lengthUm / shownPixelSizeUm(entry.rawImage) * entry.workingScale * scale;
    const g = buildScaleBarGroup(px, form.thickness, form.color, form.showLabel, form.lengthUm, null, labelStyle(form));
    delete g.mfcId; delete g.mfcType;
    g.set({ selectable: false, evented: false, excludeFromExport: true, objectCaching: false, opacity: 0.85 });
    g.mfcIsPreview = true;
    const pos = scaleBarCornerPosition(canvasBounds(img), g.getScaledWidth(), g.getScaledHeight(), form.corner, form.marginPct);
    g.set(pos); g.setCoords();
    const frame = new fabric.Rect({ left: pos.left - 4, top: pos.top - 4, width: g.getScaledWidth() + 8, height: g.getScaledHeight() + 8,
      fill: 'transparent', stroke: '#5b8cff', strokeWidth: 1.5 / zoomLevel, strokeDashArray: [5 / zoomLevel, 4 / zoomLevel],
      selectable: false, evented: false, excludeFromExport: true, objectCaching: false });
    frame.mfcIsPreview = true;
    canvas.add(frame); canvas.add(g);
    scaleBarPreviews.push(frame, g);
    shown++; if (firstPx == null) firstPx = px;
  });
  if (status) {
    if (!targets.length) status.textContent = selectedObjects(o => o.mfcType === 'scalebar').length ? '' : 'Choose a reference image (or select images) to preview the scale bar.';
    else if (!shown) status.textContent = 'Preview unavailable: the image has no pixel size. Enter one in the Channels panel.';
    else status.textContent = `Preview (dashed frame): ${form.lengthUm} µm = ${Math.round(firstPx * 10) / 10} px on the page` +
      (shown > 1 ? `, on ${shown} images` : '') + (uncalibrated ? ` — ${uncalibrated} image(s) without pixel size skipped` : '') + '. Nothing is added until you click a button.';
  }
  canvas.requestRenderAll();
}

// ---- selected scale bars: the panel's "Selected scale bar" section shows their settings and edits them. It has
// its own fields (sbs-*), so selecting or editing a bar never changes the next bar's settings (sb-*, P5-T9). ----
export function selectedScaleBars() { return selectedObjects(o => o.mfcType === 'scalebar'); }
export function refreshScaleBarPanel() {
  const panel = document.getElementById('panel-scalebar');
  if (!panel) return;
  const bars = selectedScaleBars();
  panel.classList.toggle('hidden', !(bars.length || currentTool === 'scalebar'));
  const info = document.getElementById('sb-selected-info');
  info.classList.toggle('hidden', !bars.length);
  // The next bar's section (reference image, settings, placement) belongs to the Scale bar tool.
  document.getElementById('sb-next').classList.toggle('hidden', currentTool !== 'scalebar');
  if (!bars.length) return;
  const all = bars.map(scaleBarProps), p = all[0];
  const setValue = (id, value) => { const el = document.getElementById(id); if (document.activeElement !== el) el.value = value; };
  if (p.lengthUm != null) setValue('sbs-length', p.lengthUm);
  setValue('sbs-thickness', Math.round(p.thickness * 100) / 100);
  setValue('sbs-color', toHexColor(p.color) || '#ffffff');
  document.getElementById('sbs-showlabel').checked = p.showLabel;
  // The label's size and gap: the first labelled bar's; without any label, the style a label ticked on would take.
  const labelled = all.find(q => q.showLabel);
  if (labelled) {
    setValue('sbs-label-size', Math.round(labelled.labelSize * 100) / 100);
    setValue('sbs-label-gap', Math.round(labelled.labelGap * 100) / 100);
  }
  for (const id of ['sbs-label-size', 'sbs-label-gap']) {
    const el = document.getElementById(id);
    el.disabled = !labelled;
    if (labelled) el.removeAttribute('title'); else el.title = 'No label: tick Show label to add one with this style';
  }
  if (p.corner) setValue('sbs-corner', p.corner);
  setValue('sbs-margin', p.marginPct);
  const lines = bars.slice(0, 4).map(bar => {
    const q = scaleBarProps(bar), img = canvas.getObjects().find(o => o.mfcId === bar.mfcAttachedTo);
    const entry = img && registry[img.mfcId], voxel = entry && shownPixelSizeUm(entry.rawImage);
    const parts = [q.lengthUm != null ? `<strong>${q.lengthUm} µm</strong>` : '<strong>length not recorded</strong>'];
    if (img) parts.push('on ' + escapeHtml(img.mfcFileName || 'image'));
    if (voxel) parts.push(`pixel size ${Math.round(voxel * 10000) / 10000} µm/px`);
    if (q.lengthUm != null && voxel) parts.push(`${Math.round(q.lengthUm / voxel * 10) / 10} image px`);
    parts.push(`${Math.round(q.lengthPx * 10) / 10} px on the page`);
    parts.push(q.corner ? q.corner.replace('-', ' ') + ' corner' : 'free position');
    return parts.join(' · ');
  });
  if (bars.length > 4) lines.push(`… and ${bars.length - 4} more`);
  info.querySelector('.sb-info-text').innerHTML = (bars.length > 1 ? `${bars.length} scale bars selected — edits apply to all:<br>` : '') + lines.join('<br>');
}
export function escapeHtml(text) { return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

/** Rebuilds a bar with new settings in place (same id, links, locks and stacking position), recalibrated against its image. */
export function rebuildScaleBar(bar, p) {
  const img = canvas.getObjects().find(o => o.mfcId === bar.mfcAttachedTo), entry = img && registry[img.mfcId];
  const old = scaleBarProps(bar), oldBox = bar.getBoundingRect(true, true);
  const px = img && entry && entry.rawImage.voxelSizeUm ? computeScaleBarPxLength(img, entry, p.lengthUm)
    : (old.lengthUm > 0 ? old.lengthPx * p.lengthUm / old.lengthUm : old.lengthPx);
  const g = buildScaleBarGroup(px, p.thickness, p.color, p.showLabel, p.lengthUm, bar.mfcId, labelStyle(p));
  for (const key of ['mfcAttachedTo', 'mfcLocked', 'mfcPositionLocked']) if (bar[key] != null) g[key] = bar[key];
  g.mfcLengthUm = p.lengthUm;
  if (p.corner) { g.mfcCorner = p.corner; g.mfcMarginPct = p.marginPct; }
  g.set({ visible: bar.visible, opacity: bar.opacity, angle: bar.angle || 0 });
  // A free bar keeps its bar line where it was; a corner bar is placed below.
  g.set({ left: oldBox.left, top: oldBox.top + oldBox.height - g.getScaledHeight() });
  const index = canvas.getObjects().indexOf(bar);
  canvas.remove(bar);
  canvas.insertAt(g, index);
  applyLockState(g);
  g.setCoords();
  if (p.corner && img) repositionAttachedScaleBars(img);
  return g;
}

/** Applies one changed field of the "Selected scale bar" section (length, thickness, color, label, labelSize, labelGap,
 * corner, margin) to every selected bar, as one History step. Returns false when no bar is selected. */
export function applyScaleBarFieldToSelection(field) {
  const bars = selectedScaleBars();
  if (!bars.length) return false;
  const form = readScaleBarFormValues('sbs');
  const others = canvas.getActiveObjects().filter(o => !bars.includes(o));
  canvas.discardActiveObject();
  const rebuilt = bars.map(bar => {
    const p = scaleBarProps(bar);
    if (field === 'length') p.lengthUm = form.lengthUm;
    if (p.lengthUm == null) p.lengthUm = form.lengthUm;
    if (field === 'thickness') p.thickness = form.thickness;
    if (field === 'color') p.color = form.color;
    if (field === 'label') p.showLabel = form.showLabel;
    // A label added now takes the section's style; one already there keeps its own unless that field changed.
    if (p.labelSize == null || field === 'labelSize') p.labelSize = form.labelSize;
    if (p.labelGap == null || field === 'labelGap') p.labelGap = form.labelGap;
    if (field === 'corner') p.corner = form.corner;
    if (field === 'margin') { p.marginPct = form.marginPct; if (!p.corner) p.corner = form.corner; }
    return rebuildScaleBar(bar, p);
  });
  const reselect = [...rebuilt, ...others];
  canvas.setActiveObject(reselect.length === 1 ? reselect[0] : new fabric.ActiveSelection(reselect, { canvas }));
  canvas.requestRenderAll();
  pushHistory();
  refreshScaleBarPanel();
  refreshSelectionBar();
  return true;
}

/** A Scale bar panel field changed. In the "Selected scale bar" section (`section` 'selected'), a committed change edits
 * the selected bars; in the next bar's section, it updates the preview of the bar the buttons would add. */
export function onScaleBarFieldChanged(field, committed, section = 'next') {
  if (section === 'selected') { if (committed) applyScaleBarFieldToSelection(field); return; }
  refreshScaleBarPreview();
}

/**
 * Recompute a single scale bar's physical length from scratch against its reference
 * image's *current* scale (rather than nudging it relative to the previous size), so it
 * never drifts. Resizes the bar rect directly (not the group's own scaleX/scaleY), so
 * line thickness and label size stay constant while only the bar's length changes —
 * exactly like a real scale bar should behave as the image is zoomed in figure layout.
 */
export function recalibrateScaleBar(bar) {
  if (!bar.mfcAttachedTo || bar.mfcLengthUm == null) return;
  const entry = registry[bar.mfcAttachedTo];
  const refObj = canvas.getObjects().find(o => o.mfcId === bar.mfcAttachedTo);
  if (!entry || !refObj || !entry.rawImage.voxelSizeUm) return;

  const targetPxLen = computeScaleBarPxLength(refObj, entry, bar.mfcLengthUm);
  const rectChild = bar._objects && bar._objects[0];
  if (!rectChild) return;
  const groupScaleX = bar.scaleX || 1;
  const desiredLocalWidth = targetPxLen / groupScaleX;
  if (Math.abs(rectChild.width - desiredLocalWidth) > 0.01) {
    rectChild.set({ width: desiredLocalWidth });
    bar.addWithUpdate(); // recompute the group's own bounding box from its (now resized) children
    bar.setCoords();
  }
}

/** Recalibrate (length) and reposition (if corner-attached) every scale bar linked to imgObj. Call whenever imgObj's scale/size changes. */
export function updateScaleBarsForImage(imgObj) {
  if (!imgObj || imgObj.mfcType !== 'mfcImage') return;
  const bars = canvas.getObjects().filter(o => o.mfcType === 'scalebar' && o.mfcAttachedTo === imgObj.mfcId);
  if (!bars.length) return;
  bars.forEach(recalibrateScaleBar);
  repositionAttachedScaleBars(imgObj);
  canvas.requestRenderAll();
}

/** Re-position every CORNER-attached scale bar linked to imgObj (freely-placed bars are only recalibrated in length, never moved — see updateScaleBarsForImage). */
export function repositionAttachedScaleBars(imgObj) {
  if (!imgObj || imgObj.mfcType !== 'mfcImage') return;
  const bars = canvas.getObjects().filter(o => o.mfcType === 'scalebar' && o.mfcAttachedTo === imgObj.mfcId && o.mfcCorner);
  if (!bars.length) return;
  const b = canvasBounds(imgObj);
  bars.forEach(bar => {
    if (bar.group && bar.group.type === 'activeSelection') return;
    bar.set(scaleBarCornerPosition(b, bar.getScaledWidth(), bar.getScaledHeight(), bar.mfcCorner, bar.mfcMarginPct));
    bar.setCoords();
  });
  canvas.requestRenderAll();
}

// ---- tool interface (used by tools/tool-switch.js) ----
/** Leaving the Scale bar tool needs nothing here: refreshPanel removes the preview once another tool is active. */
function deactivateScaleBarTool() {}
/** The Scale bar panel and the preview of the bar the buttons would add. */
function refreshScaleBarTool() {
  refreshScaleBarPanel();
  refreshScaleBarPreview();
}
export { refreshScaleBarRefList as activate, deactivateScaleBarTool as deactivate, refreshScaleBarTool as refreshPanel };
