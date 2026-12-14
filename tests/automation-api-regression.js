/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P5-T12: the automation API, window.FluoForge (js/core/automation.js, docs/AGENTS.md). Each call against what the
   interface does, on the bundled sample image (three channels, 0.2 µm/px):
   - its names and version; commands() is the action registry; run() runs a command as its menu item, refuses an
     unknown or unavailable one with the reason;
   - newFigure (the dialog's units and checks), importFile (bytes, ArrayBuffer, Blob or base64; a damaged file and
     a missing name refused), summary (ids, kinds, boxes, channels), select;
   - set (place, scale, text; one History step; what is attached follows; refused properties named);
   - setChannel through the Channels panel's fields (range, gamma, invert, LUT, shown; the montage's panels follow);
   - quickFigure with the dialog's defaults gives the dialog's figure; scaleBar is the Scale bar tool's Place at
     corner; letters is the Letters panel's; each with the interface's refusals;
   - export: the Export dialog's files, byte for byte; save: a project that opens again the same;
   - every error is a FluoForgeError with a message, none silent; Undo after a call goes back as after the interface. */
async function runAutomationApiRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const F = window.FluoForge, canvas = MFC.getCanvas(), $ = id => document.getElementById(id);
  const rejects = async (promise, pattern) => { try { await promise; return 'no error'; } catch (e) { return e.name === 'FluoForgeError' && pattern.test(e.message) ? true : `${e.name}: ${e.message}`; } };
  const steps = () => MFC.getHistory().index;
  const sample = new Uint8Array(await (await fetch('assets/sample/fluoforge-sample-cells.tif')).arrayBuffer());
  const byId = id => canvas.getObjects().find(o => o.mfcId === id);
  const state = () => JSON.stringify(MFC_PROJECT.captureState().objects);
  const toasts = [], toast = MFC_UI.toast;
  MFC_UI.toast = m => { toasts.push(m); toast(m); };
  try {
    // ---- names and version ----
    assert('window.FluoForge: apiVersion 1, the app\'s version, frozen, with exactly its calls', F && F.apiVersion === 1 && F.appVersion === MFC.getAppVersion() && Object.isFrozen(F) &&
      Object.keys(F).sort().join() === 'apiVersion,appVersion,commands,export,importFile,letters,newFigure,quickFigure,run,save,scaleBar,select,set,setChannel,summary,waitIdle', Object.keys(F).join());
    const ACTIONS = await import(new URL('js/core/actions.js', document.baseURI).href);
    const listed = F.commands(), registry = ACTIONS.allActions().filter(a => a.category && !a.gesture);
    assert('commands() is the action registry: every command once, with its label, category and keys', listed.length === registry.length && new Set(listed.map(c => c.id)).size === listed.length &&
      registry.every(a => listed.some(c => c.id === a.id && c.category === a.category)) && listed.find(c => c.id === 'edit.undo').keys.join() === 'Ctrl+Z' &&
      listed.find(c => c.id === 'image.quick-figure').label === 'Quick figure…');

    // ---- a figure ----
    assert('newFigure refuses a unit the dialog does not offer, saying which it takes', await rejects(F.newFigure({ unit: 'pt' }), /Unknown unit "pt": use mm, cm, in or px/));
    assert('…and a size that is not positive, in the dialog\'s words', await rejects(F.newFigure({ width: -3 }), /Enter a positive width, height, and DPI\./));
    const fig = await F.newFigure({ name: 'API figure', width: 18, height: 8, unit: 'cm', dpi: 300 });
    assert('newFigure makes the figure the dialog would', MFC.hasDocument && fig.name === 'API figure' && fig.unit === 'cm' && fig.width === 18 && fig.dpi === 300 && fig.pageWidthPx === MFC.docPropsToPixels(MFC.getDocProps()).width);
    assert('A command that needs a selection is refused with the reason', await rejects(F.run('edit.duplicate'), /"Duplicate" \(edit\.duplicate\) cannot run now/));
    assert('An unknown command is refused, pointing to commands()', await rejects(F.run('image.sparkle'), /There is no command "image\.sparkle"\. commands\(\) lists them\./));
    assert('importFile without a name is refused', await rejects(F.importFile(sample), /needs the file name, with its extension/));
    assert('…and a damaged file, with the interface\'s message', await rejects(F.importFile(new Uint8Array([1, 2, 3, 4]), 'broken.tif'), /Could not import broken\.tif: /));
    let n = steps();
    const [img] = await F.importFile(sample, 'fluoforge-sample-cells.tif');
    assert('importFile adds the image (one History step) and describes it: id, kind, file, size, pixel size, channels', img.kind === 'image' && img.fileName === 'fluoforge-sample-cells.tif' &&
      img.sourceWidth === 384 && img.pixelSizeUm === 0.2 && img.channels.length === 3 && img.channels.map(c => c.name).join() === 'Nuclei,Actin,Spots' && steps() === n + 1);
    const asBase64 = btoa(Array.from(sample, b => String.fromCharCode(b)).join(''));
    const others = [await F.importFile(sample.buffer, 'a.tif'), await F.importFile(new Blob([sample]), 'b.tif'), await F.importFile(asBase64, 'c.tif')];
    assert('…from an ArrayBuffer, a Blob or base64 text too', others.every(list => list.length === 1 && list[0].pixelSizeUm === 0.2));
    for (const list of others) canvas.remove(byId(list[0].id));
    MFC.pushHistory();
    const s = F.summary(), entry = s.objects.find(o => o.id === img.id), box = byId(img.id).getBoundingRect(true, true);
    assert('summary(): the figure, its pages, the selection and every object with its box on the page', s.apiVersion === 1 && s.figure.name === 'API figure' && s.figure.pages === 1 &&
      s.objects.length === 1 && entry.page === 0 && Math.abs(entry.box.left - box.left) < 1e-3 && Math.abs(entry.box.width - box.width) < 1e-3 && Array.isArray(s.selection));

    // ---- set and select ----
    n = steps();
    let moved = await F.set(img.id, { left: 100, top: 120, scaleX: 0.5, scaleY: 0.5 });
    assert('set() moves and scales an object (its top-left corner on the page), as one History step', Math.abs(moved.box.left - 100) < 1e-6 && Math.abs(moved.box.top - 120) < 1e-6 &&
      Math.abs(moved.box.width - 192) < 1e-6 && steps() === n + 1);
    assert('set() names what it cannot change', await rejects(F.set(img.id, { stroke: 'red' }), /set\(\) cannot change "stroke"\. It sets: left, top/));
    assert('…refuses text properties on an image', await rejects(F.set(img.id, { text: 'Hi' }), /"text" is for text; img\d+ is an image\./));
    assert('…and an unknown id, pointing to summary()', await rejects(F.set('img999', { left: 1 }), /There is no object "img999" in the figure\. summary\(\) lists/));
    assert('select() selects by id', (await F.select([img.id])).join() === img.id && canvas.getActiveObject() === byId(img.id) && F.summary().selection.join() === img.id);
    await F.select([]);
    await F.set(img.id, { scaleX: 1, scaleY: 1, left: 40, top: 40 });

    // ---- quick figure: the dialog's ----
    const before = { state: state(), steps: steps() };
    await F.select([img.id]);
    $('btn-quick-figure').click();
    $('qf-ok').click(); await F.waitIdle();
    const byDialog = state(), dialogSteps = steps();
    await MFC.undo(); await F.waitIdle();
    assert('(Undo goes back to before the dialog\'s quick figure)', state() === before.state);
    const row = await F.quickFigure([img.id]);
    assert('quickFigure() with the dialog\'s defaults gives the dialog\'s figure, object for object, in as many History steps', state() === byDialog && steps() === dialogSteps,
      `${steps()} and ${dialogSteps} steps`);
    assert('…and says what it made: the montage, its four panels left to right (the merge last) and their headers', row.montages.length === 1 && row.panels.length === 4 && row.headers.length === 4 &&
      row.panels.at(-1) === img.id && row.panels.map(id => byId(id).left).every((x, i, a) => !i || x > a[i - 1]));
    assert('quickFigure() refuses what the dialog refuses, in its words', await rejects(F.quickFigure([img.id], { merges: [[0]] }), /Merge 1 needs at least two channels/) &&
      await rejects(F.quickFigure([img.id], { gapMm: 80 }), /Enter a gap between 0 and 50 mm\./));

    // ---- setChannel: the Channels panel's fields ----
    n = steps();
    let panel = await F.setChannel(row.panels[0], 0, { max: 120 });
    assert('setChannel() sets a range as the panel\'s field does (one History step); the montage\'s panels follow', panel.channels[0].max === 120 && steps() === n + 1 &&
      F.summary().objects.find(o => o.id === img.id).channels[0].max === 120);
    panel = await F.setChannel(row.panels[0], 0, { gamma: 1.5, invert: true, color: 'cyan' });
    assert('…gamma, invert and the LUT (through the LUT list)', panel.channels[0].gamma === 1.5 && panel.channels[0].invert === true && panel.channels[0].color === 'cyan');
    panel = await F.setChannel(row.panels[0], 0, { invert: false, gamma: 1, color: 'blue', max: 255 });
    assert('setChannel() refuses an unknown LUT, listing them', await rejects(F.setChannel(img.id, 0, { color: 'teal-ish' }), /Unknown colour "teal-ish"\. The LUTs are: /));
    assert('…a channel the image does not have', await rejects(F.setChannel(img.id, 7, { max: 1 }), /has channels 0 to 2; there is no channel 7/));
    assert('…and min above max', await rejects(F.setChannel(img.id, 0, { min: 50, max: 10 }), /min must be less than max/));

    // ---- scale bar: the Scale bar tool's Place at corner ----
    n = steps();
    const bar = await F.scaleBar({ image: img.id, lengthUm: 10, corner: 'bottom-right', thicknessPt: 2 });
    const barObj = byId(bar.id);
    assert('scaleBar() places a bar on the image\'s corner, attached and calibrated (10 µm at 0.2 µm/px is 50 source px), one History step', bar.kind === 'scaleBar' && bar.lengthUm === 10 &&
      bar.attachedTo === img.id && bar.corner === 'bottom-right' && steps() === n + 1 && MFC.currentTool === 'select' && $('sb-length').value === '10' &&
      Math.abs(barObj.getObjects()[0].width * barObj.getObjects()[0].scaleX * barObj.scaleX - 50 * byId(img.id).scaleX * MFC.getRegistry()[img.id].workingScale) < 0.5,
      JSON.stringify({ bar, steps: steps() - n, tool: MFC.currentTool, length: $('sb-length').value, w: barObj.getObjects()[0].getScaledWidth() * barObj.scaleX, img: byId(img.id).scaleX, ws: MFC.getRegistry()[img.id].workingScale }));
    assert('…its thickness given in points (2 pt at 300 dpi)', Math.abs(Number(document.getElementById('sb-thickness').value) - 2 / 72 * 300) < 1e-6);
    assert('scaleBar() refuses an unknown corner', await rejects(F.scaleBar({ image: img.id, corner: 'middle' }), /Unknown corner "middle"/));
    const barBefore = byId(bar.id).getBoundingRect(true, true), imageLeft = byId(img.id).getBoundingRect(true, true).left;
    await F.set(img.id, { left: imageLeft + 20 });
    const barAfter = byId(bar.id).getBoundingRect(true, true);
    assert('set() on the image: its scale bar follows it (attached), 20 px to the right', Math.abs(barAfter.left - barBefore.left - 20) < 1e-6 && Math.abs(barAfter.top - barBefore.top) < 1e-6,
      `${barBefore.left} → ${barAfter.left}`);
    await MFC.undo(); await F.waitIdle();

    // ---- letters: the Letters panel's ----
    assert('letters() refuses an unknown style', await rejects(F.letters(row.panels, { font: 'Comic' }), /Unknown letter style "font"/) && await rejects(F.letters(row.panels, { case: 'title' }), /case is one of: upper, lower/));
    n = steps();
    const letters = await F.letters(row.panels, { sizePt: 12 });
    assert('letters() letters the panels A–D with the style given (the size first: two History steps, as in the panel)', letters.map(l => l.text).join() === 'A,B,C,D' &&
      letters.every(l => l.kind === 'letter' && row.panels.includes(l.letterFor)) && steps() === n + 2 && MFC.getDocProps().letterStyle.sizePt === 12,
      JSON.stringify({ texts: letters.map(l => l.text), steps: steps() - n, style: MFC.getDocProps().letterStyle }));
    assert('…a text is not a panel', await rejects(F.letters([row.headers[0]]), /No panel could be lettered/));
    const text = await F.set(row.headers[0], { text: 'Hoechst' });
    assert('set() changes a text', text.text === 'Hoechst' && byId(row.headers[0]).text === 'Hoechst');

    // ---- exports: the Export dialog's, byte for byte ----
    const download = MFC_EXPORT.download, viaDialog = {};
    for (const format of ['svg', 'tiff', 'png']) {
      MFC_EXPORT.download = (blob, name) => { viaDialog[format] = { blob, name }; };
      try { await MFC_EXPORT.exportWith({ format }); } finally { MFC_EXPORT.download = download; }
      const [file] = await F.export({ format });
      const dialogBytes = new Uint8Array(await viaDialog[format].blob.arrayBuffer());
      assert(`export({ format: '${format}' }) is the Export dialog's file, byte for byte, with its name`, file.name === viaDialog[format].name && file.size === dialogBytes.length &&
        file.bytes.every((b, i) => b === dialogBytes[i]), `${file.name} ${file.size} / ${viaDialog[format].name} ${dialogBytes.length}`);
    }
    const [pdf] = await F.export({ format: 'pdf', encoding: 'base64' });
    assert('…a PDF as base64 text (for a caller outside the page), a PDF file', pdf.name === 'API figure.pdf' && pdf.type === 'application/pdf' && atob(pdf.base64.slice(0, 8)).startsWith('%PDF'));
    assert('export() refuses an unknown format and a page the figure lacks', await rejects(F.export({ format: 'gif' }), /Unknown export format "gif"/) && await rejects(F.export({ format: 'svg', pages: [3] }), /this figure has pages 0 to 0/));

    // ---- save: the project, as Save as writes it ----
    const project = await F.save(), saved = JSON.stringify(F.summary().objects);
    assert('save() gives the project file', project.name === 'API figure.fluoforge' && project.size > 1000);
    await MFC_PROJECT.loadProject(new File([project.bytes], project.name)); await F.waitIdle();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    // Compared by summary() (boxes to a thousandth of a pixel). Since B-T5 the letters reopen exactly too (letters-regression).
    const reopened = JSON.stringify(F.summary().objects), at = [...reopened].findIndex((c, i) => c !== saved[i]);
    assert('…which opens again as it was (every object, its box, channels and letter)', reopened === saved && F.summary().objects.filter(o => o.kind === 'letter').length === 4, `${saved.slice(Math.max(0, at - 150), at + 100)} ≠ ${reopened.slice(Math.max(0, at - 150), at + 100)}`);

    // ---- run(): a command, as its menu item ----
    await F.select([row.panels[0]]);
    n = steps();
    const ran = await F.run('edit.duplicate');
    assert('run() runs a command as its menu item does (Duplicate: one more panel, one History step)', ran.id === 'edit.duplicate' && ran.label === 'Duplicate' && steps() === n + 1 &&
      F.summary().objects.filter(o => o.kind === 'image').length === 5);
    const undone = await F.run('edit.undo');
    assert('…and Undo', undone.id === 'edit.undo' && F.summary().objects.filter(o => o.kind === 'image').length === 4);
    await F.select([row.panels[0]]);
    const opened = await F.run('image.quick-figure');
    assert('A command that opens a dialog opens it, and says which', opened.dialog === 'Quick figure' && !!document.querySelector('.quick-figure-backdrop'));
    document.querySelector('.quick-figure-backdrop').remove();
    return { checks };
  } finally {
    MFC_UI.toast = toast;
    document.querySelectorAll('.quick-figure-backdrop').forEach(b => b.remove());
  }
}
