/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Pasting from other software (PI-T16): Ctrl+V (Cmd+V) adds what another application copied.
   - A screenshot or a copied picture (PNG, JPEG…) becomes an image panel; SVG text (a text editor, Inkscape)
     or a plot copied from a web page becomes a vector panel, with the checks of P3-T10; files copied in a file
     manager (TIFF, PDF, EPS, EMF, WMF…) are imported as Import Image imports them. One paste, one History step.
   - The browser's own paste event is read: no clipboard permission is asked, and only what the user pasted is
     seen. Nothing is fetched: a link to a web image is explained, not downloaded.
   - FluoForge's own copies still paste as before. Its copy writes a marker as the system clipboard's text, so
     a paste can tell whether the last thing copied was FluoForge objects or something from another application.
   What a paste holds is decided in js/core/paste-model.js. */

import { canvas } from './state.js';
import { clipboardObj, pasteSelection } from './clipboard.js';
import { importFiles } from '../image/import.js';
import * as P from './paste-model.js';

let marker = null;    // the text FluoForge's last copy left on the system clipboard
let copies = 0;
let fallback = null;  // Ctrl+V's own paste, if the browser sends no paste event

/** Typing in a field, a dialog open, or no figure: the clipboard is not FluoForge's to handle. */
function elsewhere() {
  const el = document.activeElement;
  return !MFC.hasDocument || !!document.querySelector('.modal-backdrop') ||
    !!(el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable));
}

/** The copy event after Ctrl+C: FluoForge objects copied leave a marker as the clipboard's text. */
function onCopy(event) {
  if (elsewhere() || !event.clipboardData) return;
  const selection = window.getSelection && window.getSelection();
  if (selection && !selection.isCollapsed && String(selection).trim()) return; // text selected in the page: the browser copies it
  if (!canvas.getActiveObjects().length || !clipboardObj) return;
  const n = clipboardObj.length;
  marker = `FluoForge: ${n} object${n === 1 ? '' : 's'} copied, to paste in FluoForge (copy ${++copies})`;
  event.clipboardData.setData('text/plain', marker);
  event.preventDefault();
}

/** What the paste event carries, for paste-model.js. */
function describe(data) {
  const files = [...(data.files || [])];
  const out = {};
  for (const type of ['text/plain', 'text/html', 'image/svg+xml']) {
    try { const value = data.getData(type); if (value) out[type] = value; } catch (e) { /* a type the browser does not give */ }
  }
  return { files, clip: { files: files.map(f => ({ name: f.name, type: f.type })), data: out } };
}

/** The first <svg> of HTML copied from a web page, as an SVG document. */
function svgFromHTML(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html'), svg = doc.querySelector('svg');
  if (!svg) throw new Error('The copied page part holds no complete SVG plot.');
  return new XMLSerializer().serializeToString(svg);
}

const named = file => new File([file], P.pastedName(file), { type: file.type || '' });

/** Pastes what the clipboard holds. Returns what it did (the choice of paste-model.js). */
export async function pasteFromClipboard(data) {
  const { files, clip } = describe(data);
  const choice = P.pasteChoice(clip, marker, !!clipboardObj);
  const before = canvas.getObjects().length;
  const added = what => { if (canvas.getObjects().length > before) MFC_UI.toast(`Pasted ${what}.`); };
  if (choice.kind === 'internal') await pasteSelection();
  else if (choice.kind === 'files') {
    const list = choice.files.map(i => named(files[i]));
    await importFiles(list);
    if (!list.some(P.isPlot)) added(list.length === 1 ? `${list[0].name} as an image panel` : `${list.length} images`); // plots say what they became themselves
  } else if (choice.kind === 'svg') {
    let text = choice.text;
    try { if (choice.from === 'html') text = svgFromHTML(text); }
    catch (error) { MFC_ERRORS.report(error, { title: 'Could not paste the plot' }); return choice; }
    await importFiles([new File([text], 'Pasted plot.svg', { type: 'image/svg+xml' })]);
  } else if (choice.kind === 'data-image') {
    const image = P.dataURLImage(choice.url);
    if (!image) { MFC_UI.toast('The copied picture could not be read. Copy the image itself, then paste again.'); return choice; }
    const file = new File([image.bytes], P.pastedName({ type: image.type }), { type: image.type });
    await importFiles([file]);
    added(`${file.name} as an image panel`);
  } else if (choice.kind === 'web-image') {
    MFC_UI.toast('The clipboard holds a link to an image on the web, not the image. FluoForge does not download it (nothing leaves your browser): ' +
      'right-click the image, choose Copy image, then paste again.');
  } else if (choice.kind === 'unusable') {
    MFC_UI.toast(`FluoForge cannot paste ${choice.files.slice(0, 3).join(', ')}: it pastes images (PNG, JPEG, TIFF…) and plots (SVG, PDF, EPS, EMF, WMF).`);
  } else {
    MFC_UI.toast('Nothing to paste: the clipboard holds no image, plot or copied FluoForge objects.');
  }
  return choice;
}

/** The paste event after Ctrl+V (or Edit ▸ Paste in the browser). */
function onPaste(event) {
  if (elsewhere() || !event.clipboardData) return;
  clearTimeout(fallback); fallback = null;
  event.preventDefault();
  pasteFromClipboard(event.clipboardData).catch(error => MFC_ERRORS.report(error, { title: 'Could not paste' }));
}

/**
 * Ctrl+V (Cmd+V): the browser's paste event that follows does the paste. A browser that sends none (no paste
 * event outside text fields) still pastes FluoForge's own copy, as before. Not while typing in a field or with a
 * dialog open, as the other shortcuts (js/main.js).
 */
function onKey(event) {
  if (!((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'v') || elsewhere()) return;
  clearTimeout(fallback);
  fallback = setTimeout(() => { fallback = null; pasteSelection(); }, 200);
}

export function installPasteExternal() {
  if (document.__ffPasteExternal) return;
  document.__ffPasteExternal = true;
  document.addEventListener('copy', onCopy);
  document.addEventListener('paste', onPaste);
  window.addEventListener('keydown', onKey);
}
