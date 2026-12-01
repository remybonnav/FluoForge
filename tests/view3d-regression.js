/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* PI-T15: a 3D view from a Z stack. On a 2-channel, 6-slice 16-bit hyperstack (0.5 µm/px, Z step 2 µm), 2100 px
   wide so its on-screen preview is smaller than its exports:
   - "Add 3D view" makes a linked panel next to the stack, in one History step;
   - acceptance: at 0° it renders the same as the maximum projection (the same exported pixels); other angles
     are reproducible (the same bytes after other angles, after save and reopen, with or without workers); exports
     are rendered from source data (the panel's full-resolution export equals an independent render of the raw
     planes, not the smaller preview);
   - depth to scale from the Z step and pixel size (and a warning, Image info and the figure check when not);
     the horizontal axis; blending, re-rendered from the display range; undo; the comparison link;
   - the figure report (JSON, Methods, Markdown, CSV) and Image info say how the view was made;
   - the controls: titles, keyboard, shown only for 3D views; series and Replace image refuse a 3D view. */
async function runView3DRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas(), $ = id => document.getElementById(id);
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const idle = async () => { await MFC_TIFF.whenIdle(); await frame(); await MFC_TIFF.whenIdle(); };
  const V = await import(new URL('js/image/volume-model.js', document.baseURI).href);
  const V3 = await import(new URL('js/image/view3d.js', document.baseURI).href);
  const REPORT = await import(new URL('js/ui/figure-report.js', document.baseURI).href);
  const INFO = await import(new URL('js/ui/image-info.js', document.baseURI).href);
  const PANELS = await import(new URL('js/ui/export-panels.js', document.baseURI).href);
  const SERIES = await import(new URL('js/image/series.js', document.baseURI).href);
  const CHECK = await import(new URL('js/ui/figure-check.js', document.baseURI).href);
  window.focus();
  const toasts = [], errors = [];
  const toast = MFC_UI.toast, report = MFC_ERRORS.report;
  MFC_UI.toast = m => { toasts.push(m); toast(m); };
  MFC_ERRORS.report = (e, o) => { errors.push((o && o.title ? o.title + ': ' : '') + e.message); report(e, o); };

  // ---- the stack: a ring (channel 1) and a bar that moves with Z (channel 2) ----
  const W = 2100, H = 40, C = 2, Z = 6;
  const tiff = (() => {
    const pages = [];
    for (let z = 0; z < Z; z++) for (let c = 0; c < C; c++) {
      const p = new Uint16Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const dx = (x % 300) - 150, dy = y - 20, r = Math.sqrt(dx * dx + dy * dy);
        p[y * W + x] = c === 0 ? (Math.abs(r - 12 - z) < 2 ? 3000 + 50 * z : 100 + ((x * 7 + y * 3 + z) % 13)) : ((x % 300) > 40 + z * 30 && (x % 300) < 60 + z * 30 && y > 10 && y < 30 ? 3500 : 50);
      }
      pages.push(p);
    }
    const header = `ImageJ=1.54p\nimages=${C * Z}\nchannels=${C}\nslices=${Z}\nhyperstack=true\nmode=composite\nspacing=2\nunit=micron\nmin=0\nmax=4000\n`;
    const desc = new TextEncoder().encode(header + '\0'), tags = 11, ifdSize = 2 + tags * 12 + 4, planeBytes = W * H * 2;
    let size = 8 + desc.length; const rational = size; size += 8;
    const layout = pages.map(() => { const ifd = size; size += ifdSize; const data = size; size += planeBytes; return { ifd, data }; });
    const buf = new ArrayBuffer(size), dv = new DataView(buf), u8 = new Uint8Array(buf);
    u8.set([0x49, 0x49]); dv.setUint16(2, 42, true); dv.setUint32(4, layout[0].ifd, true); u8.set(desc, 8);
    dv.setUint32(rational, 2, true); dv.setUint32(rational + 4, 1, true); // 2 px per µm
    pages.forEach((page, i) => {
      const { ifd, data } = layout[i]; let p = ifd; dv.setUint16(p, tags, true); p += 2;
      const tag = (id, type, count, value) => { dv.setUint16(p, id, true); dv.setUint16(p + 2, type, true); dv.setUint32(p + 4, count, true); if (type === 3 && count === 1) dv.setUint16(p + 8, value, true); else dv.setUint32(p + 8, value, true); p += 12; };
      tag(256, 4, 1, W); tag(257, 4, 1, H); tag(258, 3, 1, 16); tag(259, 3, 1, 1); tag(262, 3, 1, 1); tag(270, 2, desc.length, 8);
      tag(273, 4, 1, data); tag(277, 3, 1, 1); tag(278, 4, 1, H); tag(279, 4, 1, planeBytes); tag(282, 5, 1, rational);
      dv.setUint32(p, i + 1 < pages.length ? layout[i + 1].ifd : 0, true);
      new Uint16Array(buf, data, W * H).set(page);
    });
    return new File([buf], 'rings.tif', { type: 'image/tiff' });
  })();

  try {
    await MFC_PROJECT.createProject({ name: '3d', width: 4500, height: 400, unit: 'px', dpi: 300 });
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    await MFC.importFiles([tiff]); await idle();
    const stackPanel = canvas.getObjects().find(o => o.mfcType === 'mfcImage'), stackEntry = MFC.getRegistry()[stackPanel.mfcId];
    // One page pixel per source pixel (its preview is smaller: 1 / workingScale page px per preview px).
    stackPanel.set({ originX: 'left', originY: 'top', left: 20, top: 20, scaleX: 1 / stackEntry.workingScale, scaleY: 1 / stackEntry.workingScale }); stackPanel.setCoords();
    canvas.setActiveObject(stackPanel); MFC.refreshChannelPanel(); MFC.pushHistory();
    assert('Setting up: a 2-channel, 6-slice 16-bit stack, 0.5 µm/px, Z step 2 µm, shown as a maximum projection, previewed smaller than it is',
      stackEntry.rawImage.stack.sizeZ === Z && stackEntry.rawImage.zMode === 'max' && stackEntry.rawImage.voxelSizeUm === 0.5 && stackEntry.workingScale < 1);

    // ---- the button and the panel ----
    const add = $('ch-add-view3d');
    assert('A Z stack shows "Add 3D view", with a title saying what it makes', !add.classList.contains('hidden') && /3D view/.test(add.title) && /depth to scale/.test(add.title) && add.tabIndex >= 0);
    const steps = MFC.getHistory().index;
    add.click();
    for (let i = 0; i < 100 && canvas.getObjects().filter(o => o.mfcType === 'mfcImage').length < 2; i++) await frame();
    await idle();
    const view = canvas.getObjects().filter(o => o.mfcType === 'mfcImage')[1], raw = () => MFC.getRegistry()[view.mfcId].rawImage;
    assert('"Add 3D view" adds one panel, a view of the same file, in one History step', !!view && MFC.getHistory().index === steps + 1 && !errors.length &&
      MFC.getRegistry()[view.mfcId].sourceId === stackEntry.sourceId, errors.join(' | '));
    assert('…to the right of the stack, at the same print scale, selected, linked to it in a comparison group',
      view.left > stackPanel.left + stackPanel.getScaledWidth() && Math.abs(view.top - stackPanel.top) < 0.5 && Math.abs(view.scaleX * MFC.getRegistry()[view.mfcId].workingScale - 1) < 1e-9 &&
      canvas.getActiveObject() === view && Number.isInteger(view.mfcCompareGroup) && view.mfcCompareGroup === stackPanel.mfcCompareGroup);
    let info = raw().view3dInfo;
    const widthAt = (angle, spacing = 4) => V.outLength(W, Z, spacing, angle);
    assert('By default: maximum intensity, 30° about the vertical axis, depth to scale (2 µm ÷ 0.5 µm = 4 px per slice)',
      info.mode === 'max' && info.angle === 30 && info.axis === 'y' && info.toScale && info.spacing === 4 && raw().width === widthAt(30) && raw().height === H, JSON.stringify(info));
    assert('The 3D view section shows its settings and depth; the Z display controls are not shown for it',
      !$('channel-view3d').classList.contains('hidden') && $('ch-view3d-mode').value === 'max' && $('ch-view3d-axis').value === 'y' && $('ch-view3d-angle-val').value === '30' &&
      /Depth to scale: 4 px per slice/.test($('ch-view3d-info').textContent) && $('channel-stack').classList.contains('hidden') && $('ch-view3d-opacity-row').classList.contains('hidden'),
      $('ch-view3d-info').textContent);

    // Exports of each panel at source resolution (Export ▸ Export panels): their merge PNGs, decoded.
    const merges = async () => {
      const zip = await JSZip.loadAsync((await PANELS.buildPanelsZip()).blob), out = [];
      for (const name of Object.keys(zip.files).filter(n => /_merge\.png$/.test(n)).sort()) {
        const bmp = await createImageBitmap(await zip.file(name).async('blob')), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
        const g = c.getContext('2d'); g.drawImage(bmp, 0, 0); out.push({ name, width: c.width, height: c.height, data: g.getImageData(0, 0, c.width, c.height).data });
      }
      return out;
    };
    const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    const setAngle = async v => { $('ch-view3d-angle-val').value = String(v); $('ch-view3d-angle-val').dispatchEvent(new Event('change')); await idle(); };

    // ---- acceptance: at 0° the same as the maximum projection ----
    canvas.setActiveObject(view); MFC.refreshChannelPanel();
    await setAngle(0);
    let m = await merges();
    assert('At 0° the 3D view is the stack\'s size', raw().width === W && raw().height === H && view.width === Math.round(W * MFC.getRegistry()[view.mfcId].workingScale));
    assert('At 0° the 3D view exports exactly the maximum projection: the same pixels as the stack panel (Export panels, at source resolution)',
      m.length === 2 && m[0].width === W && m[1].width === W && equal(m[0].data, m[1].data), m.map(x => `${x.name} ${x.width}×${x.height}`).join(', '));
    const mip = await MFC_TIFF.composite(stackEntry.rawImage, 1), ownView = await MFC_TIFF.composite(raw(), 1);
    assert('…and the same composite as the maximum projection, pixel for pixel', equal(mip.getContext('2d').getImageData(0, 0, W, H).data, ownView.getContext('2d').getImageData(0, 0, W, H).data));

    // ---- acceptance: other angles reproducible, exports from source data ----
    await setAngle(30);
    const pixelsOf = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    m = await merges();
    const at30 = m.find(x => x.width !== W);
    // An independent render of the raw planes (js/image/volume-model.js), composited with the panel's settings.
    const planes = c => stackEntry.rawImage.stack.planes[c][0];
    const independent = { ...raw(), view3d: undefined, stack: undefined, channels: raw().channels.map((ch, c) => ({ ...ch, data: V.renderVolume(planes(c), W, H, { axis: 'y', angle: 30, spacing: 4 }).data })) };
    independent.width = widthAt(30); independent.height = H;
    const expected = pixelsOf(await MFC_TIFF.composite(independent, 1));
    assert(`At 30° the panel exports at full resolution (${widthAt(30)} × ${H} px, not its ${view.width} px preview)`, at30 && at30.width === widthAt(30) && at30.height === H && view.width < at30.width,
      JSON.stringify(m.map(x => [x.width, x.height])));
    const viaPNG = async canvasEl => { const bmp = await createImageBitmap(await new Promise(r => canvasEl.toBlob(r, 'image/png'))), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
      const g = c.getContext('2d'); g.drawImage(bmp, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
    const independentCanvas = await MFC_TIFF.composite(independent, 1);
    assert('…its full-resolution planes are exactly an independent render of the raw planes (rendered from source data)',
      raw().channels.every((ch, c) => equal(ch.data, independent.channels[c].data)) && equal(pixelsOf(await MFC_TIFF.composite(raw(), 1)), expected));
    const geo = REPORT.panelGeometry(view);
    assert('…and so is its exported PNG (Export panels), pixel for pixel (its region exactly the whole view)', equal(at30.data, await viaPNG(independentCanvas)) &&
      geo.region.width === widthAt(30) && geo.region.height === H, JSON.stringify(geo.region));
    const page = async () => { const out = await MFC_EXPORT.buildTIFF({ page: 0 }), buf = await out.blob.arrayBuffer(), ifds = UTIF.decode(buf); UTIF.decodeImage(buf, ifds[0]); return { rgba: UTIF.toRGBA8(ifds[0]), width: ifds[0].width, bytes: new Uint8Array(buf) }; };
    const region = (p, left, top, w, h) => { const out = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) out.set(p.rgba.subarray(((top + y) * p.width + left) * 4, ((top + y) * p.width + left + w) * 4), y * w * 4); return out; };
    // On the page at exactly one page px per source px (its preview's rounding would otherwise be resampled).
    view.set({ left: Math.round(view.left), top: Math.round(view.top), scaleX: raw().width / view.width, scaleY: raw().height / view.height }); view.setCoords(); MFC.pushHistory();
    const tiff30 = await page();
    const expectedRGB = (() => { const out = new Uint8Array(expected.length); out.set(expected); return out; })();
    assert('…and so is the TIFF page export, pixel for pixel where the panel is', equal(region(tiff30, view.left, view.top, widthAt(30), H), expectedRGB));
    await setAngle(55); await setAngle(-120); await setAngle(30);
    m = await merges();
    assert('The same angle gives the same bytes again, after other angles (55°, −120°)', equal(m.find(x => x.width !== W).data, at30.data) && equal((await page()).bytes, tiff30.bytes));
    MFC_TIFF.useWorker = false;
    try {
      raw().stack.views3d.clear();
      await setAngle(31); await setAngle(30);
      assert('…and without the compositing workers (main thread), the same bytes', equal((await page()).bytes, tiff30.bytes));
    } finally { MFC_TIFF.useWorker = true; }

    // ---- depth to scale ----
    canvas.setActiveObject(view); MFC.refreshChannelPanel();
    $('ch-zstep').value = '3'; $('ch-zstep').dispatchEvent(new Event('change')); await idle();
    assert('A Z step of 3 µm typed on the view: 6 px per slice, and the view widens accordingly', raw().view3dInfo.spacing === 6 && raw().width === widthAt(30, 6) && view.mfcZStepUm === 3 &&
      Math.abs(view.width - Math.round(widthAt(30, 6) * MFC.getRegistry()[view.mfcId].workingScale)) <= 1, `${raw().width} vs ${widthAt(30, 6)}; panel ${view.width}`);
    await MFC.undo(); await idle();
    const restoredView = canvas.getObjects().filter(o => o.mfcType === 'mfcImage')[1], rawNow = MFC.getRegistry()[restoredView.mfcId].rawImage;
    assert('Undo brings back the 2 µm Z step and the narrower view', rawNow.view3dInfo.spacing === 4 && rawNow.width === widthAt(30) && restoredView.mfcZStepUm === undefined, `${rawNow.view3dInfo.spacing} ${rawNow.width}`);
    canvas.setActiveObject(restoredView); MFC.refreshChannelPanel();
    $('ch-pixelsize').value = ''; $('ch-pixelsize').dispatchEvent(new Event('change')); await idle();
    const unscaled = MFC.getRegistry()[restoredView.mfcId].rawImage;
    assert('Without a pixel size the depth is not to scale (1 px per slice), and the section says so', !unscaled.view3dInfo.toScale && unscaled.view3dInfo.spacing === 1 && unscaled.width === widthAt(30, 1) &&
      /Depth not to scale/.test($('ch-view3d-info').textContent), $('ch-view3d-info').textContent);
    const findings = CHECK.checkFigure();
    assert('…the figure check warns about it', findings.some(f => f.rule === 'view3d-depth' && f.objects.includes(restoredView.mfcId) && /not to scale/.test(f.message)));
    assert('…and Image info too', /Not to scale/.test(Object.fromEntries(INFO.imageInfoRows(unscaled, restoredView))['3D depth']));
    await MFC.undo(); await idle();
    let v3 = canvas.getObjects().filter(o => o.mfcType === 'mfcImage')[1];
    assert('Undo brings the pixel size and the depth back', MFC.getRegistry()[v3.mfcId].rawImage.view3dInfo.toScale && MFC.getRegistry()[v3.mfcId].rawImage.voxelSizeUm === 0.5);

    // ---- the horizontal axis, blending, the link ----
    canvas.setActiveObject(v3); MFC.refreshChannelPanel();
    $('ch-view3d-axis').value = 'x'; $('ch-view3d-axis').dispatchEvent(new Event('change')); await idle();
    v3 = canvas.getActiveObject();
    let r3 = MFC.getRegistry()[v3.mfcId].rawImage;
    assert('About the horizontal axis the view keeps its width and its height takes the depth', r3.width === W && r3.height === V.outLength(H, Z, 4, 30));
    $('ch-view3d-mode').value = 'blend'; $('ch-view3d-mode').dispatchEvent(new Event('change')); await idle();
    r3 = MFC.getRegistry()[v3.mfcId].rawImage;
    const blended = r3.channels[0].data;
    assert('Blending gives float planes, and shows its opacity control', blended instanceof Float32Array && r3.view3dInfo.mode === 'blend' && !$('ch-view3d-opacity-row').classList.contains('hidden'));
    const row = document.querySelector('#channel-list .channel-row'), maxField = row.querySelector('.ch-max-val');
    maxField.value = '2000'; maxField.dispatchEvent(new Event('change')); await idle();
    r3 = MFC.getRegistry()[v3.mfcId].rawImage;
    assert('Blending follows the display range: a new max renders the view again', r3.channels[0].data !== blended && r3.channels[0].max === 2000);
    assert('The range edit reaches the stack panel too (comparison group)', MFC.getRegistry()[stackPanel.mfcId].rawImage.channels[0].max === 2000);

    // ---- report, Image info ----
    const rep = REPORT.buildReport(), entry = rep.panels.find(p => p.projection && p.projection.mode === '3d');
    assert('Figure report (JSON): the view\'s rendering, axis, angle, opacity, slices, Z step, pixel size and depth scale; the source is the stack',
      entry && entry.projection.rendering === 'blending' && entry.projection.axis === 'horizontal' && entry.projection.angleDeg === 30 && entry.projection.opacity === 0.5 &&
      entry.projection.firstSlice === 1 && entry.projection.lastSlice === Z && entry.projection.zStepUm === 2 && entry.projection.pixelSizeUm === 0.5 && entry.projection.depthPxPerSlice === 4 &&
      entry.projection.depthToScale === true && entry.source.width === W && entry.source.height === H && entry.source.sizeZ === Z, JSON.stringify(entry && entry.projection));
    const methods = REPORT.methodsParagraph(rep);
    assert('Figure report (Methods): the panel is a 3D view, and how 3D views were rendered', /as a 3D view \(blending, opacity 50 %\) of Z slices 1–6, turned 30° about the horizontal axis, depth to scale \(4 px per slice\)/.test(methods) &&
      /rendered from the raw planes of the Z stack by orthographic projection with linear interpolation/.test(methods), methods);
    const md = REPORT.toMarkdown(rep), csv = REPORT.toCSV(rep).trim().split('\r\n');
    assert('Figure report (Markdown and CSV): the view\'s settings', /\| Z \/ T \| 3D view \(blending/.test(md) && csv[0].endsWith(',view_rendering,view_axis,view_angle_deg,view_opacity,view_depth_px_per_slice,view_depth_to_scale') &&
      csv.slice(1).some(l => l.endsWith(',blending,horizontal,30,0.5,4,true')));
    const rows = Object.fromEntries(INFO.imageInfoRows(r3, v3));
    assert('Image info: the stack\'s own size, the 3D view and its depth', rows.Dimensions === `${W} × ${H} px` && /^Blending \(opacity 50 %\), 30° about the horizontal axis/.test(rows['3D view']) && /To scale: 4 px per slice/.test(rows['3D depth']), JSON.stringify(rows));

    // ---- save and reopen: the same bytes ----
    $('ch-view3d-mode').value = 'max'; $('ch-view3d-mode').dispatchEvent(new Event('change')); await idle();
    $('ch-view3d-axis').value = 'y'; $('ch-view3d-axis').dispatchEvent(new Event('change')); await idle();
    const before = await page(), state = MFC_PROJECT.captureState();
    const saved = state.objects.find(o => o.mfcId === canvas.getActiveObject().mfcId).display.view3d;
    assert('Saved (schema 11 or later) with the view\'s settings', state.schema >= 11 && saved.mode === 'max' && saved.axis === 'y' && saved.angle === 30 && saved.opacity === 0.5 && saved.tIndex === 0, JSON.stringify(saved));
    const next = MFC_PROJECT.prepareSave(true, '3d'), archive = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
    await MFC_PROJECT.loadProject(new File([archive], '3d.fluoforge')); await idle();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    const reopened = canvas.getObjects().filter(o => o.mfcType === 'mfcImage')[1];
    assert('Reopened: the 3D view, rendered again from the raw planes, exports the same bytes', reopened && MFC.getRegistry()[reopened.mfcId].rawImage.view3dInfo.angle === 30 && equal((await page()).bytes, before.bytes));

    // ---- refusals, controls ----
    assert('A series montage of a 3D view is refused (make it from the stack)', /is a 3D view/.test(SERIES.seriesRefusal(reopened, 'z') || ''));
    let refused = '';
    try { await (await import(new URL('js/image/replace.js', document.baseURI).href)).replaceImage(reopened, tiff, { carry: false }); } catch (e) { refused = e.message; }
    assert('Replace image refuses a 3D view', /is a 3D view/.test(refused), refused);
    assert('A 3D view of a 3D view is refused', /already a 3D view/.test(V3.view3dRefusal(reopened)));
    canvas.setActiveObject(reopened); MFC.refreshChannelPanel();
    const controls = ['ch-view3d-mode', 'ch-view3d-axis', 'ch-view3d-angle', 'ch-view3d-angle-val', 'ch-view3d-opacity', 'ch-view3d-opacity-val'].map($);
    assert('Every 3D view control has a title and takes keyboard focus', controls.every(el => (el.title || el.closest('label').title) && el.tabIndex >= 0 && !el.disabled) &&
      (() => { $('ch-view3d-angle-val').focus(); return document.activeElement === $('ch-view3d-angle-val'); })());
    canvas.setActiveObject(canvas.getObjects().find(o => o.mfcType === 'mfcImage')); MFC.refreshChannelPanel();
    assert('A plain stack panel hides the 3D view section and shows its Z display', $('channel-view3d').classList.contains('hidden') && !$('channel-stack').classList.contains('hidden'));
  } finally {
    MFC_UI.toast = toast; MFC_ERRORS.report = report; MFC_TIFF.useWorker = true;
  }
  return { checks };
}
