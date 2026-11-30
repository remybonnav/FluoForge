/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* PI-T16: pasting images and plots from other software. The browser's paste event is sent as Ctrl+V sends it,
   with what each application puts on the clipboard:
   - a screenshot (a PNG file) gives an image panel; SVG text from a text editor or Inkscape gives a vector panel;
     a plot copied from a web page (its <svg> in HTML, with the page's text) gives a vector panel; a browser's
     Copy image (the picture and an <img> link to it) gives an image panel; a data: image in HTML too;
   - files copied in a file manager are imported as Import Image does: a PDF and an EMF become vector panels;
   - each paste is one History step, with the panel selected; an SVG with scripts or a link to another file is
     refused with the P3-T10 message and adds nothing; a link to a web image is explained and not fetched;
   - FluoForge's own copies: Ctrl+C leaves a marker on the clipboard, so its paste pastes FluoForge objects, and
     a later copy in another application pastes that instead; with no paste event at all, Ctrl+V still pastes
     FluoForge objects; a paste into a text field is left to the field;
   - nothing leaves the browser: no request to another origin during the pastes. */
async function runPasteExternalRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas();
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const W = await import(new URL('tests/metafile-writer.js', document.baseURI).href);
  const PE = await import(new URL('js/core/paste-external.js', document.baseURI).href);
  window.focus();
  const toasts = [], errors = [];
  const toast = MFC_UI.toast, report = MFC_ERRORS.report;
  MFC_UI.toast = m => { toasts.push(m); toast(m); };
  MFC_ERRORS.report = (e, o) => { errors.push((o && o.title ? o.title + ': ' : '') + e.message); };
  const fetches = [], realFetch = window.fetch;
  window.fetch = (input, ...rest) => { fetches.push(String(input && input.url || input)); return realFetch(input, ...rest); };
  const foreign = () => performance.getEntriesByType('resource').map(e => e.name).filter(n => !n.startsWith(location.origin) && !/^(data|blob):/.test(n));
  const foreignBefore = foreign().length;

  const objects = () => canvas.getObjects().filter(o => o.mfcType === 'mfcImage' || o.mfcType === 'mfcVector');
  const step = () => MFC.getHistory().index;
  // Chromium keeps the clipboard data given to a paste event made by a script; Firefox empties it (only a real
  // Ctrl+V carries data there). There the handler's core, pasteFromClipboard, gets the same data directly.
  const carries = (() => { const el = document.createElement('div'), dt = new DataTransfer(); let seen = '';
    dt.setData('text/plain', 'probe'); el.addEventListener('paste', e => { seen = e.clipboardData ? e.clipboardData.getData('text/plain') : ''; });
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: false })); return seen === 'probe'; })();
  /** A paste as Ctrl+V sends it, carrying `files` and `data` ({ type: text }). Resolves when it is done. */
  async function paste({ files = [], data = {} } = {}, target = document.body) {
    const dt = new DataTransfer();
    for (const f of files) dt.items.add(f);
    for (const [type, value] of Object.entries(data)) dt.setData(type, value);
    const event = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    const before = { objects: objects().length, step: step(), toasts: toasts.length, errors: errors.length };
    let direct = null;
    if (carries || target !== document.body) target.dispatchEvent(event);
    else direct = PE.pasteFromClipboard(dt);
    if (direct) await direct;
    for (let i = 0; i < 100; i++) { // the import is asynchronous: wait until it has added its panel or said why not
      await frame(); await MFC_TIFF.whenIdle();
      if (objects().length > before.objects || toasts.length > before.toasts || errors.length > before.errors || (!direct && !event.defaultPrevented)) break;
    }
    await frame();
    const added = objects().slice(before.objects);
    return { event, taken: direct ? true : event.defaultPrevented, added, steps: step() - before.step, toasts: toasts.slice(before.toasts), errors: errors.slice(before.errors) };
  }
  /** The copy event as Ctrl+C sends it; returns what it put on the clipboard. */
  function copy() {
    const dt = new DataTransfer(), event = new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    return { text: (event.clipboardData || dt).getData('text/plain'), prevented: event.defaultPrevented };
  }
  const png = async (w, h, colour) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = colour; g.fillRect(0, 0, w, h);
    return new File([await new Promise(r => c.toBlob(r, 'image/png'))], 'image.png', { type: 'image/png' }); };
  const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120" viewBox="0 0 200 120"><rect x="10" y="10" width="80" height="100" fill="#1f77b4"/><text x="110" y="60" font-family="Arial" font-size="14">Dose</text></svg>';
  const pdfFile = (() => {
    const content = 'q 0.1216 0.4667 0.7059 rg 0 0 72 72 re f Q';
    const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 144 72]/Resources<<>>/Contents 4 0 R>>',
      `<</Length ${content.length}>>\nstream\n${content}\nendstream`];
    let out = '%PDF-1.4\n';
    const offsets = objs.map((body, i) => { const at = out.length; out += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
    return new File([Uint8Array.from(out, c => c.charCodeAt(0))], 'dose.pdf', { type: 'application/pdf' });
  })();
  const emfFile = (() => {
    const w = new W.EMFWriter({ widthMM: 60, heightMM: 30, dpi: 96 });
    w.rec(39, ['u32', 1], ['u32', 0], ['u32', 0xb4771f], ['u32', 0]).rec(37, ['u32', 1]);
    w.rec(86, ['i32', 0], ['i32', 0], ['i32', 0], ['i32', 0], ['u32', 4], ['i16', 10], ['i16', 10], ['i16', 100], ['i16', 10], ['i16', 100], ['i16', 80], ['i16', 10], ['i16', 80]);
    return new File([w.bytes()], 'bars.emf', { type: 'image/emf' });
  })();

  try {
    await MFC_PROJECT.createProject({ name: 'paste', width: 800, height: 600, unit: 'px', dpi: 300 });
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());

    // ---- a screenshot ----
    let r = await paste({ files: [await png(120, 80, '#c03030')] });
    let img = r.added[0];
    assert(`A pasted screenshot (a PNG file) becomes an image panel, in one History step${carries ? '' : ' (data given to the paste handler: this browser empties scripted paste events)'}`, r.taken && r.added.length === 1 && img.mfcType === 'mfcImage' && r.steps === 1 && !r.errors.length,
      JSON.stringify({ added: r.added.length, steps: r.steps, errors: r.errors }));
    const raw = MFC.getRegistry()[img.mfcId].rawImage;
    assert('…named "Pasted image.png", its pixels decoded (3 channels, 120 × 80), selected, and said so',
      img.mfcFileName === 'Pasted image.png' && raw.width === 120 && raw.height === 80 && raw.channels.length === 3 && raw.channels[0].data[0] === 0xc0 &&
      canvas.getActiveObject() === img && r.toasts.some(t => /Pasted Pasted image\.png as an image panel/.test(t)), JSON.stringify({ name: img.mfcFileName, toasts: r.toasts }));
    assert('…kept as the project source, so it saves and reopens like an imported image', MFC_PROJECT.sources.has(MFC.getRegistry()[img.mfcId].sourceId));

    // ---- SVG from a text editor ----
    r = await paste({ data: { 'text/plain': `<?xml version="1.0" encoding="UTF-8"?>\n${SVG}\n` } });
    assert('SVG text from a text editor becomes a vector panel, in one History step', r.added.length === 1 && r.added[0].mfcType === 'mfcVector' && r.steps === 1 && !r.errors.length,
      JSON.stringify({ added: r.added.map(o => o.mfcType), steps: r.steps, errors: r.errors }));
    const plotText = await MFC_PROJECT.sources.get(r.added[0].mfcVectorSource).blob.text();
    assert('…named "Pasted plot.svg", its text set in the embedded fonts as on import (the P3-T10 checks ran)',
      r.added[0].mfcFileName === 'Pasted plot.svg' && /<rect/.test(plotText) && /embedded Liberation fonts \(instead of Arial\)/.test(r.added[0].mfcImportMessage || '') && r.toasts.some(t => /Pasted plot\.svg is a vector panel/.test(t)), r.added[0].mfcImportMessage);

    // ---- a plot copied from a web page ----
    const page = `<meta charset="utf-8"><div class="card"><h3>Dose response</h3><svg width="200" height="120" viewBox="0 0 200 120"><circle cx="60" cy="60" r="40" fill="#2ca02c"/></svg><p>Figure 1.</p></div>`;
    r = await paste({ data: { 'text/html': page, 'text/plain': 'Dose response\nFigure 1.' } });
    assert('A plot copied from a web page (an <svg> in the copied HTML) becomes a vector panel, in one History step', r.added.length === 1 && r.added[0].mfcType === 'mfcVector' && r.steps === 1 && !r.errors.length,
      JSON.stringify({ added: r.added.map(o => o.mfcType), steps: r.steps, errors: r.errors }));
    const webText = await MFC_PROJECT.sources.get(r.added[0].mfcVectorSource).blob.text();
    assert('…of the <svg> alone, as an SVG document (namespace added), not the page around it', /^<svg[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(webText) && /<circle/.test(webText) && !/Dose response|<div|<h3/.test(webText), webText.slice(0, 200));

    // ---- a browser's Copy image ----
    r = await paste({ files: [await png(64, 48, '#3030c0')], data: { 'text/html': '<img src="https://example.org/figures/plot.png">' } });
    assert('A browser\'s Copy image (the picture and a link to it) becomes one image panel, in one History step', r.added.length === 1 && r.added[0].mfcType === 'mfcImage' && r.steps === 1,
      JSON.stringify({ added: r.added.length, steps: r.steps }));
    const dataPng = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); png(30, 20, '#30c030').then(f => fr.readAsDataURL(f)); });
    r = await paste({ data: { 'text/html': `<p><img alt="chart" src="${dataPng}"></p>` } });
    assert('An image embedded in copied HTML (a data: URL) becomes an image panel too', r.added.length === 1 && r.added[0].mfcType === 'mfcImage' && r.steps === 1 &&
      MFC.getRegistry()[r.added[0].mfcId].rawImage.width === 30);

    // ---- files from a file manager: PDF and EMF, as on import ----
    r = await paste({ files: [pdfFile] });
    assert('A PDF file pasted becomes a vector panel, converted as Import converts it, in one History step', r.added.length === 1 && r.added[0].mfcType === 'mfcVector' && r.added[0].mfcFileName === 'dose.pdf' &&
      r.added[0].mfcConverted && r.added[0].mfcConverted.from === 'pdf' && r.steps === 1, JSON.stringify({ added: r.added.map(o => [o.mfcType, o.mfcFileName]), steps: r.steps, errors: r.errors }));
    r = await paste({ files: [emfFile] });
    assert('An EMF file pasted becomes a vector panel, converted as Import converts it, in one History step', r.added.length === 1 && r.added[0].mfcType === 'mfcVector' && r.added[0].mfcFileName === 'bars.emf' &&
      r.added[0].mfcConverted && r.added[0].mfcConverted.from === 'emf' && r.steps === 1, JSON.stringify({ added: r.added.map(o => [o.mfcType, o.mfcFileName]), steps: r.steps, errors: r.errors }));
    r = await paste({ files: [new File(['words'], 'notes.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })] });
    assert('A file FluoForge cannot import is named in a message, and nothing is added', r.added.length === 0 && r.steps === 0 && r.toasts.some(t => /cannot paste notes\.docx/.test(t)), JSON.stringify(r.toasts));

    // ---- the checks of P3-T10, and nothing leaves the browser ----
    r = await paste({ data: { 'text/plain': '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script><rect width="10" height="10"/></svg>' } });
    assert('An SVG with a script is refused with the import\'s message, and nothing is added', r.added.length === 0 && r.steps === 0 && r.errors.some(e => /Pasted plot\.svg/.test(e) && /script/i.test(e)), JSON.stringify(r.errors));
    r = await paste({ data: { 'text/plain': '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="10" height="10"><image href="https://example.org/tracker.png" width="10" height="10"/></svg>' } });
    assert('An SVG linking to a file on the web is refused, and nothing is added', r.added.length === 0 && r.steps === 0 && r.errors.some(e => /links to files outside it/.test(e)), JSON.stringify(r.errors));
    r = await paste({ data: { 'text/html': '<img src="https://example.org/figures/western.png">' } });
    assert('Only a link to a web image: a message says to copy the image itself; nothing is added', r.added.length === 0 && r.steps === 0 && r.toasts.some(t => /does not download it/.test(t) && /Copy image/.test(t)), JSON.stringify(r.toasts));
    assert('Nothing was requested from another site during the pastes (no fetch, no image or resource load)',
      !fetches.some(u => /example\.org/.test(u)) && foreign().length === foreignBefore, JSON.stringify({ fetches, foreign: foreign().slice(foreignBefore) }));

    // ---- FluoForge's own copies ----
    canvas.discardActiveObject(); canvas.setActiveObject(img); canvas.renderAll();
    MFC.copySelection();
    const copied = copy();
    assert('Ctrl+C on FluoForge objects leaves a marker as the clipboard\'s text', copied.prevented && /^FluoForge: 1 object copied/.test(copied.text), JSON.stringify(copied));
    r = await paste({ data: { 'text/plain': copied.text } });
    assert('…so Ctrl+V pastes the FluoForge object (a copy of the image), in one History step', r.added.length === 1 && r.added[0].mfcType === 'mfcImage' && r.added[0] !== img &&
      MFC.getRegistry()[r.added[0].mfcId].sourceId === MFC.getRegistry()[img.mfcId].sourceId && r.steps === 1, JSON.stringify({ added: r.added.length, steps: r.steps }));
    r = await paste({ files: [await png(40, 40, '#808000')] });
    assert('After that, a screenshot copied in another application pastes the screenshot, not the FluoForge objects', r.added.length === 1 && r.added[0].mfcFileName === 'Pasted image.png' &&
      MFC.getRegistry()[r.added[0].mfcId].rawImage.width === 40);
    r = await paste({ data: { 'text/plain': 'some words from an e-mail' } });
    assert('Plain text from elsewhere leaves FluoForge\'s copy to paste, as Ctrl+V did before', r.added.length === 1 && MFC.getRegistry()[r.added[0].mfcId].sourceId === MFC.getRegistry()[img.mfcId].sourceId);
    const field = document.getElementById('obj-x') || document.querySelector('#selection-bar input');
    field.focus();
    r = await paste({ data: { 'text/plain': SVG } }, field);
    assert('A paste into a text field is left to the field: nothing added, the event not taken', r.added.length === 0 && !r.event.defaultPrevented);
    field.blur();
    // No paste event at all (a browser that sends none outside text fields): Ctrl+V still pastes FluoForge objects.
    const n = objects().length;
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', ctrlKey: true, bubbles: true }));
    await new Promise(res => setTimeout(res, 350)); await MFC_TIFF.whenIdle(); await frame();
    assert('Ctrl+V with no paste event still pastes FluoForge\'s copy', objects().length === n + 1);
    // Ctrl+V followed by its paste event pastes once, not twice.
    const m = objects().length;
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', ctrlKey: true, bubbles: true }));
    { const dt = new DataTransfer(); dt.items.add(await png(20, 20, '#000080'));
      document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }
    await new Promise(res => setTimeout(res, 350)); await MFC_TIFF.whenIdle(); await frame();
    assert(`Ctrl+V followed by its paste event pastes once${carries ? ': the screenshot, not also FluoForge\'s copy' : ' (the paste event, emptied here, pastes FluoForge\'s copy; the timer does not paste again)'}`,
      objects().length === m + 1 && (!carries || objects()[objects().length - 1].mfcFileName === 'Pasted image.png'));

    // ---- undo ----
    const before = objects().length;
    await MFC.undo(); await MFC_TIFF.whenIdle();
    assert('Undo takes back the last paste in one step', objects().length === before - 1);
  } finally {
    MFC_UI.toast = toast; MFC_ERRORS.report = report; window.fetch = realFetch;
  }
  return { checks };
}
