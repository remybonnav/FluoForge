/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* PI-T14: despeckle that can be undone at any time (ImageJ's Process ▸ Noise ▸ Despeckle, a display setting).
   - Acceptance: exports with despeckle on differ from the raw data only where speckles were (TIFF page, SVG,
     PDF and the panel PNGs); switching it off gives back the exact raw pixels (the same export bytes);
     the figure report lists it (JSON, Markdown, CSV and its Methods paragraph), and so does Image info.
   - Per channel and per image (the "Despeckle all channels" box, mixed when only some are on), one History
     step each; undo; save, reopen and switch off; copy and paste of display settings.
   - The raw planes are never changed; a large 16-bit image (worker bands) and the main thread give exactly
     the composite of ImageJ's despeckled plane (js/image/composite-core.js despeckle(), checked against
     ImageJ itself by tests/despeckle-model-regression.mjs).
   - The controls: titles that say what it is, native checkboxes (Tab, Space), inside the Channels panel. */
async function runDespeckleRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas(), $ = id => document.getElementById(id);
  window.focus(); // keyboard checks need the frame to hold focus (Firefox)
  const CORE = await import(new URL('js/image/composite-core.js', document.baseURI).href);
  const REPORT = await import(new URL('js/ui/figure-report.js', document.baseURI).href);
  const INFO = await import(new URL('js/ui/image-info.js', document.baseURI).href);
  const PANELS = await import(new URL('js/ui/export-panels.js', document.baseURI).href);
  const DISPLAY = await import(new URL('js/image/display-settings.js', document.baseURI).href);

  // ---- an RGB image: smooth ramps, with speckles in each channel (8-bit, so exported values are the raw ones) ----
  const W = 96, H = 64, X0 = 10, Y0 = 10;
  const clean = (x, y) => [30 + 2 * x, 200 - x, 90];
  const SPECKLES = { 0: [[20, 20, 255], [50, 30, 0], [70, 10, 250]], 1: [[30, 45, 0], [80, 50, 255]], 2: [[12, 40, 255]] };
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) rgba.set([...clean(x, y), 255], (y * W + x) * 4);
  for (const [c, spots] of Object.entries(SPECKLES)) for (const [x, y, v] of spots) rgba[(y * W + x) * 4 + +c] = v;
  const pngCanvas = document.createElement('canvas'); pngCanvas.width = W; pngCanvas.height = H;
  pngCanvas.getContext('2d').putImageData(new ImageData(rgba, W, H), 0, 0);
  const png = new File([await new Promise(r => pngCanvas.toBlob(r, 'image/png'))], 'speckled.png', { type: 'image/png' });

  await MFC_PROJECT.createProject({ name: 'despeckle', width: 200, height: 120, unit: 'px', dpi: 300 });
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  await MFC.importFiles([png]); await MFC_TIFF.whenIdle();
  const img = () => canvas.getObjects().find(o => o.mfcType === 'mfcImage');
  img().set({ originX: 'left', originY: 'top', left: X0, top: Y0, scaleX: 1, scaleY: 1, angle: 0 }); img().setCoords();
  canvas.setActiveObject(img()); MFC.refreshChannelPanel(); canvas.fire('object:modified', { target: img() }); await MFC_TIFF.whenIdle();
  const raw = () => MFC.getRegistry()[img().mfcId].rawImage;
  const rawCopies = raw().channels.map(c => c.data.slice());
  const rawUnchanged = () => raw().channels.every((c, i) => c.data.length === rawCopies[i].length && c.data.every((v, k) => v === rawCopies[i][k]));
  assert('The test image: 3 channels of 96 × 64 at 1 px per page px', raw().channels.length === 3 && img().width === W && img().getScaledWidth() === W);

  // Exports, read back as page pixels.
  const tiffPage = async () => {
    const out = await MFC_EXPORT.buildTIFF({ page: 0 }), buf = await out.blob.arrayBuffer(), ifds = UTIF.decode(buf);
    UTIF.decodeImage(buf, ifds[0]);
    return { rgba: UTIF.toRGBA8(ifds[0]), width: ifds[0].width, bytes: new Uint8Array(buf) };
  };
  const at = (page, x, y) => Array.from(page.rgba.slice(((Y0 + y) * page.width + X0 + x) * 4, ((Y0 + y) * page.width + X0 + x) * 4 + 3));
  const regionDiff = (a, b) => { const out = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = at(a, x, y), q = at(b, x, y); for (let c = 0; c < 3; c++) if (p[c] !== q[c]) out.push(`${x},${y},${c}`); } return out; };
  const sameBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const svgImage = async () => {
    const svg = (await MFC_EXPORT.buildSVG()).svg, href = svg.match(/xlink:href="(data:image\/png[^"]+)"/)[1];
    const el = new Image(); el.src = href; await el.decode();
    const c = document.createElement('canvas'); c.width = el.naturalWidth; c.height = el.naturalHeight;
    const g = c.getContext('2d'); g.drawImage(el, 0, 0);
    return { href, width: c.width, data: g.getImageData(0, 0, c.width, c.height).data };
  };
  const pdfImage = async () => new Uint8Array(await (await MFC_EXPORT.buildPDF()).blob.arrayBuffer());
  const pdfText = bytes => new TextDecoder('latin1').decode(bytes).replace(/\/(CreationDate|ModDate) \([^)]*\)/g, '').replace(/\/ID \[[^\]]*\]/g, '');
  const panelPngs = async () => {
    const zip = await JSZip.loadAsync((await PANELS.buildPanelsZip()).blob), out = {};
    for (const name of Object.keys(zip.files).filter(n => n.endsWith('.png'))) out[name] = await zip.file(name).async('uint8array');
    out.readme = await zip.file('README.txt').async('string');
    return out;
  };

  const before = await tiffPage();
  const svgBefore = await svgImage(), pdfBefore = await pdfImage(), pngsBefore = await panelPngs();
  assert('Without despeckle the TIFF export shows the raw pixels, speckles included',
    at(before, 20, 20)[0] === 255 && at(before, 30, 45)[1] === 0 && at(before, 12, 40)[2] === 255 && at(before, 5, 5).join() === clean(5, 5).join());

  // ---- the controls ----
  const rows = () => [...document.querySelectorAll('#channel-list .channel-row')];
  const box = i => rows()[i].querySelector('.ch-despeckle'), all = $('ch-despeckle-all');
  assert('Each channel row has a despeckle box, off, whose title says it is ImageJ\'s Despeckle and that the raw data is not changed',
    rows().length === 3 && rows().every((r, i) => { const b = box(i), t = b.closest('label').title; return b.type === 'checkbox' && !b.checked && /ImageJ's Despeckle/.test(t) && /raw data is not changed/.test(t) && /3 × 3 median/.test(t); }));
  assert('The image has a "Despeckle all channels" box with a title', all && all.type === 'checkbox' && !all.checked && !all.indeterminate && /every channel/.test(all.closest('label').title) &&
    !$('channel-despeckle').classList.contains('hidden'));
  const panel = $('panel-channels') || document.querySelector('#channel-list').closest('.panel, section, aside') || document.body, pr = panel.getBoundingClientRect();
  assert('The boxes sit inside the Channels panel', rows().every((r, i) => { const b = box(i).closest('label').getBoundingClientRect(); return b.right <= pr.right + 0.5 && b.left >= pr.left - 0.5; }));
  box(0).focus();
  assert('Keyboard: the boxes take focus (Tab), and Space toggles a native checkbox', document.activeElement === box(0) && box(0).tabIndex >= 0 && all.tabIndex >= 0 && !box(0).disabled);

  // ---- per channel: red only ----
  const steps = MFC.getHistory().index;
  box(0).click(); await MFC_TIFF.whenIdle();
  assert('Despeckling channel 1 is one History step', MFC.getHistory().index === steps + 1 && raw().channels[0].despeckle === true && !raw().channels[1].despeckle);
  assert('…and the box of every channel shows "mixed"', all.indeterminate && !all.checked);
  const red = await tiffPage();
  const redSpots = SPECKLES[0].map(([x, y]) => `${x},${y},0`).sort();
  assert('TIFF: with channel 1 despeckled, only its speckles differ from the raw pixels', regionDiff(red, before).sort().join() === redSpots.join(), regionDiff(red, before).slice(0, 8).join(' '));
  assert('…and there the ramp comes back exactly', SPECKLES[0].every(([x, y]) => at(red, x, y)[0] === clean(x, y)[0]));
  assert('The raw planes are not changed', rawUnchanged());

  // ---- per image: every channel ----
  all.click(); await MFC_TIFF.whenIdle();
  assert('"Despeckle all channels" despeckles every channel, as one History step', raw().channels.every(c => c.despeckle) && MFC.getHistory().index === steps + 2 &&
    all.checked && !all.indeterminate && rows().every((r, i) => box(i).checked));
  const on = await tiffPage();
  const allSpots = Object.entries(SPECKLES).flatMap(([c, s]) => s.map(([x, y]) => `${x},${y},${c}`)).sort();
  assert('TIFF: with every channel despeckled, exactly the speckles differ from the raw pixels', regionDiff(on, before).sort().join() === allSpots.join(), regionDiff(on, before).slice(0, 8).join(' '));
  let smooth = true; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (at(on, x, y).join() !== clean(x, y).join()) smooth = false;
  assert('…every pixel of the panel is now the speckle-free image', smooth);
  assert('…and the page outside the panel is unchanged', (() => { for (let i = 0; i < on.rgba.length; i += 4) { const p = i / 4, x = p % on.width - X0, y = Math.floor(p / on.width) - Y0;
    if ((x < 0 || y < 0 || x >= W || y >= H) && (on.rgba[i] !== before.rgba[i] || on.rgba[i + 1] !== before.rgba[i + 1] || on.rgba[i + 2] !== before.rgba[i + 2])) return false; } return true; })());
  const svgOn = await svgImage();
  const svgDiff = []; for (let i = 0; i < svgOn.data.length; i += 4) for (let c = 0; c < 3; c++) if (svgOn.data[i + c] !== svgBefore.data[i + c]) svgDiff.push(`${(i / 4) % svgOn.width},${Math.floor(i / 4 / svgOn.width)},${c}`);
  assert('SVG: the embedded panel differs from the raw one exactly at the speckles', svgOn.width === W && svgDiff.sort().join() === allSpots.join(), svgDiff.slice(0, 8).join(' '));
  const pdfOn = await pdfImage();
  assert('PDF: the export changes with despeckle on', pdfText(pdfOn) !== pdfText(pdfBefore));
  const pngsOn = await panelPngs();
  assert('Panel PNGs: the merge and each channel change, and the README says despeckled (ImageJ Despeckle)',
    Object.keys(pngsBefore).filter(n => n.endsWith('.png')).every(n => !sameBytes(pngsOn[n], pngsBefore[n])) && (pngsOn.readme.match(/despeckled \(ImageJ Despeckle, 3 x 3 median\)/g) || []).length === 3);

  // ---- reporting ----
  const report = REPORT.buildReport(), entry = report.panels[0];
  assert('Figure report (JSON): each channel says despeckle true', entry.channels.every(c => c.despeckle === true));
  const methods = REPORT.methodsParagraph(report);
  assert('Figure report (Methods): the channels are "despeckled" and the filter is named, with the raw data unchanged',
    (methods.match(/, despeckled\)/g) || []).length === 3 && /ImageJ's Despeckle filter \(a 3 × 3 median; Process > Noise > Despeckle\)/.test(methods) && /the raw data were not changed/.test(methods), methods);
  const md = REPORT.toMarkdown(report), csv = REPORT.toCSV(report).trim().split('\r\n');
  assert('Figure report (Markdown): a Despeckle column, "yes (3 × 3 median)"', /\| Invert \| Despeckle \|/.test(md) && (md.match(/\| no \| yes \(3 × 3 median\) \|/g) || []).length === 3);
  const despeckleColumn = csv[0].split(',').indexOf('despeckle');
  assert('Figure report (CSV): a despeckle column, true', csv[0].split(',')[despeckleColumn - 1] === 'invert' && csv.slice(1).every(line => line.split(',')[despeckleColumn] === 'true' && line.split(',')[despeckleColumn - 1] === 'false'));
  const infoRows = () => Object.fromEntries(INFO.imageInfoRows(raw(), img()));
  assert('Image info: a Despeckle row naming the channels', infoRows().Despeckle === "ImageJ's Despeckle (3 × 3 median) on Red, Green, Blue, for display and export only; the raw data are unchanged", infoRows().Despeckle);
  const embedded = JSON.parse((await MFC_EXPORT.buildSVG()).svg.match(/<metadata id="fluoforge-report">([^<]*)<\/metadata>/)[1]);
  assert('The report embedded in the SVG says it too', embedded.panels[0].channels.every(c => c.despeckle === true));

  // ---- off again: the exact raw pixels ----
  all.click(); await MFC_TIFF.whenIdle();
  assert('Switching it off (the same box) turns every channel off, one more History step', raw().channels.every(c => !c.despeckle) && !all.checked && MFC.getHistory().index === steps + 3);
  const off = await tiffPage();
  assert('TIFF: switched off, the export is byte for byte the one made before despeckle', sameBytes(off.bytes, before.bytes));
  const svgOff = await svgImage();
  assert('SVG: switched off, the embedded panel is the raw one again (the same PNG)', svgOff.href === svgBefore.href);
  assert('PDF: switched off, the export is the same as before despeckle', pdfText(await pdfImage()) === pdfText(pdfBefore));
  const pngsOff = await panelPngs();
  assert('Panel PNGs: switched off, the same files as before', Object.keys(pngsBefore).filter(n => n.endsWith('.png')).every(n => sameBytes(pngsOff[n], pngsBefore[n])));
  assert('The report and Image info say it is off', REPORT.buildReport().panels[0].channels.every(c => c.despeckle === false) && infoRows().Despeckle === 'Off' &&
    !/despeckled/.test(REPORT.methodsParagraph(REPORT.buildReport())));
  const shownPixels = () => { const el = img().getElement(), c = document.createElement('canvas'); c.width = el.width; c.height = el.height; const g = c.getContext('2d'); g.drawImage(el, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
  const rawShown = shownPixels();

  // ---- undo and redo ----
  await MFC.undo(); await MFC_TIFF.whenIdle();
  assert('Undo turns it back on (every channel)', raw().channels.every(c => c.despeckle));
  const shownOn = shownPixels();
  assert('…and the panel on the page shows the despeckled image', shownOn[(20 * W + 20) * 4] === clean(20, 20)[0] && rawShown[(20 * W + 20) * 4] === 255);
  await MFC.undo(); await MFC.undo(); await MFC_TIFF.whenIdle();
  assert('Undo again: channel 1 only, then none', raw().channels.every(c => !c.despeckle));
  assert('…the panel shows the raw pixels exactly', (() => { const s = shownPixels(); return s.length === rawShown.length && s.every((v, i) => v === rawShown[i]); })());
  await MFC.redo(); await MFC_TIFF.whenIdle();
  assert('Redo: channel 1 despeckled again', raw().channels[0].despeckle && !raw().channels[1].despeckle);
  canvas.setActiveObject(img()); MFC.refreshChannelPanel();
  assert('The boxes follow undo and redo', box(0).checked && !box(1).checked && all.indeterminate);

  // ---- save and reopen ----
  const state = MFC_PROJECT.captureState(), savedChannels = state.objects.find(o => o.mfcType === 'mfcImage').display.channels;
  assert('Saved (schema 10 or later), with despeckle: true on channel 1 only (absent when off)', state.schema >= 10 && savedChannels[0].despeckle === true && !('despeckle' in savedChannels[1]) && !('despeckle' in savedChannels[2]));
  const next = MFC_PROJECT.prepareSave(true, 'despeckle'), archive = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
  await MFC_PROJECT.loadProject(new File([archive], 'despeckle.fluoforge')); await MFC_TIFF.whenIdle();
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  assert('Reopened: channel 1 is still despeckled', raw().channels[0].despeckle === true && !raw().channels[1].despeckle);
  const reopened = await tiffPage();
  assert('…and exports as before saving', sameBytes(reopened.bytes, red.bytes));
  canvas.setActiveObject(img()); MFC.refreshChannelPanel();
  box(0).click(); await MFC_TIFF.whenIdle();
  assert('Switched off after reopening: the exact raw pixels (the export made before despeckle)', !raw().channels[0].despeckle && sameBytes((await tiffPage()).bytes, before.bytes));

  // ---- copy and paste of display settings ----
  canvas.setActiveObject(img()); MFC.refreshChannelPanel();
  box(2).click(); await MFC_TIFF.whenIdle();
  DISPLAY.copyDisplaySettings([img()]);
  assert('Copied display settings include despeckle', DISPLAY.copiedDisplaySettings().channels.map(c => c.despeckle).join() === 'false,false,true');
  box(2).click(); await MFC_TIFF.whenIdle();
  DISPLAY.pasteDisplaySettings([img()]); await MFC_TIFF.whenIdle();
  assert('…and pasting them despeckles that channel again', raw().channels.map(c => !!c.despeckle).join() === 'false,false,true');

  // ---- templates and Replace image keep it ----
  const TM = await import(new URL('js/layout/template-model.js', document.baseURI).href);
  const REPLACE = await import(new URL('js/image/replace.js', document.baseURI).href);
  const frameDisplay = TM.templateFromState(MFC_PROJECT.captureState(), 'Despeckle', 'test').objects.find(o => o.mfcType === 'imageFrame').mfcFrameDisplay;
  assert('A template keeps despeckle in the frame\'s channel settings (only where it is on)', frameDisplay.channels[2].despeckle === true && !('despeckle' in frameDisplay.channels[0]));
  const view = { ...raw(), channels: raw().channels.map(c => ({ ...c, despeckle: false })) };
  REPLACE.carrySettings(view, JSON.parse(JSON.stringify(frameDisplay)));
  assert('Replace image (and filling a frame) carries despeckle to the channels of the same name', view.channels.map(c => !!c.despeckle).join() === 'false,false,true');

  // ---- a quick figure: its panels are views of one image ----
  const M = await import(new URL('js/image/montage.js', document.baseURI).href);
  canvas.setActiveObject(img()); MFC.refreshChannelPanel(); box(2).click(); await MFC_TIFF.whenIdle(); // channel 3 off again
  const id = M.quickFigure([img()], { grey: false, mergeFirst: true, gapMm: 0.5, channels: null, merges: [] })[0]; await MFC_TIFF.whenIdle();
  const montage = M.groupParts(id).panels, first = montage[0];
  canvas.setActiveObject(first); MFC.refreshChannelPanel();
  box(1).click(); await MFC_TIFF.whenIdle();
  assert(`A quick figure: despeckling channel 2 on one panel does it on all ${montage.length} panels of the row`, montage.length >= 3 &&
    montage.every(p => MFC.getRegistry()[p.mfcId].rawImage.channels[1].despeckle === true && !MFC.getRegistry()[p.mfcId].rawImage.channels[0].despeckle),
    JSON.stringify(montage.map(p => [p.mfcMontageChannel, MFC.getRegistry()[p.mfcId].rawImage.channels.map(c => !!c.despeckle)])));
  assert('…and the figure report lists it for each of them', REPORT.buildReport().panels.filter(p => p.channels[1].despeckle).length >= montage.length);

  // ---- restoring a state where it is off turns it off, also on a just-imported image ----
  // (Its channels are then the decoded file's own objects, which states are rebuilt from.)
  await MFC_PROJECT.createProject({ name: 'despeckle-restore', width: 200, height: 120, unit: 'px', dpi: 300 });
  await MFC.importFiles([new File([png], 'fresh.png', { type: 'image/png' })]); await MFC_TIFF.whenIdle();
  const CH = await import(new URL('js/image/channels.js', document.baseURI).href);
  const offState = MFC_PROJECT.captureState();
  CH.setDespeckle([img()], null, true); await MFC_TIFF.whenIdle();
  const onState = MFC_PROJECT.captureState();
  await MFC_PROJECT.restoreState(offState, { resetHistory: false }); await MFC_TIFF.whenIdle();
  assert('Restoring a state saved with despeckle off turns it off (undo, duplicate, paste and versions rebuild images from states)', raw().channels.every(c => !c.despeckle),
    raw().channels.map(c => c.despeckle).join());
  await MFC_PROJECT.restoreState(onState, { resetHistory: false }); await MFC_TIFF.whenIdle();
  assert('…and one saved with it on turns it on', raw().channels.every(c => c.despeckle === true));
  await MFC_PROJECT.restoreState(offState, { resetHistory: false }); await MFC_TIFF.whenIdle();
  assert('…and off again', raw().channels.every(c => !c.despeckle));

  // ---- a large 16-bit image: worker bands, main thread, and ImageJ's plane ----
  const BW = 600, BH = 520;
  const tiff = (() => {
    const ifd = 8, data = ifd + 2 + 9 * 12 + 4, buf = new ArrayBuffer(data + BW * BH * 2), dv = new DataView(buf);
    dv.setUint16(0, 0x4949); dv.setUint16(2, 42, true); dv.setUint32(4, ifd, true);
    let p = ifd; dv.setUint16(p, 9, true); p += 2;
    const tag = (id, type, value) => { dv.setUint16(p, id, true); dv.setUint16(p + 2, type, true); dv.setUint32(p + 4, 1, true); if (type === 3) dv.setUint16(p + 8, value, true); else dv.setUint32(p + 8, value, true); p += 12; };
    tag(256, 4, BW); tag(257, 4, BH); tag(258, 3, 16); tag(259, 3, 1); tag(262, 3, 1); tag(273, 4, data); tag(277, 3, 1); tag(278, 4, BH); tag(279, 4, BW * BH * 2);
    dv.setUint32(p, 0, true);
    // A ramp with speckles inside the image (on an edge, ImageJ's repeated edge pixel would also move its neighbours' median).
    for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) dv.setUint16(data + (y * BW + x) * 2, x > 0 && y > 0 && x < BW - 1 && y < BH - 1 && (x * 37 + y * 11) % 97 === 0 ? 65000 : 500 + 6 * x, true);
    return new File([buf], 'large-16bit.tif', { type: 'image/tiff' });
  })();
  const big = await MFC_TIFF.decodeFile(tiff), plane = big.channels[0].data, planeCopy = plane.slice();
  Object.assign(big.channels[0], { min: 0, max: 5000, color: 'grey', enabled: true });
  const pixelsOf = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  const rawComposite = pixelsOf(await MFC_TIFF.composite(big, 1));
  big.channels[0].despeckle = true;
  const workerComposite = pixelsOf(await MFC_TIFF.composite(big, 1));
  const imagej = { ...big, channels: [{ ...big.channels[0], despeckle: false, data: CORE.despeckle(plane, BW, BH) }] };
  const expected = pixelsOf(await MFC_TIFF.composite(imagej, 1));
  const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  assert(`A ${BW} × ${BH} 16-bit image (composited in ${MFC_TIFF.workerCount} worker bands) shows exactly the composite of the despeckled plane`, MFC_TIFF.workerActive && equal(workerComposite, expected));
  MFC_TIFF.useWorker = false;
  let mainComposite;
  try { mainComposite = pixelsOf(await MFC_TIFF.composite(big, 1)); } finally { MFC_TIFF.useWorker = true; }
  assert('…and so does the main thread (no worker)', equal(mainComposite, expected));
  let changed = 0, outside = 0;
  for (let i = 0; i < BW * BH; i++) if (rawComposite[i * 4] !== mainComposite[i * 4]) { changed++; if (planeCopy[i] !== 65000) outside++; }
  assert(`…which differs from the raw display only at the speckles (${changed} pixels)`, changed > 100 && outside === 0, `${outside} pixels changed outside the speckles`);
  assert('…and the raw plane is not changed', plane.every((v, i) => v === planeCopy[i]));
  big.channels[0].despeckle = false;
  assert('Off again: the raw display exactly', equal(pixelsOf(await MFC_TIFF.composite(big, 1)), rawComposite));
  return { checks };
}
