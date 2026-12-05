/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P5-T9: editing scale bars already placed. The Scale bar panel has two sections: "Selected scale bar", with its own
   fields, edits the selected bars; "Next bar" (reference image, settings, placement) belongs to the Scale bar tool, and
   selecting or editing a bar never changes it. A bar's length is recalibrated against its image's pixel size; its label
   can be added or removed later, and its size and gap set (read back from the label itself: no new saved field). Each
   edit is one History step, applies to every selected bar, survives undo, save and reopen, and reaches SVG, PDF and
   TIFF. A bar saved by 0.1.77 opens and edits as before (16 px label 20 px above the bar: gap 0). The gap is the space
   added to the usual one (a quarter of the label size), so no label touches its bar, at any size. */
async function runScalebarEditRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas();
  const $ = id => document.getElementById(id);
  const tick = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;
  const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  // What the user does: types text in the unit the field shows, then leaves the field (input, then change).
  const type = (id, text) => { const el = $(id); native.set.call(el, String(text)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const setPx = (id, px) => { const el = $(id); el.value = px; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const tickBox = (id, on) => { const el = $(id); el.checked = on; el.dispatchEvent(new Event('change', { bubbles: true })); };
  const choose = (id, value) => { const el = $(id); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
  const bars = () => canvas.getObjects().filter(o => o.mfcType === 'scalebar');
  const byId = id => canvas.getObjects().find(o => o.mfcId === id);
  const select = async (...objs) => {
    canvas.discardActiveObject();
    canvas.setActiveObject(objs.length === 1 ? objs[0] : new fabric.ActiveSelection(objs, { canvas }));
    canvas.fire('selection:created', { selected: objs }); await tick();
  };
  const steps = () => MFC.getHistory().index;
  const hidden = id => $(id).classList.contains('hidden') || !!$(id).closest('.hidden');
  // A bar's parts in page coordinates: the rect and its label, read from the group's children.
  const parts = bar => {
    const [rect, label] = bar.getObjects(), m = bar.calcTransformMatrix();
    const at = (o, x, y) => fabric.util.transformPoint({ x, y }, m);
    const r0 = at(rect, rect.left, rect.top);
    return { rect, label, rectTop: r0.y, rectLeft: r0.x, rectBottom: r0.y + rect.height * bar.scaleY,
      labelTop: label ? at(label, label.left, label.top).y : null, gap: label ? rect.top - label.top - 1.25 * label.fontSize : null };
  };
  const nextForm = () => ['sb-length', 'sb-thickness', 'sb-color', 'sb-label-size', 'sb-label-gap', 'sb-corner', 'sb-margin'].map(id => $(id).value).join() + ',' + $('sb-showlabel').checked;

  // ---- A project saved by 0.1.77, with a labelled scale bar on a 0.5 µm/px image ----
  const blob = await (await fetch(new URL('tests/compat/v0.1.77/project.fluoforge', document.baseURI))).blob();
  await MFC_PROJECT.loadProject(new File([blob], 'v0.1.77.fluoforge'));
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  const oldBar = bars()[0], img = byId(oldBar.mfcAttachedTo), entry = MFC.getRegistry()[img.mfcId];
  const oldJSON = JSON.stringify(oldBar.toObject(['mfcId', 'mfcType', 'mfcLengthUm', 'mfcAttachedTo']));
  assert('The 0.1.77 bar opens as saved: a 150 × 6 px bar, a 16 px label 20 px above its top', oldBar.getObjects().length === 2 &&
    oldBar.getObjects()[0].width === 150 && oldBar.getObjects()[0].height === 6 && oldBar.getObjects()[1].fontSize === 16 &&
    near(oldBar.getObjects()[0].top - oldBar.getObjects()[1].top, 20));
  const pxPerUm = entry.workingScale * img.scaleX / entry.rawImage.voxelSizeUm; // page px per µm on this image

  // ---- Next bar's settings, before anything is selected ----
  MFC.setTool('scalebar'); await tick();
  canvas.discardActiveObject(); canvas.fire('selection:cleared'); await tick();
  assert('With the Scale bar tool, the Next bar section is shown and the Selected section is not', !hidden('sb-next') && hidden('sb-selected-info'));
  setPx('sb-length', 50); setPx('sb-thickness', 6); choose('sb-color', '#ffffff'); tickBox('sb-showlabel', false);
  setPx('sb-label-size', 16); setPx('sb-label-gap', 0); choose('sb-corner', 'bottom-right'); setPx('sb-margin', 5);
  const before = nextForm();

  // ---- Selecting the old bar: its own section, the next bar's fields untouched ----
  MFC.setTool('select'); await select(oldBar);
  assert('Selecting a bar shows the Selected scale bar section, without the reference image and placement buttons',
    !hidden('sb-selected-info') && hidden('sb-next') && hidden('sb-ref-image') && hidden('sb-place-corner'));
  assert('The section shows the old bar: 50 µm, 6 px, white, label on, 16 px label, gap 0',
    $('sbs-length').value === '50' && near(+$('sbs-thickness').value, 6) && $('sbs-color').value === '#ffffff' && $('sbs-showlabel').checked &&
    near(+$('sbs-label-size').value, 16) && near(+$('sbs-label-gap').value, 0));
  assert('Selecting a bar leaves the next bar\'s settings as they were', nextForm() === before, nextForm());
  assert('Nothing changed in the old bar by selecting it', JSON.stringify(oldBar.toObject(['mfcId', 'mfcType', 'mfcLengthUm', 'mfcAttachedTo'])) === oldJSON);
  let n = steps(); choose('sbs-color', '#ffff00'); await tick();
  let bar = byId('sb4');
  assert('Editing the old bar\'s colour keeps its label\'s size and gap (16 px, 20 px above the bar)',
    bar.getObjects()[0].fill === '#ffff00' && bar.getObjects()[1].fill === '#ffff00' && bar.getObjects()[1].fontSize === 16 && near(bar.getObjects()[0].top - bar.getObjects()[1].top, 20) && steps() === n + 1);
  await MFC.undo(); await tick();

  // ---- A new bar, made without a label, in the bottom-right corner ----
  MFC.setTool('scalebar'); await select(img);
  $('sb-ref-image').value = img.mfcId; $('sb-place-corner').click(); await tick();
  bar = canvas.getActiveObject();
  const id = bar.mfcId;
  // A corner bar's box sits in its corner of the image, 5 % of the image's size from its edges.
  const cornerOK = b => { const box = b.getBoundingRect(true, true), ib = img.getBoundingRect(true, true), c = b.mfcCorner || '';
    const x = c.endsWith('left') ? near(box.left, ib.left + ib.width * 0.05, 0.6) : near(box.left + box.width, ib.left + ib.width * 0.95, 0.6);
    const y = c.startsWith('top') ? near(box.top, ib.top + ib.height * 0.05, 0.6) : near(box.top + box.height, ib.top + ib.height * 0.95, 0.6);
    return !!c && x && y; };
  assert('The new bar has no label and is 50 µm long at the image\'s pixel size', bar.mfcType === 'scalebar' && bar.getObjects().length === 1 && near(bar.getObjects()[0].width, 50 * pxPerUm, 0.01));
  assert('With the Scale bar tool and the new bar selected, both sections are shown, Selected first', !hidden('sb-selected-info') && !hidden('sb-next') &&
    ($('sb-selected-info').compareDocumentPosition($('sb-next')) & Node.DOCUMENT_POSITION_FOLLOWING));
  MFC.setTool('select'); await select(byId(id));
  assert('Without a label, the label size and gap are disabled and say why', $('sbs-label-size').disabled && $('sbs-label-gap').disabled && /tick Show label/.test($('sbs-label-size').title));

  // ---- Adding a label later, with the section's style ----
  setPx('sbs-label-size', 40); setPx('sbs-label-gap', 10); // disabled fields keep the style a label would take
  n = steps(); tickBox('sbs-showlabel', true); await tick();
  bar = byId(id); let p = parts(bar);
  assert('Ticking Show label adds "50 µm" to the bar, in its colour', p.label && p.label.text === '50 µm' && p.label.fill === p.rect.fill);
  assert('…with the section\'s size and gap (40 px, 10 px)', p.label.fontSize === 40 && near(p.gap, 10));
  assert('…above the bar: the label\'s box ends above the bar\'s top', p.labelTop + p.label.height <= p.rectTop + 0.01 && p.labelTop < p.rectTop);
  assert('…as one History step, the bar still in its corner, with the same id', steps() === n + 1 && cornerOK(bar) && bar.mfcId === id);
  assert('…and the label fields are enabled again', !$('sbs-label-size').disabled && !$('sbs-label-gap').disabled);

  // ---- Length, thickness, label size and gap ----
  n = steps(); type('sbs-length', '20'); await tick(); bar = byId(id); p = parts(bar);
  assert('Length 50 → 20 µm: the bar is 20 µm at the image\'s pixel size and its label reads "20 µm"', near(p.rect.width, 20 * pxPerUm, 0.01) && p.label.text === '20 µm' && bar.mfcLengthUm === 20);
  assert('…it keeps its label style and its corner, in one History step', p.label.fontSize === 40 && near(p.gap, 10) && cornerOK(bar) && steps() === n + 1);
  const dpi = MFC.getDocProps().dpi;
  assert('Thickness, label size and gap show print units (pt), as the other size fields', ['sbs-thickness', 'sbs-label-size', 'sbs-label-gap', 'sb-label-size', 'sb-label-gap']
    .every(f => $(f).nextElementSibling && $(f).nextElementSibling.textContent === 'pt'));
  n = steps(); type('sbs-thickness', '3'); await tick(); bar = byId(id); p = parts(bar);
  assert('Thickness typed 3 pt: the bar is 3 pt thick on the page', near(p.rect.height, 3 / 72 * dpi, 0.01) && steps() === n + 1, p.rect.height);
  n = steps(); type('sbs-label-size', '24'); await tick(); bar = byId(id); p = parts(bar);
  assert('Label size typed 24 pt: the label is 24 pt (a print size), its gap kept', near(p.label.fontSize, 24 / 72 * dpi, 0.01) && near(p.gap, 10) && steps() === n + 1, p.label.fontSize);
  n = steps(); type('sbs-label-gap', '3'); await tick(); bar = byId(id); p = parts(bar);
  assert('Gap typed 3 pt: the label sits 3 pt higher, above the bar', near(p.gap, 3 / 72 * dpi, 0.01) && p.labelTop + p.label.height <= p.rectTop + 0.01 && steps() === n + 1);
  assert('…and the bar stays in its corner', cornerOK(bar));
  const labelPx = p.label.fontSize, gapPx = p.gap;
  choose('sbs-color', '#ff00ff'); await tick();

  // ---- Undo ----
  n = steps(); type('sbs-label-gap', '10'); await tick();
  await MFC.undo(); await tick(); bar = byId(id); p = parts(bar);
  assert('Undo restores the gap', near(p.gap, gapPx, 0.01) && steps() === n);
  await select(bar);
  assert('…and the section shows the restored values', near(+$('sbs-label-gap').value, gapPx, 0.01) && near(+$('sbs-label-size').value, labelPx, 0.01));

  // ---- Removing the label, and adding it back ----
  n = steps(); tickBox('sbs-showlabel', false); await tick(); bar = byId(id);
  assert('Unticking Show label removes the label, the bar unchanged, in one step', bar.getObjects().length === 1 && near(bar.getObjects()[0].height, 3 / 72 * dpi, 0.01) && steps() === n + 1 && cornerOK(bar));
  tickBox('sbs-showlabel', true); await tick(); bar = byId(id); p = parts(bar);
  assert('Ticking it again brings the label back with the style shown', near(p.label.fontSize, labelPx, 0.01) && near(p.gap, gapPx, 0.01));

  // ---- The next bar's settings were never changed ----
  assert('After every edit, the next bar\'s settings are as they were', nextForm() === before, nextForm());
  MFC.setTool('scalebar'); await select(img);
  const preview = canvas.getObjects().find(o => o.mfcIsPreview && o.type === 'group');
  assert('The next bar\'s preview is still a 50 µm bar without a label', preview && preview.getObjects().length === 1 && near(preview.getObjects()[0].width, 50 * pxPerUm, 0.01));

  // ---- Next bar with a label style of its own ----
  tickBox('sb-showlabel', true); type('sb-label-size', '12'); type('sb-label-gap', '2'); await tick();
  const pv = canvas.getObjects().find(o => o.mfcIsPreview && o.type === 'group');
  assert('The preview shows the next bar\'s label size and gap', pv && near(pv.getObjects()[1].fontSize, 12 / 72 * dpi, 0.01) &&
    near(pv.getObjects()[0].top - pv.getObjects()[1].top - 1.25 * pv.getObjects()[1].fontSize, 2 / 72 * dpi, 0.01));
  choose('sb-corner', 'top-left'); $('sb-place-corner').click(); await tick();
  const second = canvas.getActiveObject(); p = parts(second);
  assert('A bar placed from the Next bar section takes its label size and gap', second.mfcId !== id && near(p.label.fontSize, 12 / 72 * dpi, 0.01) && near(p.gap, 2 / 72 * dpi, 0.01));

  // ---- Several bars at once ----
  MFC.setTool('select');
  const first = byId(id), third = byId('sb4');
  await select(first, second, third);
  assert('Three bars selected: the section says edits apply to all', /3 scale bars selected/.test($('sb-selected-info').textContent));
  n = steps(); type('sbs-label-size', '18'); await tick();
  assert('…still three bars, still selected', bars().length === 3 && canvas.getActiveObjects().length === 3);
  canvas.discardActiveObject(); // (inside a selection, positions are relative to it)
  const all = [byId(id), byId(second.mfcId), byId('sb4')];
  assert('Changing the label size changes it on every selected bar, in one History step', all.every(b => near(b.getObjects()[1].fontSize, 18 / 72 * dpi, 0.01)) && steps() === n + 1);
  assert('…each bar keeps its own length, gap and colour', all[0].mfcLengthUm === 20 && all[1].mfcLengthUm === 50 && all[2].mfcLengthUm === 50 &&
    near(parts(all[0]).gap, gapPx, 0.01) && near(parts(all[1]).gap, 2 / 72 * dpi, 0.01) && near(parts(all[2]).gap, 0) &&
    all[0].getObjects()[0].fill === '#ff00ff' && all[2].getObjects()[0].fill === '#ffffff');
  assert('…each stays in its own corner (bottom right, top left, and the 0.1.77 bar\'s bottom right)', all.map(b => b.mfcCorner).join() === 'bottom-right,top-left,bottom-right' && all.every(cornerOK),
    JSON.stringify(all.map(b => [b.mfcCorner, cornerOK(b)])));
  await MFC.undo(); await tick();
  assert('One Undo restores all three', [byId(id), byId(second.mfcId), byId('sb4')].every((b, i) => near(b.getObjects()[1].fontSize, [labelPx, 12 / 72 * dpi, 16][i], 0.01)));
  type('sbs-label-size', '18'); await tick(); // (no selection after undo: nothing happens)
  assert('With no bar selected, the Selected fields change nothing', near(byId(id).getObjects()[1].fontSize, labelPx, 0.01));

  // ---- Exports carry the edited bar ----
  const edited = byId(id); p = parts(edited);
  const svg = (await MFC_EXPORT.buildSVG()).svg;
  // Each "µm" label of the SVG as "size colour text", and each magenta rect as "width × height".
  const labels = svg => (svg.match(/<text[\s\S]*?<\/text>/g) || []).filter(t => /µm/.test(t))
    .map(t => `${t.match(/font-size="([^"]*)"/)[1]} ${(t.match(/fill: ([^;]*)/) || [])[1]} ${t.replace(/<[^>]*>/g, '').trim()}`);
  const magentaRects = svg => (svg.match(/<rect [^>]*fill: rgb\(255,0,255\)[^>]*>/g) || []).map(r => `${r.match(/ width="([^"]*)"/)[1]} × ${r.match(/ height="([^"]*)"/)[1]}`);
  const want = `${Math.round(labelPx * 1000) / 1000} rgb(255,0,255) 20 µm`, wantRect = `${Math.round(p.rect.width * 1000) / 1000} × ${Math.round(p.rect.height * 1000) / 1000}`;
  assert('SVG: the label reads "20 µm" at its new size (24 pt), in its colour', labels(svg).includes(want), JSON.stringify([labels(svg), want]));
  assert('SVG: the bar has its new length and thickness (3 pt)', magentaRects(svg).includes(wantRect), JSON.stringify([magentaRects(svg), wantRect]));
  const pdfSvg = (await MFC_EXPORT.buildSVG({ pdf: true })).svg;
  assert('PDF: the page drawn into the PDF has the same label and bar', labels(pdfSvg).includes(want) && magentaRects(pdfSvg).includes(wantRect));
  const pdf = await MFC_EXPORT.buildPDF();
  assert('PDF: the file is made (svg2pdf, no raster fallback)', pdf.blob.size > 1000 && pdf.blob.type === 'application/pdf');
  const tiff = await MFC_EXPORT.buildTIFF({ page: 0 }), buf = await tiff.blob.arrayBuffer(), ifds = UTIF.decode(buf);
  UTIF.decodeImage(buf, ifds[0]); const rgba = UTIF.toRGBA8(ifds[0]), W = ifds[0].width;
  const magenta = (x, y) => { const i = (Math.round(y) * W + Math.round(x)) * 4; return rgba[i] > 200 && rgba[i + 1] < 60 && rgba[i + 2] > 200; };
  let barPx = 0; for (let x = p.rectLeft + 1; x < p.rectLeft + p.rect.width - 1; x++) if (magenta(x, p.rectTop + p.rect.height / 2)) barPx++;
  let high = 0; // the label's glyphs where a 16 px label could not reach: above (bar top - gap - 16)
  for (let y = p.labelTop; y < p.rectTop - gapPx - 17; y++) for (let x = p.rectLeft; x < p.rectLeft + 120; x++) if (magenta(x, y)) high++;
  assert('TIFF: the bar is drawn at its new length', barPx >= p.rect.width - 4, barPx);
  assert('TIFF: the label is drawn at its new size, above the bar', high > 20, high);
  let lowest = -1; // the label's lowest ink (the "µ" descender) above the bar
  for (let y = Math.floor(p.labelTop); y < p.rectTop - 1; y++) for (let x = p.rectLeft; x < p.rectLeft + p.label.width; x++) if (magenta(x, y)) lowest = y;
  assert('TIFF: the label\'s ink, descender included, stays at least the gap above the bar', lowest > 0 && p.rectTop - (lowest + 1) >= gapPx - 1, [lowest, p.rectTop, gapPx]);

  // ---- Save and reopen ----
  const handle = { name: 'scalebar-edit.fluoforge', blob: null, async isSameEntry(o) { return this === o; },
    async createWritable() { const self = this; return { async write(b) { self.pending = b; }, async close() { self.blob = self.pending; }, async abort() {} }; } };
  const picker = window.showSaveFilePicker; window.showSaveFilePicker = async () => handle;
  try { await MFC_PROJECT.saveProject(true); } finally { window.showSaveFilePicker = picker; }
  await MFC_PROJECT.loadProject(new File([handle.blob], 'scalebar-edit.fluoforge'));
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove()); await tick();
  const reopened = byId(id), q = parts(reopened);
  assert('Saved and reopened: the edited bar keeps its length, thickness, colour, label size and gap', reopened.mfcLengthUm === 20 && q.label.text === '20 µm' &&
    near(q.rect.height, 3 / 72 * dpi, 0.01) && q.rect.fill === '#ff00ff' && near(q.label.fontSize, labelPx, 0.01) && near(q.gap, gapPx, 0.01));
  MFC.setTool('select'); await select(reopened);
  assert('…and the section shows them', $('sbs-length').value === '20' && near(+$('sbs-label-size').value, labelPx, 0.01) && near(+$('sbs-label-gap').value, gapPx, 0.01));

  // ---- Every new control has a title and a keyboard path ----
  const controls = ['sbs-length', 'sbs-thickness', 'sbs-color', 'sbs-showlabel', 'sbs-label-size', 'sbs-label-gap', 'sbs-corner', 'sbs-margin', 'sb-label-size', 'sb-label-gap'];
  assert('Every field of both sections has a title', controls.every(c => ($(c).closest('label').title || '').length > 3));
  assert('…and is reached with Tab (a native, enabled field)', controls.filter(c => c.startsWith('sbs')).every(c => $(c).tabIndex >= 0 && !$(c).disabled));
  canvas.discardActiveObject(); canvas.fire('selection:cleared'); MFC.setTool('select');
  return checks;
}
