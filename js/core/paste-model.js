/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Pasting from other software (PI-T16), the pure part: what a paste holds and what it becomes. No DOM here,
   so it runs in Node (tests/paste-model-regression.mjs); js/core/paste-external.js reads the clipboard and acts.

   A paste carries several forms of the same thing (a browser's "Copy image" gives the picture as a file and
   an HTML <img> of it; a page selection gives HTML and plain text). The first usable form, in this order, is
   pasted, so one paste adds one panel:
     1. FluoForge's own copy: the plain text is the marker its copy left (FluoForge objects are pasted as before);
     2. files: images (PNG, JPEG, BMP, GIF, WebP, TIFF) and plots (SVG, PDF, EPS, EMF, WMF), imported as Import
        Image would import them;
     3. SVG text (image/svg+xml, or plain text from a text editor or Inkscape);
     4. an <svg> element in HTML (a plot copied from a web page);
     5. an image embedded in HTML as a data: URL;
     then, when none of these is there: a link to a web image or a file FluoForge cannot import is explained
     (it was the last thing copied); anything else (plain text) leaves FluoForge's own copy to paste, as before.
   A link to an image on the web is never fetched: nothing leaves the browser. The user is told to copy the
   image itself instead. */

/** File types a paste can import, by MIME type, with the name a pasted file gets when it has none of its own. */
export const PASTE_TYPES = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/bmp': 'bmp', 'image/gif': 'gif', 'image/webp': 'webp', 'image/tiff': 'tif',
  'image/svg+xml': 'svg', 'application/pdf': 'pdf', 'application/postscript': 'eps', 'image/eps': 'eps', 'image/x-eps': 'eps',
  'image/emf': 'emf', 'image/x-emf': 'emf', 'image/wmf': 'wmf', 'image/x-wmf': 'wmf', 'application/x-msmetafile': 'emf'
};
const EXTENSIONS = /\.(png|jpe?g|bmp|gif|webp|tiff?|svgz?|pdf|eps|epsf|epsi|emf|emz|wmf|wmz)$/i;
const PLOT_EXTENSIONS = new Set(['svg', 'svgz', 'pdf', 'eps', 'epsf', 'epsi', 'emf', 'emz', 'wmf', 'wmz']);

/** Whether a pasted file can be imported: by its MIME type or the extension of its name. */
export const isPastable = file => !!file && (!!PASTE_TYPES[(file.type || '').toLowerCase()] || EXTENSIONS.test(file.name || ''));

/** Whether a file is a plot (it becomes a vector panel) rather than an image. */
export function isPlot(file) {
  const ext = ((file.name || '').match(/\.([a-z]+)$/i) || [])[1];
  return PLOT_EXTENSIONS.has((ext || PASTE_TYPES[(file.type || '').toLowerCase()] || '').toLowerCase());
}

/**
 * The name a pasted file is imported under. A file with its own name keeps it (a file copied in a file manager);
 * the generic names browsers give clipboard pictures ("image.png", none) become "Pasted image.png" or
 * "Pasted plot.svg", with an extension from the MIME type so it is imported as what it is.
 */
export function pastedName(file) {
  const name = String((file && file.name) || '').trim(), type = ((file && file.type) || '').toLowerCase();
  if (name && EXTENSIONS.test(name) && !/^image\.(png|jpe?g|gif|bmp|webp|tiff?)$/i.test(name)) return name;
  const ext = PASTE_TYPES[type] || ((name.match(/\.([a-z0-9]+)$/i) || [])[1] || 'png').toLowerCase();
  return (PLOT_EXTENSIONS.has(ext) ? 'Pasted plot.' : 'Pasted image.') + ext;
}

/** Whether a text is an SVG document: an <svg> root, maybe after an XML declaration, comments and a doctype. */
export function looksLikeSVG(text) {
  if (typeof text !== 'string') return false;
  const head = text.replace(/^﻿/, '').replace(/^\s*(<\?xml[\s\S]*?\?>\s*)?(<!--[\s\S]*?-->\s*|<!DOCTYPE[^>]*>\s*)*/i, '');
  return /^<svg[\s>]/i.test(head) && /<\/svg\s*>\s*$/i.test(text.trim());
}

