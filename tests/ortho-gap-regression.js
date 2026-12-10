/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P6-T7: the colour of the gap and the empty corner of orthogonal views. On a synthetic 2-channel, 8-slice 16-bit
   stack (as ortho-regression):
   - the Orthogonal views section has "Gap and corner colour", black by default (title, keyboard, four themes);
   - a colour chosen fills the gap between the views and the corner on the page, drawn over the panel like the
     crosshair, in one History step (undo, redo); the views' pixels are unchanged, also with no gap, also while
     exploring;
   - SVG and PDF write the gap and corner as vector rectangles in that colour, under the crosshair, over an image
     that is still the exact composite; the TIFF and the rendered PDF show the colour there;
   - saved as display.ortho.gapColor (schema 14), reopened the same; the fixture of 0.1.80 opens with black. */
async function runOrthoGapRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas(), $ = id => document.getElementById(id);
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const idle = async () => { await MFC_TIFF.whenIdle(); await frame(); await MFC_TIFF.whenIdle(); await frame(); };
  const O = await import(new URL('js/image/ortho.js', document.baseURI).href);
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
  const ortho = () => views().find(o => MFC.getRegistry()[o.mfcId].rawImage.ortho), raw = () => MFC.getRegistry()[ortho().mfcId].rawImage, settings = () => raw().orthoInfo.settings;
  const select = img => { canvas.discardActiveObject(); canvas.setActiveObject(img); MFC.refreshChannelPanel(); };
  const typed = async (id, value) => { $(id).value = String(value); $(id).dispatchEvent(new Event('change')); await idle(); };
  const pick = async (value, final = true) => { const f = $('ch-ortho-gap-color'); f.value = value; f.dispatchEvent(new Event('input', { bubbles: true })); if (final) f.dispatchEvent(new Event('change', { bubbles: true })); await idle(); };
  const steps = () => MFC.getHistory().index;
  const planes = () => raw().channels.map(ch => ch.data.slice());
  const equal = (a, b) => a.length === b.length && Array.prototype.every.call(a, (v, i) => v === b[i]);
  const samePlanes = before => raw().channels.every((ch, c) => equal(ch.data, before[c]));
  const hex = rgb => '#' + rgb.slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join('');
  const near = (rgb, color, tol = 3) => [1, 3, 5].every((k, i) => Math.abs(rgb[i] - parseInt(color.slice(k, k + 2), 16)) <= tol);
  /** Page points (document px) in the middle of: the gap right of XY, the gap below XY, the corner, and XY. */
  const spots = () => {
    const p = ortho(), m = p.calcTransformMatrix(), L = raw().orthoInfo.layout, k = raw().width / p.width;
    const at = (sx, sy) => fabric.util.transformPoint(new fabric.Point(sx / k - p.width / 2, sy / k - p.height / 2), m);
    return { right: at(L.W + L.gap / 2, L.H / 2), below: at(L.W / 2, L.H + L.gap / 2), corner: at(L.W + L.gap + L.D / 2, L.H + L.gap + L.D / 2), xy: at(5.5, 3.5) };
  };
  /** The colour drawn on the page (the canvas) at a page point. */
  const onPage = pt => { canvas.renderAll(); const v = canvas.viewportTransform, r = canvas.getRetinaScaling ? canvas.getRetinaScaling() : 1;
    return Array.from(canvas.getContext().getImageData(Math.round((pt.x * v[0] + v[4]) * r), Math.round((pt.y * v[3] + v[5]) * r), 1, 1).data); };

  try {
    await MFC_PROJECT.createProject({ name: 'ortho gap', width: 900, height: 600, unit: 'px', dpi: 300 });
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    await MFC.importFiles([tiff]); await idle();
    const stackPanel = views()[0];
    stackPanel.set({ originX: 'left', originY: 'top', left: 20, top: 20, scaleX: 4, scaleY: 4 }); stackPanel.setCoords();
    select(stackPanel); MFC.pushHistory();
    $('ch-add-ortho').click();
    for (let i = 0; i < 100 && !ortho(); i++) await frame();
    await idle();
    ortho().set({ left: 300, top: 40 }); ortho().setCoords(); MFC.pushHistory(); select(ortho()); await idle();
    const field = $('ch-ortho-gap-color');

    // ---- the control, black by default ----
    assert('The Orthogonal views section has "Gap and corner colour", a colour field, black by default, after the crosshair colour',
      field && field.type === 'color' && field.value === '#000000' && settings().gapColor === '#000000' && field.closest('label').textContent.trim() === 'Gap and corner colour' &&
      field.closest('#channel-ortho') && !$('channel-ortho').classList.contains('hidden') && (field.closest('label').compareDocumentPosition($('ch-ortho-color')) & Node.DOCUMENT_POSITION_PRECEDING),
      JSON.stringify([field && field.value, settings().gapColor, field.closest('label').textContent.trim(), $('channel-ortho').className, field.closest('label').previousElementSibling && field.closest('label').previousElementSibling.textContent.trim()]));
    assert('…with a title saying what it colours and that it is not in the pixels', /gap between the views and of the empty corner/.test(field.closest('label').title) && /not in its pixels/.test(field.closest('label').title) && /vector/.test(field.closest('label').title));
    window.focus(); field.focus(); if (document.activeElement !== field) { await frame(); field.focus(); await frame(); }
    assert('…it takes keyboard focus and is in the Tab order', document.activeElement === field && field.tabIndex >= 0, document.activeElement && document.activeElement.id);
    field.blur();
    const s0 = spots();
    assert('On the page, by default: the gap and the corner black', [s0.right, s0.below, s0.corner].every(pt => near(onPage(pt), '#000000', 8)), JSON.stringify([s0.right, s0.below, s0.corner].map(onPage)));
    const xyBefore = onPage(s0.xy), before = planes();

    // ---- choosing a colour ----
    let step = steps();
    await pick('#ff00ff', false);
    assert('While the colour is picked, the page shows it at once, with no History step yet', near(onPage(s0.corner), '#ff00ff') && steps() === step, hex(onPage(s0.corner)));
    await pick('#ff00ff');
    assert('Choosing magenta: the gap right of XY, the gap below it and the corner are magenta on the page, in one History step',
      [s0.right, s0.below, s0.corner].every(pt => near(onPage(pt), '#ff00ff')) && steps() === step + 1 && settings().gapColor === '#ff00ff' && !errors.length,
      JSON.stringify([s0.right, s0.below, s0.corner].map(pt => hex(onPage(pt)))) + errors.join());
    assert('…the views themselves are unchanged on the page', equal(onPage(s0.xy), xyBefore), `${onPage(s0.xy)} vs ${xyBefore}`);
    assert('…and every pixel of both channels is unchanged (the gap and corner stay 0 in the planes)', samePlanes(before) &&
      raw().channels.every(ch => ch.data[(raw().orthoInfo.layout.H + raw().orthoInfo.layout.gap + 1) * raw().width + raw().width - 1] === 0));
    // ---- no gap (on a panel never undone: a panel undone or reopened keeps its old size when its gap changes, P5-T11) ----
    select(ortho()); await typed('ch-ortho-gap', 0);
    for (let i = 0; i < 50 && ortho().width !== raw().width; i++) await idle();
    const L0 = raw().orthoInfo.layout, fill0 = O.gapFillOf(ortho()), widths = [ortho().width, raw().width];
    assert('With no gap, only the corner is coloured (one rectangle, D × D), the views touch', L0.gap === 0 && fill0.rects.length === 1 && near(onPage(spots().corner), '#ff00ff') &&
      Math.abs(fill0.rects[0].width - L0.D * Math.round(raw().width * MFC.getRegistry()[ortho().mfcId].workingScale) / raw().width) < 1e-6 && fill0.rects[0].width === fill0.rects[0].height, JSON.stringify([fill0, widths]));
    await typed('ch-ortho-gap', GAP);
    for (let i = 0; i < 50 && ortho().width !== raw().width; i++) await idle();
    // ---- undo and redo ----
    await pick('#00ffff');
    await MFC.undo(); await idle(); select(ortho()); await idle();
    assert('Undo: the colour before (magenta) again, the field too', settings().gapColor === '#ff00ff' && field.value === '#ff00ff' && near(onPage(spots().corner), '#ff00ff'));
    await MFC.redo(); await idle(); select(ortho()); await idle();
    assert('Redo: cyan again', settings().gapColor === '#00ffff' && field.value === '#00ffff' && near(onPage(spots().corner), '#00ffff'));
    await pick('#ff00ff');

    // ---- the palette, as for the crosshair colour ----
    const swatch = field.closest('label').nextElementSibling && field.closest('label').nextElementSibling.querySelector('button[title="#f4f4f4"]');
    step = steps();
    swatch && swatch.click(); await idle();
    assert('The field has the colour palette of the other colour fields: a swatch click (near-white) sets the colour, one History step',
      swatch && swatch.closest('.color-palette') && settings().gapColor === '#f4f4f4' && steps() === step + 1 && near(onPage(spots().corner), '#f4f4f4'), settings().gapColor);
    await pick('#ff00ff');

    // ---- exploring ----
    await EX.startExploring(ortho()); await idle();
    await pick('#00ff00');
    assert('While exploring the panel, a colour chosen shows at once', EX.isExploring(ortho()) && O.gapFillOf(ortho()).color === '#00ff00' && near(onPage(spots().corner), '#00ff00'));
    EX.finishExploring(); await idle(); select(ortho());
    await pick('#ff00ff');
    assert('…and after exploring the colour stays as chosen', settings().gapColor === '#ff00ff' && !EX.isExploring(ortho()));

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
    const s1 = spots();
    const svg = (await MFC_EXPORT.buildSVG({ page: 0 })).svg, doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const rects = [...doc.querySelectorAll('rect[data-ortho-gap]')], lines = [...doc.querySelectorAll('line')];
    assert('SVG: the gap and corner are three vector rectangles in magenta, no stroke, in the panel\'s group, under its crosshair',
      rects.length === 3 && rects.every(r => r.getAttribute('fill') === '#ff00ff' && r.getAttribute('stroke') === 'none' && r.parentElement === lines[0].parentElement) &&
      lines.length === 6 && rects.every(r => r.compareDocumentPosition(lines[0]) & Node.DOCUMENT_POSITION_FOLLOWING), svg.slice(0, 200));
    const image = rects[0].parentElement.querySelector('image'), href = image.getAttribute('xlink:href') || image.getAttribute('href');
    const picture = await new Promise((resolve, reject) => { const im = new Image(); im.onload = () => resolve(im); im.onerror = reject; im.src = href; });
    const c2 = document.createElement('canvas'); c2.width = picture.naturalWidth; c2.height = picture.naturalHeight; c2.getContext('2d').drawImage(picture, 0, 0);
    const composite = await MFC_TIFF.composite(raw(), 1), comp = composite.getContext('2d').getImageData(0, 0, composite.width, composite.height).data;
    assert('…over the panel\'s image, still its exact composite from the raw planes (black where the gap is)', c2.width === raw().width && equal(c2.getContext('2d').getImageData(0, 0, c2.width, c2.height).data, comp));
    const pdfSvg = new DOMParser().parseFromString((await MFC_EXPORT.buildSVG({ pdf: true, page: 0 })).svg, 'image/svg+xml');
    assert('PDF: the page drawn into it has the same three magenta rectangles (svg2pdf: vector)', [...pdfSvg.querySelectorAll('rect[data-ortho-gap]')].filter(r => r.getAttribute('fill') === '#ff00ff').length === 3);
    const page = MFC.pageBounds(0);
    const pdfjs = await import(new URL('assets/vendor/pdfjs/pdf.min.mjs', document.baseURI).href);
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('assets/vendor/pdfjs/pdf.worker.min.mjs', document.baseURI).href;
    const pdfBytes = new Uint8Array(await (await MFC_EXPORT.buildPDF()).blob.arrayBuffer());
    const pdf = await pdfjs.getDocument({ data: pdfBytes.slice(), isEvalSupported: false, standardFontDataUrl: new URL('assets/vendor/pdfjs/standard_fonts/', document.baseURI).href }).promise;
    const pdfPage = await pdf.getPage(1), vp = pdfPage.getViewport({ scale: MFC.getDocProps().dpi / 72 });
    const rc = document.createElement('canvas'); rc.width = Math.round(vp.width); rc.height = Math.round(vp.height);
    await pdfPage.render({ canvas: rc, canvasContext: rc.getContext('2d'), viewport: vp }).promise;
    const pdfAt = pt => Array.from(rc.getContext('2d').getImageData(Math.round(pt.x - page.left), Math.round(pt.y - page.top), 1, 1).data);
    assert('…and the rendered PDF shows magenta in the gaps and the corner, the views as before', [s1.right, s1.below, s1.corner].every(pt => near(pdfAt(pt), '#ff00ff', 6)) && !near(pdfAt(s1.xy), '#ff00ff', 60),
      JSON.stringify([s1.right, s1.below, s1.corner, s1.xy].map(pt => hex(pdfAt(pt)))));
    const out = await MFC_EXPORT.buildTIFF({ page: 0 }), buf = await out.blob.arrayBuffer(), ifds = UTIF.decode(buf); UTIF.decodeImage(buf, ifds[0]);
    const rgba = UTIF.toRGBA8(ifds[0]), tw = ifds[0].width, tiffAt = pt => { const i = (Math.round(pt.y - page.top) * tw + Math.round(pt.x - page.left)) * 4; return Array.from(rgba.subarray(i, i + 3)); };
    assert('TIFF: magenta in the gaps and the corner, the views as before', [s1.right, s1.below, s1.corner].every(pt => near(tiffAt(pt), '#ff00ff')) && !near(tiffAt(s1.xy), '#ff00ff', 60),
      JSON.stringify([s1.right, s1.below, s1.corner, s1.xy].map(pt => hex(tiffAt(pt)))));

    // ---- save and reopen ----
    const state = MFC_PROJECT.captureState(), saved = state.objects.find(o => o.mfcId === ortho().mfcId).display.ortho;
    assert('Saved as schema 14 with display.ortho.gapColor', state.schema === 14 && saved.gapColor === '#ff00ff', JSON.stringify(saved));
    const keep = planes();
    const next = MFC_PROJECT.prepareSave(true, 'ortho-gap'), archive = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
    await MFC_PROJECT.loadProject(new File([archive], 'ortho-gap.fluoforge')); await idle();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    select(ortho()); await idle();
    assert('Reopened: magenta, on the page and in the field, every pixel the same', settings().gapColor === '#ff00ff' && field.value === '#ff00ff' && samePlanes(keep) && near(onPage(spots().corner), '#ff00ff'));

    // ---- a project saved before: black ----
    await MFC.closeDocument();
    const old = await (await fetch('tests/compat/v0.1.80-ortho/project.fluoforge', { cache: 'no-store' })).arrayBuffer();
    await MFC_PROJECT.loadProject(new File([old], 'project.fluoforge')); await idle();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    select(ortho()); await idle();
    const oldSvg = new DOMParser().parseFromString((await MFC_EXPORT.buildSVG({ page: 0 })).svg, 'image/svg+xml');
    assert('The fixture saved by 0.1.80 opens with a black gap and corner: the field, the page and the SVG', settings().gapColor === '#000000' && field.value === '#000000' &&
      near(onPage(spots().corner), '#000000', 8) && [...oldSvg.querySelectorAll('rect[data-ortho-gap]')].length >= 1 && [...oldSvg.querySelectorAll('rect[data-ortho-gap]')].every(r => r.getAttribute('fill') === '#000000'));

    // ---- the fixture saved by 0.1.90 ----
    await MFC.closeDocument();
    const fx = await (await fetch('tests/compat/v0.1.90-ortho-gap/project.fluoforge', { cache: 'no-store' })).arrayBuffer();
    await MFC_PROJECT.loadProject(new File([fx], 'project.fluoforge')); await idle();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    select(ortho()); await idle();
    assert('The fixture v0.1.90-ortho-gap opens with its magenta gap and corner, on the page and in the field', settings().gapColor === '#ff00ff' && field.value === '#ff00ff' && near(onPage(spots().corner), '#ff00ff') && near(onPage(spots().right), '#ff00ff'));
    assert('No error was reported', !errors.length, errors.join(' | '));
  } finally {
    MFC_ERRORS.report = report;
    if (EX.isExploring(ortho && views().length ? ortho() : null)) EX.finishExploring();
  }
  return checks;
}
