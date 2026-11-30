// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* PI-T16: what a paste from other software holds (js/core/paste-model.js), in Node:
   - the order of the forms a paste carries (FluoForge's own copy, files, SVG, SVG in HTML, a data: image),
     so one paste adds one panel; a link to a web image is only explained; plain text leaves FluoForge's copy;
   - which files can be pasted and which are plots; the names pasted files get;
   - SVG text recognised (XML declaration, comments, doctype) and not mistaken (HTML, half an SVG);
   - <img> sources and data: URLs read from HTML.
   Run alone: node tests/paste-model-regression.mjs */
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export async function runPasteModelRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const P = await import(pathToFileURL(join(ROOT, 'js/core/paste-model.js')).href);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>';
  const MARK = 'FluoForge: 2 objects copied, to paste in FluoForge (copy 3)';
  const choice = (files, data, marker = MARK, internal = true) => P.pasteChoice({ files, data }, marker, internal);

  // ---- the order of forms ----
  assert('FluoForge\'s own copy (its marker as the text) pastes FluoForge objects', same(choice([], { 'text/plain': MARK }), { kind: 'internal' }));
  assert('A screenshot (a PNG file) pastes the file', same(choice([{ name: 'image.png', type: 'image/png' }], {}), { kind: 'files', files: [0] }));
  assert('A browser\'s Copy image (the picture and an HTML <img> of it) pastes the picture once',
    same(choice([{ name: 'image.png', type: 'image/png' }], { 'text/html': '<img src="https://example.org/plot.png">' }), { kind: 'files', files: [0] }));
  assert('A file wins over FluoForge\'s older copy (the marker is gone: something else was copied since)',
    same(choice([{ name: 'shot.png', type: 'image/png' }], { 'text/plain': 'other text' }), { kind: 'files', files: [0] }));
  assert('Of several files, only those FluoForge can import', same(choice([{ name: 'notes.docx', type: '' }, { name: 'gel.tif', type: 'image/tiff' }, { name: 'plot.pdf', type: '' }], {}), { kind: 'files', files: [1, 2] }));
  assert('SVG given as image/svg+xml', same(choice([], { 'image/svg+xml': SVG, 'text/plain': 'x' }), { kind: 'svg', text: SVG, from: 'svg' }));
  assert('SVG text from a text editor or Inkscape (with an XML declaration, comment and doctype)', (() => {
    const t = `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Created with Inkscape -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x">\n${SVG}\n`;
    const c = choice([], { 'text/plain': t });
    return c.kind === 'svg' && c.from === 'text' && c.text === t.trim();
  })());
  const page = `<meta charset="utf-8"><div class="figure"><h3>Dose response</h3>${SVG}<p>Figure 1</p></div>`;
  assert('A plot copied from a web page (an <svg> in the HTML) pastes as SVG to extract, before the page\'s plain text',
    same(choice([], { 'text/html': page, 'text/plain': 'Dose response Figure 1' }), { kind: 'svg', text: page, from: 'html' }));
  const dataURL = 'data:image/png;base64,iVBORw0KGgo=';
  assert('An image embedded in HTML as a data: URL', same(choice([], { 'text/html': `<p><img alt="x" src="${dataURL}"></p>` }), { kind: 'data-image', url: dataURL }));
  assert('Only a link to a web image: explained, not fetched (and not FluoForge\'s older copy)',
    same(choice([], { 'text/html': '<img src="https://example.org/a.png?x=1&amp;y=2">' }), { kind: 'web-image', url: 'https://example.org/a.png?x=1&y=2' }) &&
    same(choice([], { 'text/plain': 'https://example.org/figure.jpg' }), { kind: 'web-image', url: 'https://example.org/figure.jpg' }));
  assert('Only files FluoForge cannot import: named', same(choice([{ name: 'notes.docx', type: 'application/vnd.openxmlformats' }], {}), { kind: 'unusable', files: ['notes.docx'] }));
  assert('Plain text from elsewhere leaves FluoForge\'s own copy to paste, as before', same(choice([], { 'text/plain': 'some words' }), { kind: 'internal' }));
  assert('Nothing usable and nothing copied in FluoForge: nothing', same(choice([], { 'text/plain': 'some words' }, null, false), { kind: 'none' }) && same(choice([], {}, null, false), { kind: 'none' }));
  assert('The marker without FluoForge objects (another tab\'s copy) is not pasted as objects', same(choice([], { 'text/plain': MARK }, 'other marker', false), { kind: 'none' }));
  assert('A web page link that is not an image is not a web image', same(choice([], { 'text/plain': 'https://example.org/paper' }, null, false), { kind: 'none' }));

  // ---- files: which, plots, names ----
  assert('Images and plots can be pasted, by MIME type or by name', ['image/png', 'image/jpeg', 'image/tiff', 'image/svg+xml', 'application/pdf', 'image/emf', 'image/x-wmf', 'application/postscript'].every(t => P.isPastable({ name: '', type: t })) &&
    ['a.TIF', 'b.svgz', 'c.eps', 'd.emf', 'e.wmf', 'f.jpeg', 'g.pdf'].every(n => P.isPastable({ name: n, type: '' })) && !P.isPastable({ name: 'a.docx', type: 'text/plain' }));
  assert('SVG, PDF, EPS, EMF and WMF are plots; PNG and TIFF images', ['a.svg', 'b.pdf', 'c.eps', 'd.emf', 'e.wmf'].every(n => P.isPlot({ name: n })) && P.isPlot({ name: '', type: 'application/pdf' }) &&
    !P.isPlot({ name: 'a.png' }) && !P.isPlot({ name: 'b.tif' }));
  assert('A clipboard picture is named "Pasted image" with its type\'s extension', P.pastedName({ name: 'image.png', type: 'image/png' }) === 'Pasted image.png' &&
    P.pastedName({ name: '', type: 'image/jpeg' }) === 'Pasted image.jpg' && P.pastedName({ type: 'image/svg+xml' }) === 'Pasted plot.svg' && P.pastedName({ type: 'image/emf' }) === 'Pasted plot.emf');
  assert('A file copied in a file manager keeps its name', P.pastedName({ name: 'western blot.tif', type: 'image/tiff' }) === 'western blot.tif' && P.pastedName({ name: 'dose.pdf', type: 'application/pdf' }) === 'dose.pdf');

  // ---- recognising SVG, reading HTML ----
  assert('Not SVG: HTML, half an SVG, an SVG inside other text, nothing', !P.looksLikeSVG('<html><svg></svg></html>') && !P.looksLikeSVG('<svg width="1">') &&
    !P.looksLikeSVG('Here is the plot: <svg></svg>') && !P.looksLikeSVG('') && !P.looksLikeSVG(null) && P.looksLikeSVG('﻿' + SVG));
  assert('<img> sources read from HTML (quoted either way, or not), entities decoded',
    same(P.htmlImageSources(`<img src="a.png"><IMG alt='x' SRC='b.png'><img src=c.png width=2><img src="d.png?a=1&amp;b=2">`), ['a.png', 'b.png', 'c.png', 'd.png?a=1&b=2']));
  const png = P.dataURLImage('data:image/png;base64,iVBORw0KGgo=');
  assert('A base64 data: URL gives the image\'s type and bytes', png && png.type === 'image/png' && same([...png.bytes], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const svg = P.dataURLImage('data:image/svg+xml;charset=utf-8,%3Csvg%3E%3C%2Fsvg%3E');
  assert('A percent-encoded data: URL too; anything else is not an image', svg && svg.type === 'image/svg+xml' && new TextDecoder().decode(svg.bytes) === '<svg></svg>' &&
    P.dataURLImage('data:text/plain,hi') === null && P.dataURLImage('https://example.org/a.png') === null && P.dataURLImage('data:image/png;base64,***') === null);
  return checks;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { const checks = await runPasteModelRegressions(); console.log(`PASS paste-model-regression: ${checks.length} checks`); }
  catch (error) { console.error('FAIL ' + error.message); process.exit(1); }
}
