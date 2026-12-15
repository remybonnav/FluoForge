/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P6-T7b: a transparent gap and corner for orthogonal views. On a synthetic 2-channel, 8-slice 16-bit stack (as
   ortho-gap-regression), with a red square behind the panel's empty corner only (the gaps are over the white page):
   - the Orthogonal views section has "Transparent gap and corner", off by default (title, keyboard, four themes);
   - ticked: nothing is drawn over the gap and corner and the panel's picture is transparent there, so the red square
     shows in the corner and the page in the gaps; one History step (undo, redo); the colour field and its palette
     are greyed out, the colour kept for when it is unticked; the views' pixels are unchanged; also while exploring,
     after a new gap, and on a pasted copy;
   - SVG: no gap rectangles, the embedded picture transparent exactly there (still the exact composite); the rendered
     PDF shows the square in the corner and white in the gaps; TIFF too, or transparent with a transparent background;
   - saved as display.ortho.gapTransparent (schema 15), reopened the same; the 0.1.90 fixture opens filled, the 0.1.92
     fixture transparent. */
async function runOrthoTransparentRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas(), $ = id => document.getElementById(id);
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const idle = async () => { await MFC_TIFF.whenIdle(); await frame(); await MFC_TIFF.whenIdle(); await frame(); };
  const O = await import(new URL('js/image/ortho.js', document.baseURI).href);
  const M = await import(new URL('js/image/ortho-model.js', document.baseURI).href);
  const EX = await import(new URL('js/image/ortho-explore.js', document.baseURI).href);
  const errors = [], report = MFC_ERRORS.report;
  MFC_ERRORS.report = (e, o) => { errors.push((o && o.title ? o.title + ': ' : '') + e.message); report(e, o); };

  // ---- the stack ----
  const W = 40, H = 30, C = 2, Z = 8, T = 1, D = 16, GAP = 10;
  const code = (x, y, z, t) => x + 64 * y + 2048 * z + 16384 * t;
  const voxel = (c, x, y, z, t) => (c === 0 ? code(x, y, z, t) : 65535 - code(x, y, z, t));
  const tiff = (() => {
    const pages = [];
    for (let t = 0; t < T; t++) for (let z = 0; z < Z; z++) for (let c = 0; c < C; c++) {
      const p = new Uint16Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) p[y * W + x] = voxel(c, x, y, z, t);
      pages.push(p);
    }
    const header = `ImageJ=1.54p\nimages=${C * Z * T}\nchannels=${C}\nslices=${Z}\nframes=${T}\nhyperstack=true\nmode=composite\nspacing=1\nunit=micron\nmin=0\nmax=65535\n`;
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
      new Uint8Array(buf, data, planeBytes).set(new Uint8Array(page.buffer));
    });
    return new File([buf], 'xyz.tif', { type: 'image/tiff' });
  })();

  const views = () => canvas.getObjects().filter(o => o.mfcType === 'mfcImage');
  const rawOf = p => MFC.getRegistry()[p.mfcId].rawImage;
  const orthos = () => views().filter(o => rawOf(o).ortho), ortho = () => orthos()[0], raw = () => rawOf(ortho()), settings = (p = ortho()) => rawOf(p).orthoInfo.settings;
  const select = img => { canvas.discardActiveObject(); canvas.setActiveObject(img); MFC.refreshChannelPanel(); };
  const typed = async (id, value) => { $(id).value = String(value); $(id).dispatchEvent(new Event('change')); await idle(); };
  const tick = async on => { const f = $('ch-ortho-gap-transparent'); f.checked = on; f.dispatchEvent(new Event('change', { bubbles: true })); await idle(); };
  const pick = async value => { const f = $('ch-ortho-gap-color'); f.value = value; f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('change', { bubbles: true })); await idle(); };
  const steps = () => MFC.getHistory().index;
  const planes = () => raw().channels.map(ch => ch.data.slice());
  const equal = (a, b) => a.length === b.length && Array.prototype.every.call(a, (v, i) => v === b[i]);
  const samePlanes = before => raw().channels.every((ch, c) => equal(ch.data, before[c]));
  const hex = rgb => '#' + rgb.slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join('');
  const near = (rgb, color, tol = 3) => [1, 3, 5].every((k, i) => Math.abs(rgb[i] - parseInt(color.slice(k, k + 2), 16)) <= tol);
  /** Page points (document px) in the middle of: the gap right of XY, the gap below XY, the corner, and XY. */
  const spots = (p = ortho()) => {
    const m = p.calcTransformMatrix(), L = rawOf(p).orthoInfo.layout, k = rawOf(p).width / p.width;
    const at = (sx, sy) => fabric.util.transformPoint(new fabric.Point(sx / k - p.width / 2, sy / k - p.height / 2), m);
    return { right: at(L.W + L.gap / 2, L.H / 2), below: at(L.W / 2, L.H + L.gap / 2), corner: at(L.W + L.gap + L.D / 2, L.H + L.gap + L.D / 2), xy: at(5.5, 3.5) };
  };
  const ZM = await import(new URL('js/core/zoom.js', document.baseURI).href);
  /** The colour on the canvas at a page point, brought into view first (the canvas is the visible area). */
  const onPage = pt => { ZM.scrollToAnchor({ doc: pt, view: { x: canvas.getWidth() / 2, y: canvas.getHeight() / 2 } }); canvas.renderAll(); const v = canvas.viewportTransform, r = canvas.getRetinaScaling ? canvas.getRetinaScaling() : 1;
    return Array.from(canvas.getContext().getImageData(Math.round((pt.x * v[0] + v[4]) * r), Math.round((pt.y * v[3] + v[5]) * r), 1, 1).data); };
  /** The square shows in the corner, the white page in both gaps. */
  const seeThrough = (at, s = spots()) => near(at(s.corner), '#ff0000', 6) && near(at(s.right), '#ffffff', 6) && near(at(s.below), '#ffffff', 6);
  const seen = (at, s = spots()) => JSON.stringify([s.right, s.below, s.corner, s.xy].map(pt => hex(at(pt))));

  try {
    await MFC_PROJECT.createProject({ name: 'ortho transparent', width: 900, height: 600, unit: 'px', dpi: 300 });
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    await MFC.importFiles([tiff]); await idle();
    const stackPanel = views()[0];
    stackPanel.set({ originX: 'left', originY: 'top', left: 20, top: 20, scaleX: 4, scaleY: 4 }); stackPanel.setCoords();
    select(stackPanel); MFC.pushHistory();
    $('ch-add-ortho').click();
    for (let i = 0; i < 100 && !ortho(); i++) await frame();
    await idle();
    ortho().set({ left: 300, top: 40 }); ortho().setCoords(); await idle();
    // A red square behind the corner only, just under the panel.
    const c0 = spots().corner;
    const square = new fabric.Rect({ originX: 'center', originY: 'center', left: c0.x, top: c0.y, width: 24, height: 24, fill: '#ff0000', strokeWidth: 0 });
    Object.assign(square, { mfcId: 'ortho-square', mfcType: 'shape', mfcShapeKind: 'rect' });
    const sq = () => canvas.getObjects().find(o => o.mfcId === 'ortho-square'); // History rebuilds it
    canvas.add(square); canvas.moveTo(square, canvas.getObjects().indexOf(ortho()));
    MFC.pushHistory(); select(ortho()); await idle();
    const field = $('ch-ortho-gap-transparent'), colour = $('ch-ortho-gap-color');
    const palette = () => [...colour.closest('label').nextElementSibling.querySelectorAll('button')];

    // ---- the control, off by default ----
    assert('The Orthogonal views section has "Transparent gap and corner", a checkbox, off by default, after the gap and corner colour',
      field && field.type === 'checkbox' && !field.checked && settings().gapTransparent === false && field.closest('label').textContent.trim() === 'Transparent gap and corner' &&
      field.closest('#channel-ortho') && (field.compareDocumentPosition(colour) & Node.DOCUMENT_POSITION_PRECEDING) && !colour.disabled && palette().every(b => !b.disabled));
    assert('…with a title saying what shows there and that the colour is kept', /nothing is drawn there/.test(field.closest('label').title) && /behind the panel/.test(field.closest('label').title) && /colour is kept/.test(field.closest('label').title));
    window.focus(); field.focus(); if (document.activeElement !== field) { await frame(); field.focus(); await frame(); }
    assert('…it takes keyboard focus and is in the Tab order', document.activeElement === field && field.tabIndex >= 0, document.activeElement && document.activeElement.id);
    field.blur();
    assert('Filled (black) by default: the square and the page are hidden', [spots().right, spots().below, spots().corner].every(pt => near(onPage(pt), '#000000', 8)), seen(onPage));
    await pick('#ff00ff');
    const xyBefore = onPage(spots().xy), before = planes(), picture = ortho().getElement();

    // ---- ticked ----
    let step = steps();
    await tick(true);
    assert('Ticked, in one History step: the red square shows through the corner and the white page through the gaps',
      seeThrough(onPage) && steps() === step + 1 && settings().gapTransparent === true && !errors.length, seen(onPage) + errors.join());
    assert('…nothing is drawn over them (no fill), and the panel\'s picture is transparent exactly there', O.gapFillOf(ortho()) === null && !!raw().orthoInfo.mask &&
      equal(raw().orthoInfo.mask, M.gapMask(raw().orthoInfo.layout)) && ortho().getElement() !== picture);
    assert('…the views are unchanged on the page, and every pixel of both channels is unchanged', equal(onPage(spots().xy), xyBefore) && samePlanes(before), `${onPage(spots().xy)} vs ${xyBefore}`);
    assert('…the colour field and its palette are greyed out, the colour kept', colour.disabled && palette().length > 0 && palette().every(b => b.disabled) && settings().gapColor === '#ff00ff' && colour.value === '#ff00ff');
    step = steps();
    await tick(false);
    assert('Unticked: the gap and corner in their colour (magenta) again, one History step, the field usable again',
      [spots().right, spots().below, spots().corner].every(pt => near(onPage(pt), '#ff00ff')) && steps() === step + 1 && !colour.disabled && palette().every(b => !b.disabled) && !raw().orthoInfo.mask, seen(onPage));
    await tick(true);
    await MFC.undo(); await idle(); select(ortho()); await idle();
    assert('Undo: magenta again, the box unticked', settings().gapTransparent === false && !field.checked && near(onPage(spots().corner), '#ff00ff'), seen(onPage));
    await MFC.redo(); await idle(); select(ortho()); await idle();
    assert('Redo: transparent again, the box ticked', settings().gapTransparent === true && field.checked && colour.disabled && seeThrough(onPage), seen(onPage));

    // ---- a new gap, and exploring ----
    const at = ortho().getPointByOrigin('left', 'top');
    await typed('ch-ortho-gap', 4);
    for (let i = 0; i < 50 && ortho().width !== ortho().getElement().width; i++) await idle();
    ortho().set({ left: ortho().left + (at.x - ortho().getPointByOrigin('left', 'top').x) }); ortho().setCoords();
    sq().set({ left: spots().corner.x, top: spots().corner.y }); sq().setCoords();
    assert('A gap of 4 px: still transparent exactly over the new gaps and corner', raw().orthoInfo.layout.gap === 4 && equal(raw().orthoInfo.mask, M.gapMask(raw().orthoInfo.layout)) && seeThrough(onPage), seen(onPage));
    await typed('ch-ortho-gap', 10);
    for (let i = 0; i < 50 && ortho().width !== ortho().getElement().width; i++) await idle();
    sq().set({ left: spots().corner.x, top: spots().corner.y }); sq().setCoords(); MFC.pushHistory(); await idle();
    await EX.startExploring(ortho()); await idle();
    assert('While exploring: still transparent', EX.isExploring(ortho()) && O.gapFillOf(ortho()) === null && seeThrough(onPage), seen(onPage));
    await tick(false);
    assert('…unticked while exploring: magenta at once', near(onPage(spots().corner), '#ff00ff') && O.gapFillOf(ortho()).color === '#ff00ff', seen(onPage));
    await tick(true);
    EX.finishExploring(); await idle(); select(ortho());
    assert('…and after exploring it stays transparent', settings().gapTransparent === true && seeThrough(onPage), seen(onPage));

    // ---- four themes ----
    const luminance = rgb => { const [r2, g, b2] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r2 + 0.7152 * g + 0.0722 * b2; };
    const ratio = (x, y) => { const [hi, lo] = [luminance(x), luminance(y)].sort((m, n) => n - m); return (hi + 0.05) / (lo + 0.05); };
    const opaque = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\(.*,\s*0\)$|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
    const savedTheme = document.documentElement.dataset.theme, ratios = [];
    for (const theme of ['light', 'sage', 'dark', 'slate']) { document.documentElement.dataset.theme = theme; await frame(); const l = field.closest('label'); ratios.push([theme, ratio(getComputedStyle(l).color, opaque(l))]); }
    document.documentElement.dataset.theme = savedTheme;
    assert('Its words are readable in the four themes (contrast 4.5 or more)', ratios.every(r => r[1] >= 4.5), JSON.stringify(ratios));

    // ---- exports ----
    canvas.discardActiveObject();
    const s1 = spots(), page = MFC.pageBounds(0);
    const svg = (await MFC_EXPORT.buildSVG({ page: 0 })).svg, doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const images = [...doc.querySelectorAll('image')];
    assert('SVG: no gap rectangles; the crosshair is still there', doc.querySelectorAll('rect[data-ortho-gap]').length === 0 && doc.querySelectorAll('line').length === 6 && images.length === 2);
    const pngOf = async el => { const href = el.getAttribute('xlink:href') || el.getAttribute('href'), im = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = href; });
      const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); return c.getContext('2d').getImageData(0, 0, c.width, c.height); };
    const embedded = await pngOf(doc.querySelector('line').parentElement.querySelector('image'));
    const composite = await MFC_TIFF.composite(raw(), 1), comp = composite.getContext('2d').getImageData(0, 0, composite.width, composite.height).data;
    const mask = M.gapMask(raw().orthoInfo.layout);
    const alphaOk = embedded.width === raw().width && Array.prototype.every.call(mask, (a, i) => embedded.data[i * 4 + 3] === a);
    const viewsOk = Array.prototype.every.call(mask, (a, i) => a === 0 || [0, 1, 2].every(k => embedded.data[i * 4 + k] === comp[i * 4 + k]));
    assert('…the embedded picture is transparent exactly over the gaps and the corner, opaque over the views, which are still the exact composite', alphaOk && viewsOk, `${embedded.width} ${alphaOk} ${viewsOk}`);
    const pdfjs = await import(new URL('assets/vendor/pdfjs/pdf.min.mjs', document.baseURI).href);
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('assets/vendor/pdfjs/pdf.worker.min.mjs', document.baseURI).href;
    const pdfBytes = new Uint8Array(await (await MFC_EXPORT.buildPDF()).blob.arrayBuffer());
    const pdf = await pdfjs.getDocument({ data: pdfBytes.slice(), isEvalSupported: false, standardFontDataUrl: new URL('assets/vendor/pdfjs/standard_fonts/', document.baseURI).href }).promise;
    const pdfPage = await pdf.getPage(1), vp = pdfPage.getViewport({ scale: MFC.getDocProps().dpi / 72 });
    const rc = document.createElement('canvas'); rc.width = Math.round(vp.width); rc.height = Math.round(vp.height);
    await pdfPage.render({ canvas: rc, canvasContext: rc.getContext('2d'), viewport: vp }).promise;
    const pdfAt = pt => Array.from(rc.getContext('2d').getImageData(Math.round(pt.x - page.left), Math.round(pt.y - page.top), 1, 1).data);
    assert('PDF: the red square shows in the corner and the white page in the gaps; the views as before', seeThrough(pdfAt, s1) && near(pdfAt(s1.xy), hex(onPage(s1.xy)), 12), seen(pdfAt, s1) + ' page ' + hex(onPage(s1.xy)));
    const tiffAt = async transparent => {
      const out = await MFC_EXPORT.buildTIFF({ page: 0, transparent }), buf = await out.blob.arrayBuffer(), ifds = UTIF.decode(buf); UTIF.decodeImage(buf, ifds[0]);
      const rgba = UTIF.toRGBA8(ifds[0]), tw = ifds[0].width;
      return pt => { const i = (Math.round(pt.y - page.top) * tw + Math.round(pt.x - page.left)) * 4; return Array.from(rgba.subarray(i, i + 4)); };
    };
    const tOpaque = await tiffAt(false);
    assert('TIFF: the red square in the corner, the white page in the gaps', seeThrough(tOpaque, s1) && near(tOpaque(s1.xy), hex(onPage(s1.xy)), 12), seen(tOpaque, s1));
    const tClear = await tiffAt(true);
    assert('…with a transparent background: the gaps are transparent, the square still in the corner, the views opaque',
      tClear(s1.right)[3] === 0 && tClear(s1.below)[3] === 0 && near(tClear(s1.corner), '#ff0000', 6) && tClear(s1.corner)[3] === 255 && tClear(s1.xy)[3] === 255,
      JSON.stringify([s1.right, s1.below, s1.corner, s1.xy].map(tClear)));

    // ---- a pasted copy ----
    select(ortho()); MFC.copySelection(); await MFC.pasteSelection(); await idle();
    const copy = orthos().find(o => o !== orthos()[0]);
    copy.set({ left: 300, top: 330 }); copy.setCoords(); await idle();
    assert('A pasted copy is transparent too: the white page shows in its corner and gaps', copy && settings(copy).gapTransparent === true && !!rawOf(copy).orthoInfo.mask &&
      [spots(copy).right, spots(copy).below, spots(copy).corner].every(pt => near(onPage(pt), '#ffffff', 6)), copy && seen(onPage, spots(copy)));
    canvas.remove(copy); MFC.pushHistory(); await idle();

    // ---- save and reopen ----
    const state = MFC_PROJECT.captureState(), saved = state.objects.find(o => o.mfcId === ortho().mfcId).display.ortho;
    assert('Saved as schema 15 or later with display.ortho.gapTransparent, the colour kept', state.schema >= 15 && saved.gapTransparent === true && saved.gapColor === '#ff00ff', JSON.stringify(saved));
    const keep = planes();
    const next = MFC_PROJECT.prepareSave(true, 'ortho-transparent'), archive = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
    await MFC_PROJECT.loadProject(new File([archive], 'ortho-transparent.fluoforge')); await idle();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    select(ortho()); await idle();
    assert('Reopened: transparent, the box ticked, the field greyed out with magenta, every pixel the same, the square through the corner',
      settings().gapTransparent === true && field.checked && colour.disabled && colour.value === '#ff00ff' && samePlanes(keep) && seeThrough(onPage), seen(onPage));

    // ---- a project saved before: filled ----
    await MFC.closeDocument();
    const fx = await (await fetch('tests/compat/v0.1.90-ortho-gap/project.fluoforge', { cache: 'no-store' })).arrayBuffer();
    await MFC_PROJECT.loadProject(new File([fx], 'project.fluoforge')); await idle();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    select(ortho()); await idle();
    assert('The fixture v0.1.90-ortho-gap opens filled with its magenta, the box unticked, the field usable', settings().gapTransparent === false && !field.checked && !colour.disabled &&
      near(onPage(spots().corner), '#ff00ff') && !raw().orthoInfo.mask);

    // ---- the fixture saved by 0.1.92 ----
    await MFC.closeDocument();
    const fx2 = await (await fetch('tests/compat/v0.1.92-ortho-transparent/project.fluoforge', { cache: 'no-store' })).arrayBuffer();
    await MFC_PROJECT.loadProject(new File([fx2], 'project.fluoforge')); await idle();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    select(ortho()); await idle();
    assert('The fixture v0.1.92-ortho-transparent opens transparent (the page in the gaps and the corner), the box ticked, magenta kept', settings().gapTransparent === true && field.checked &&
      colour.disabled && colour.value === '#ff00ff' && [spots().right, spots().below, spots().corner].every(pt => near(onPage(pt), '#ffffff', 6)), seen(onPage));
    assert('No error was reported', !errors.length, errors.join(' | '));
  } finally {
    MFC_ERRORS.report = report;
    if (EX.isExploring()) EX.finishExploring();
  }
  return checks;
}
