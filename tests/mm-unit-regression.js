/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P5-T12a: millimetres as a document unit. The New figure dialog and Document settings offer mm; a figure made in mm
   is exactly the size typed (180 × 120 mm at 300 dpi: 2126 × 1417 px); switching units converts the size and comes
   back to the same numbers; a journal preset chosen in mm fills the size in mm; rulers and guides count in mm; a
   unit change is one undo step; save and reopen keep mm (schema 13); the SVG export's page is 180 × 120 mm; a
   template saved in mm opens at the same size; the automation API makes a figure in mm. */
async function runMmUnitRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const $ = id => document.getElementById(id);
  const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const shown = id => native.get.call($(id));
  const size = (w, h) => `${shown(w)} × ${shown(h)}`;
  const type = (id, text) => { const el = $(id); el.focus(); native.set.call(el, text); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const choose = (id, unit) => {
    const el = $(id); el.focus();
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, unit);
    el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const pixels = () => MFC.docPropsToPixels(MFC.getDocProps());

  // ---- the New figure dialog ----
  $('btn-new-document').click();
  const modal = document.querySelector('.document-start-modal');
  await modal.ready;
  assert('The New figure dialog offers mm, cm, inches and pixels (cm still the default)', [...$('m-unit').options].map(o => o.value).join() === 'mm,cm,in,px' && $('m-unit').value === 'cm' &&
    [...$('m-unit').options].find(o => o.value === 'mm').textContent === 'mm');
  type('m-name', 'In millimetres'); type('m-width', '18'); type('m-height', '12'); type('m-dpi', '300');
  choose('m-unit', 'mm');
  assert('Dialog: cm → mm converts the size (18 × 12 cm → 180 × 120 mm)', size('m-width', 'm-height') === '180 × 120', size('m-width', 'm-height'));
  choose('m-unit', 'in');
  assert('…mm → inches (7.09 × 4.72 in)', size('m-width', 'm-height') === '7.09 × 4.72', size('m-width', 'm-height'));
  choose('m-unit', 'px');
  assert('…→ pixels at the DPI (2126 × 1417 px)', size('m-width', 'm-height') === '2126 × 1417', size('m-width', 'm-height'));
  choose('m-unit', 'mm');
  assert('…and back to mm gives the same numbers (180 × 120), not a rounded drift', size('m-width', 'm-height') === '180 × 120', size('m-width', 'm-height'));
  const journal = $('m-journal');
  journal.value = 'generic'; journal.dispatchEvent(new Event('change', { bubbles: true }));
  assert('A journal preset chosen in mm fills the size in mm (8.5 cm → 85 mm), the unit stays mm', shown('m-width') === '85' && $('m-unit').value === 'mm', size('m-width', 'm-height') + ' ' + $('m-unit').value);
  journal.value = ''; journal.dispatchEvent(new Event('change', { bubbles: true }));
  type('m-width', '180'); type('m-height', '120');
  $('m-ok').click();
  for (let i = 0; i < 100 && document.querySelector('.document-start-modal'); i++) await frame();
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  let props = MFC.getDocProps();
  assert('The figure is 180 × 120 mm, exactly: 2126 × 1417 px at 300 dpi', MFC.hasDocument && props.unit === 'mm' && props.width === 180 && props.height === 120 &&
    pixels().width === 2126 && pixels().height === 1417, JSON.stringify(props));
  assert('The menu bar\'s tooltip says 180 × 120 mm', /180 × 120 mm at 300 dpi/.test($('doc-title').title), $('doc-title').title);

  // ---- rulers and guides ----
  const G = await import(new URL('js/layout/guides-model.js', document.baseURI).href);
  assert('Rulers count in mm (300 ÷ 25.4 px per mm)', Math.abs(G.pxPerUnit(props.unit, props.dpi) - 300 / 25.4) < 1e-12 && G.rulerTicks(0, 1000, 0, props.unit, 300, 1).major === 5);
  const GUIDES = await import(new URL('js/layout/guides.js', document.baseURI).href);
  GUIDES.showGuidesDialog(); await frame();
  type('guides-add-pos', '25.4'); $('guides-add').click(); await frame();
  const guide = (MFC.getDocProps().guides || []).at(-1);
  assert('A guide added at 25.4 mm is 300 px from the left edge, and the guides dialog says mm', guide && guide.axis === 'v' && Math.abs(guide.pos - 300) < 1e-9 &&
    [...document.querySelectorAll('.guides-modal .unit-suffix')].every(s => s.textContent === 'mm'), JSON.stringify(guide));
  document.querySelectorAll('.guides-backdrop').forEach(b => b.remove());

  // ---- Document settings ----
  $('btn-docprops').click(); await frame();
  assert('Document settings shows 180 × 120 mm and offers mm', size('doc-width', 'doc-height') === '180 × 120' && $('doc-unit').value === 'mm' &&
    [...$('doc-unit').options].map(o => o.value).join() === 'px,mm,cm,in', size('doc-width', 'doc-height'));
  assert('…with its pixel preview: 2126 × 1417 px at 300 DPI', /= 2126 × 1417 px at 300 DPI/.test($('doc-pixel-preview').textContent), $('doc-pixel-preview').textContent);
  choose('doc-unit', 'cm');
  assert('…mm → cm: 18 × 12', size('doc-width', 'doc-height') === '18 × 12', size('doc-width', 'doc-height'));
  const steps = MFC.getHistory().index;
  $('doc-apply').click(); await frame();
  props = MFC.getDocProps();
  assert('Applying cm keeps the page at 2126 × 1417 px, in one undo step', props.unit === 'cm' && pixels().width === 2126 && pixels().height === 1417 && MFC.getHistory().index === steps + 1);
  await MFC.undo(); await frame();
  props = MFC.getDocProps();
  assert('Undo goes back to 180 × 120 mm', props.unit === 'mm' && props.width === 180 && props.height === 120, JSON.stringify(props));

  // ---- save and reopen ----
  const state = MFC_PROJECT.captureState();
  assert('Saved as schema 13 with unit "mm"', state.schema === 13 && state.docProps.unit === 'mm' && state.docProps.width === 180);
  const next = MFC_PROJECT.prepareSave(true, 'mm'), archive = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
  await MFC_PROJECT.createProject({ name: 'Other', width: 10, height: 10, unit: 'cm', dpi: 300 });
  await MFC_PROJECT.loadProject(new File([archive], 'mm.fluoforge')); await frame();
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  props = MFC.getDocProps();
  assert('Reopened: 180 × 120 mm, 2126 × 1417 px, its guide still at 300 px', props.unit === 'mm' && props.width === 180 && props.height === 120 && pixels().width === 2126 &&
    (props.guides || []).some(g => Math.abs(g.pos - 300) < 1e-9));

  // ---- exports: the SVG's page in mm ----
  const download = MFC_EXPORT.download; let svg = null;
  MFC_EXPORT.download = (blob, name) => { svg = { blob, name }; };
  try { await MFC_EXPORT.exportWith({ format: 'svg' }); } finally { MFC_EXPORT.download = download; }
  const text = await svg.blob.text(), open = text.match(/<svg\b[^>]*>/)[0];
  // The page is whole pixels (2126 × 1417), so its size on paper is theirs: 2126 px at 300 dpi = 180.0013 mm, as for a page in cm.
  const mmOf = px => String(Number((px / 300 * 25.4).toFixed(4)));
  assert('The SVG export\'s page is in mm (180.0013 × 119.9727 mm: the 2126 × 1417 px page at 300 dpi), its viewBox the document px', open.includes(` width="${mmOf(2126)}mm"`) &&
    open.includes(` height="${mmOf(1417)}mm"`) && mmOf(2126) === '180.0013' && /viewBox="0 0 2126 1417"/.test(open), open);

  // ---- templates ----
  const T = await import(new URL('js/ui/templates.js', document.baseURI).href);
  const template = T.currentTemplate('mm template');
  await MFC_PROJECT.createProject({ name: 'Other', width: 10, height: 10, unit: 'cm', dpi: 300 });
  await T.openTemplate(template); await frame();
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  props = MFC.getDocProps();
  assert('A template saved in mm opens at 180 × 120 mm (2126 × 1417 px)', template.docProps.unit === 'mm' && template.schema === 13 && props.unit === 'mm' && pixels().width === 2126 && pixels().height === 1417,
    JSON.stringify(props));

  // ---- the automation API ----
  const fig = await window.FluoForge.newFigure({ name: 'API mm', width: 85, height: 60, unit: 'mm', dpi: 600 });
  assert('FluoForge.newFigure({ unit: "mm" }): 85 × 60 mm at 600 dpi is 2008 × 1417 px', fig.unit === 'mm' && fig.pageWidthPx === Math.round(85 / 25.4 * 600) && fig.pageHeightPx === Math.round(60 / 25.4 * 600) &&
    fig.pageWidthPx === 2008, JSON.stringify(fig));
  return checks;
}