/** Whether HTML holds an <svg> element (a plot drawn in a web page). */
export const htmlHasSVG = html => typeof html === 'string' && /<svg[\s>]/i.test(html) && /<\/svg\s*>/i.test(html);

/** The src values of the <img> elements of HTML, in order. */
export function htmlImageSources(html) {
  if (typeof html !== 'string') return [];
  const out = [];
  for (const m of html.matchAll(/<img\b[^>]*?\ssrc\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi)) out.push((m[2] ?? m[3] ?? m[4] ?? '').replace(/&amp;/g, '&').trim());
  return out;
}

/** A data: URL of an image as { type, bytes } (base64 or percent-encoded), or null. */
export function dataURLImage(url) {
  const m = /^data:(image\/[a-z0-9.+-]+)((?:;[^,;]*)*?)(;base64)?,(.*)$/is.exec(String(url || '').trim());
  if (!m) return null;
  const type = m[1].toLowerCase(), payload = m[4];
  let binary;
  try { binary = m[3] ? atob(payload.replace(/\s+/g, '')) : decodeURIComponent(payload); } catch (e) { return null; }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i) & 0xff;
  return { type, bytes };
}

/** Whether a text is a link to something on the web (http, https, or protocol-relative). */
export const isWebLink = text => typeof text === 'string' && /^(https?:)?\/\/\S+$/i.test(text.trim());

/**
 * What a paste holds. `clip` describes it: { files: [{ name, type }], data: { 'text/plain': …, 'text/html': …,
 * 'image/svg+xml': … } }; `marker` is the text FluoForge's own last copy left on the clipboard (null when none);
 * `internal` whether FluoForge has objects copied. Returns one of:
 *   { kind: 'internal' }                         FluoForge's own copy
 *   { kind: 'files', files: [index…] }           those files (indexes into clip.files)
 *   { kind: 'svg', text, from: 'svg' | 'text' | 'html' }   an SVG plot (from HTML: the page's markup, to extract)
 *   { kind: 'data-image', url }                  an image embedded in HTML as a data: URL
 *   { kind: 'web-image', url }                   only a link to an image on the web: not fetched
 *   { kind: 'unusable', files: [names] }         only files FluoForge cannot import
 *   { kind: 'none' }                             nothing to paste
 */
export function pasteChoice(clip, marker = null, internal = false) {
  const files = (clip && clip.files) || [], data = (clip && clip.data) || {};
  const text = typeof data['text/plain'] === 'string' ? data['text/plain'] : '', html = typeof data['text/html'] === 'string' ? data['text/html'] : '';
  if (marker && text === marker && internal) return { kind: 'internal' };
  const usable = files.map((f, i) => (isPastable(f) ? i : -1)).filter(i => i >= 0);
  if (usable.length) return { kind: 'files', files: usable };
  if (typeof data['image/svg+xml'] === 'string' && looksLikeSVG(data['image/svg+xml'])) return { kind: 'svg', text: data['image/svg+xml'], from: 'svg' };
  if (looksLikeSVG(text)) return { kind: 'svg', text: text.trim(), from: 'text' };
  if (htmlHasSVG(html)) return { kind: 'svg', text: html, from: 'html' };
  const sources = htmlImageSources(html), embedded = sources.find(s => /^data:image\//i.test(s));
  if (embedded) return { kind: 'data-image', url: embedded };
  const linked = sources.find(isWebLink) || (isWebLink(text) && /\.(png|jpe?g|gif|webp|svg|bmp|tiff?)(\?\S*)?$/i.test(text.trim()) ? text.trim() : null);
  if (linked) return { kind: 'web-image', url: linked };
  if (files.length) return { kind: 'unusable', files: files.map(f => f.name || f.type || 'a file') };
  if (internal) return { kind: 'internal' };
  return { kind: 'none' };
}
