/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The first run (P4-T3): what the empty workspace offers before any figure is open.
   - Image files dropped on it (or chosen with File ▸ Import… with no figure open) make a new figure whose page
     fits them: the images keep their size and are laid out in a grid, with a margin around.
   - Open sample figure: the bundled sample image (assets/sample/, made by scripts/make-sample.mjs) as a quick
     figure with a scale bar, on a page that fits it.
   - Recent projects (js/ui/recent.js) and the tour (js/ui/tour.js).
   js/main.js hands over files that arrive with no figure open by the page event mfc:files-without-document. */

import { canvas, takeId } from '../core/state.js';
import { applyDocProps, closeDocument } from '../core/pages.js';
import { resetHistory } from '../core/history.js';
import { zoomToPage } from '../core/zoom.js';
import { importFiles } from '../image/import.js';
import { quickFigure } from '../image/montage.js';
import { placeScaleBarAtCorner, refreshScaleBarRefList } from '../tools/scalebar.js';
import { attachTextListeners } from '../tools/text.js';
import { refreshLayersPanel } from './layers.js';
import { renderRecent, recentSupported } from './recent.js';
import { refreshTourInvite, setTourDone, startTour, tourOpen } from './tour.js';

export const SAMPLE_URL = 'assets/sample/fluoforge-sample-cells.tif';
const DPI = 300, CM = DPI / 2.54;
export const FIT_MARGIN_CM = 0.5, FIT_GAP_CM = 0.2;

const isPanel = o => o.mfcType === 'mfcImage' || o.mfcType === 'mfcVector';
let busy = false;

/** The page in cm for a content size in pixels (at 300 dpi), rounded up to 0.01 cm so nothing is cut. */
const toCm = px => Math.ceil((px / CM) * 100) / 100;

/** Sets the page to `width` × `height` px (one page, 300 dpi, in cm), keeping the figure's name. */
function fitPage(width, height) {
  applyDocProps({ ...MFC.getDocProps(), width: toCm(width), height: toCm(height), unit: 'cm', dpi: DPI, pages: 1 });
}

/** Lays the panels out in a grid at their own size (one row up to three, then about square), from the
 *  margin, and returns the size of the page that fits them: { width, height } in pixels. */
export function layoutPanels(panels, margin = FIT_MARGIN_CM * CM, gap = FIT_GAP_CM * CM) {
  const columns = panels.length <= 3 ? panels.length : Math.ceil(Math.sqrt(panels.length)), rows = Math.ceil(panels.length / columns);
  const size = panels.map(p => { const b = p.getBoundingRect(true, true); return { w: b.width, h: b.height, dx: p.left - b.left, dy: p.top - b.top }; });
  const colW = Array.from({ length: columns }, (_, c) => Math.max(...size.filter((_, i) => i % columns === c).map(s => s.w)));
  const rowH = Array.from({ length: rows }, (_, r) => Math.max(...size.filter((_, i) => Math.floor(i / columns) === r).map(s => s.h)));
  const at = (list, n) => list.slice(0, n).reduce((sum, v) => sum + v + gap, margin);
  panels.forEach((p, i) => {
    p.set({ left: at(colW, i % columns) + size[i].dx, top: at(rowH, Math.floor(i / columns)) + size[i].dy });
    p.setCoords();
  });
  return { width: at(colW, columns) - gap + margin, height: at(rowH, rows) - gap + margin };
}

function baseName(file) { return String(file.name || 'image').replace(/\.[^.]+$/, '') || 'image'; }

/** After the figure is built: its first History step is the finished figure, shown whole. */
function finish(statusText) {
  canvas.discardActiveObject();
  canvas.requestRenderAll();
  refreshLayersPanel();
  refreshScaleBarRefList();
  resetHistory();
  zoomToPage(0);
  MFC_PROJECT.status(statusText);
  MFC_UI.refreshDocTitle();
}

/** With no figure open: a new figure from image or plot files, its page sized to fit them. */
export async function newFigureFromFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length || busy || MFC.hasDocument) return false;
  busy = true;
  try {
    const name = files.length > 1 ? `${baseName(files[0])} and ${files.length - 1} more` : baseName(files[0]);
    await MFC_PROJECT.createProject({ name, width: 21, height: 14.8, unit: 'cm', dpi: DPI, pages: 1 });
    await importFiles(files);
    const panels = canvas.getObjects().filter(isPanel);
    if (!panels.length) {
      // Nothing could be read (each file's error was shown): back to the empty workspace.
      closeDocument();
      MFC_PROJECT.status('Not saved yet');
      return false;
    }
    canvas.discardActiveObject();
    const page = layoutPanels(panels);
    fitPage(page.width, page.height);
    finish(`New figure from ${files.length} file${files.length > 1 ? 's' : ''}, not saved yet`);
    canvas.setActiveObject(panels[0]); // its Channels panel is the next thing to look at
    canvas.requestRenderAll();
    return true;
  } catch (error) {
    MFC_ERRORS.report(error, { title: 'Could not make a figure from these files' });
    return false;
  } finally { busy = false; }
}

/** The sample figure: the bundled three-channel image as a quick figure (each channel and the merge) with a
 *  scale bar on the merge and a caption, on a page that fits. A new, unsaved figure like any other. */
