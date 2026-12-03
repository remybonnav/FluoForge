/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Memory used by the figure's images (P4-T5): the total next to the save state in the menu bar, and one image's
   use in Image info. Counted by MFC_TIFF.memoryUse: decoded planes (a stack keeps only the ones it shows, plus a
   small cache), projections, 3D views and the previews drawn on the canvas, each shared array counted once. */

import { canvas, documentOpen, registry } from '../core/state.js';

/** 1536 → "2 KB", 5.25 MB → "5.3 MB", 250 MB → "250 MB", 3 GB → "3.0 GB". */
export function formatMemory(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n >= 2 ** 30) return (n / 2 ** 30).toFixed(1) + ' GB';
  if (n >= 10 * 2 ** 20) return Math.round(n / 2 ** 20) + ' MB';
  if (n >= 2 ** 20) return (n / 2 ** 20).toFixed(1) + ' MB';
  return Math.max(n > 0 ? 1 : 0, Math.round(n / 1024)) + ' KB';
}

/** Every image of the figure as { raw, element } (inside groups too). */
export function figureImages() {
  const items = [];
  const visit = obj => {
    if (!obj) return;
    if (obj.type === 'group' && obj.getObjects) obj.getObjects().forEach(visit);
    const entry = obj.mfcId != null ? registry[obj.mfcId] : null;
    if (entry && entry.rawImage) items.push({ raw: entry.rawImage, element: obj.getElement ? obj.getElement() : null });
  };
  if (canvas) canvas.getObjects().forEach(visit);
  return items;
}

/** The memory used by every image of the figure: { pixels, preview, total, images }. */
export function figureMemory() {
  const items = figureImages();
  return { ...MFC_TIFF.memoryUse(items), images: items.length };
}

/** One image's memory, as the Image info row: "12 MB (8.0 MB of pixel data, 4.0 MB of preview; 3 of 40 pages decoded now)". */
export function imageMemoryText(raw, element) {
  const use = MFC_TIFF.memoryOf(raw, element);
  const pages = use.pageTotal ? `; ${use.pagesKept} of ${use.pageTotal} pages of the file decoded now` : '';
  return `${formatMemory(use.total)} (${formatMemory(use.pixels)} of pixel data, ${formatMemory(use.preview)} of preview${pages})`;
}

let timer = null;
export function refreshMemoryStatus() {
  clearTimeout(timer); timer = null;
  const el = document.getElementById('memory-status');
  if (!el) return;
  if (!documentOpen) { el.textContent = ''; el.title = ''; return; }
  const m = figureMemory();
  el.textContent = `Images: ${formatMemory(m.total)}`;
  el.title = `Memory used by the ${m.images} image${m.images === 1 ? '' : 's'} of the figure: ${formatMemory(m.pixels)} of pixel data ` +
    `(Z stacks and time series decode only the planes shown, plus a small cache) and ${formatMemory(m.preview)} of previews. ` +
    'Image info (right-click an image) shows one image\'s use.';
}
/** Refreshes the total soon (once for many changes). */
export function scheduleMemoryStatus() { if (!timer) timer = setTimeout(refreshMemoryStatus, 300); }

export function installMemoryStatus() {
  MFC_TIFF.onMemoryChange = scheduleMemoryStatus;
  window.addEventListener('mfc:changed', scheduleMemoryStatus);
  if (canvas) { canvas.on('object:added', scheduleMemoryStatus); canvas.on('object:removed', scheduleMemoryStatus); }
  scheduleMemoryStatus();
}