export async function openSampleFigure() {
  if (busy) return false;
  return MFC_PROJECT.replaceFigure('opening the sample figure', openSample); // unsaved changes: Save, Don't save or Cancel
}
async function openSample() {
  if (busy) return false;
  busy = true;
  const form = ['sb-length', 'sb-color', 'sb-showlabel'].map(id => document.getElementById(id)), saved = form.map(f => f && (f.type === 'checkbox' ? f.checked : f.value));
  try {
    const response = await fetch(new URL(SAMPLE_URL, document.baseURI));
    if (!response.ok) throw new Error(`The sample image could not be read (${response.status}). Is ${SAMPLE_URL} on the server?`);
    const file = new File([await response.blob()], 'fluoforge-sample-cells.tif', { type: 'image/tiff' });
    await MFC_PROJECT.createProject({ name: 'Sample figure', width: 18, height: 8, unit: 'cm', dpi: DPI, pages: 1 });
    await importFiles([file]);
    const image = canvas.getObjects().find(o => o.mfcType === 'mfcImage');
    if (!image) { closeDocument(); MFC_PROJECT.status('Not saved yet'); return false; }
    // Four panels (the three channels and the merge) at the image's own size, 300 dpi (larger would print
    // below 300 dpi, which the figure check flags): 3.25 cm each, a page about 14.6 cm wide.
    const margin = FIT_MARGIN_CM * CM, gap = 0.1 * CM, w = image.getScaledWidth();
    fitPage(2 * margin + 4 * w + 3 * gap, 8 * CM);
    image.set({ left: margin, top: margin }); image.setCoords();
    quickFigure([image], { channels: [0, 1, 2], merges: [[0, 1, 2]], grey: false, mergeFirst: false, gapMm: 1 });
    // The column headers sit above the panels: everything moves down so they are inside the margin too.
    const row = canvas.getObjects().filter(o => o.mfcMontageGroup);
    const shift = margin - Math.min(...row.map(o => o.getBoundingRect(true, true).top));
    if (shift > 0) row.forEach(o => { o.set({ top: o.top + shift }); o.setCoords(); });
    const merge = row.find(o => o.mfcType === 'mfcImage' && o.mfcMontageChannel === -1) || image;
    // A scale bar on the merge, without its own label: the caption below says its length, in a print size
    // the figure check accepts.
    refreshScaleBarRefList();
    document.getElementById('sb-ref-image').value = merge.mfcId;
    form[0].value = '20'; form[1].value = '#ffffff'; form[2].checked = false;
    placeScaleBarAtCorner('bottom-right', 5);
    const panelsBottom = Math.max(...row.map(o => { const b = o.getBoundingRect(true, true); return b.top + b.height; }));
    const caption = new fabric.Textbox('Scale bar: 20 µm. A synthetic sample image made by FluoForge: nuclei (blue), actin (green) and spots (magenta).',
      { left: margin, top: panelsBottom + 0.2 * CM, width: MFC.docPropsToPixels(MFC.getDocProps()).width - 2 * margin,
        fontFamily: 'Liberation Sans', fontSize: Math.round((7 / 72) * DPI), fill: '#000000' });
    Object.assign(caption, { mfcId: 'txt' + takeId(), mfcType: 'text' });
    attachTextListeners(caption);
    canvas.add(caption);
    // The page's height: the content and the same margin below it.
    const b = caption.getBoundingRect(true, true);
    fitPage(MFC.docPropsToPixels(MFC.getDocProps()).width, b.top + b.height + margin);
    finish('Sample figure, not saved yet');
    return true;
  } catch (error) {
    MFC_ERRORS.report(error, { title: 'Could not open the sample figure' });
    return false;
  } finally {
    form.forEach((f, i) => { if (f) f[f.type === 'checkbox' ? 'checked' : 'value'] = saved[i]; }); // the Scale bar panel as it was
    busy = false;
  }
}

/** The tour, on a figure: with none open, the sample figure first, so the tool rail, the Channels panel and the
 *  Export menu it points at are there to try. Returns the tour's card. */
export async function startTourOnFigure() {
  if (!MFC.hasDocument && !tourOpen() && !(await openSampleFigure())) return null;
  return startTour();
}

// ---- The empty screen ----
document.addEventListener('mfc:files-without-document', event => newFigureFromFiles(event.detail));
function install() {
  document.getElementById('empty-open-sample')?.addEventListener('click', () => openSampleFigure());
  document.getElementById('tour-start')?.addEventListener('click', () => startTourOnFigure());
  document.getElementById('tour-dismiss')?.addEventListener('click', () => { setTourDone(); document.getElementById('empty-create-document')?.focus(); });
  refreshTourInvite();
  const recent = document.getElementById('recent-projects');
  if (recent && !recentSupported()) recent.hidden = true;
  renderRecent();
  // What a drop does, said while dragging.
  const hint = document.getElementById('drop-hint');
  document.getElementById('canvas-wrap')?.addEventListener('dragenter', () => {
    if (hint) hint.textContent = MFC.hasDocument ? 'Drop image file(s) here (TIFF, JPEG, PNG, BMP)' : 'Drop image files to start a figure that fits them';
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install); else install();
