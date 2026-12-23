/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P6-T8: spatial helpers for the 3D view. On a 2-channel, 6-slice 16-bit stack of zeros (0.5 µm/px, Z step 2 µm), so
   its 3D view is black and every light pixel on it is a helper:
   - the 3D view section has Box, Axes and Floor grid (titles, keyboard, four themes); a new view shows the box and the
     axes, not the grid; each one turns on and off on its own, in one History step, without rendering the view again
     (its pixels unchanged); a helper turned off greys out its colour and width;
   - on the page the lines are where the model puts them (box white, X red, grid grey), at the chosen width and
     colour; they follow a new turn and zoom; the floor grid's spacing is automatic (2 µm) or typed, and says so;
   - while the view is turned, the helpers are drawn over the viewer from the live camera, hidden while it is at rest;
   - undo, redo; saved as display.view3d.helpers (schema 16) and reopened the same;
   - exports: SVG <line>s marked data-view3d-helper, the same as on the page, the embedded picture still all black;
     the PDF strokes them (vector) and shows them; the TIFF shows them;
   - the 0.1.62 fixture opens without helpers; the 0.1.94 fixture opens with them. */
async function runView3DHelpersRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas(), $ = id => document.getElementById(id);
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const idle = async () => { await MFC_TIFF.whenIdle(); await frame(); await MFC_TIFF.whenIdle(); await frame(); };
  const V = await import(new URL('js/image/volume-model.js', document.baseURI).href);
  const V3 = await import(new URL('js/image/view3d.js', document.baseURI).href);
  const HM = await import(new URL('js/image/view3d-helpers-model.js', document.baseURI).href);
  const NAV = await import(new URL('js/image/view3d-navigate.js', document.baseURI).href);
  const errors = [], report = MFC_ERRORS.report;
  MFC_ERRORS.report = (e, o) => { errors.push((o && o.title ? o.title + ': ' : '') + e.message); report(e, o); };

  // ---- the stack: zeros, so the 3D view is black ----
  const W = 40, H = 30, C = 2, Z = 6;
  const tiff = (() => {
    const pages = Array.from({ length: C * Z }, () => new Uint16Array(W * H));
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
      new Uint8Array(buf, data, planeBytes).set(new Uint8Array(page.buffer));
    });
    return new File([buf], 'zeros.tif', { type: 'image/tiff' });
  })();

  const images = () => canvas.getObjects().filter(o => o.mfcType === 'mfcImage');
  const rawOf = p => MFC.getRegistry()[p.mfcId].rawImage;
  const view = () => images().find(o => rawOf(o).view3d), raw = () => rawOf(view()), helpers = () => raw().view3d.helpers;
  const select = img => { canvas.discardActiveObject(); canvas.setActiveObject(img); MFC.refreshChannelPanel(); };
  const typed = async (id, value) => { $(id).value = String(value); $(id).dispatchEvent(new Event('change', { bubbles: true })); await idle(); };
  const tick = async (id, on) => { const f = $(id); f.checked = on; f.dispatchEvent(new Event('change', { bubbles: true })); await idle(); };
  const steps = () => MFC.getHistory().index;
  const onPage = pt => { canvas.renderAll(); const v = canvas.viewportTransform, r = canvas.getRetinaScaling ? canvas.getRetinaScaling() : 1;
    return Array.from(canvas.getContext().getImageData(Math.round((pt.x * v[0] + v[4]) * r), Math.round((pt.y * v[3] + v[5]) * r), 1, 1).data); };
  const near = (rgb, color, tol) => [1, 3, 5].every((k, i) => Math.abs(rgb[i] - parseInt(color.slice(k, k + 2), 16)) <= tol);
  const dark = rgb => rgb[0] < 40 && rgb[1] < 40 && rgb[2] < 40;
  /** The middle of each line of one helper, on the page (document px); for the box, away from the axes' corner. */
  const drawn = (p = view()) => V3.helpersOf(p);
  const group = (kind, p = view()) => { const d = drawn(p); return d ? d.groups.find(g => g.kind === kind) : null; };
  const toPage = (p, x, y) => fabric.util.transformPoint(new fabric.Point(x, y), p.calcTransformMatrix());
  const middles = (kind, p = view()) => {
    const g = group(kind, p);
    if (!g) return [];
    const side = Math.min(p.width, p.height), corner = (x, y) => x < -p.width / 2 + 0.45 * side && y > p.height / 2 - 0.45 * side;
    return g.segments.filter(s => Math.hypot(s.x2 - s.x1, s.y2 - s.y1) > (kind.startsWith('axis') ? 1.5 : 6)).map(s => [(s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2])
      .filter(([x, y]) => kind !== 'box' || !corner(x, y)).map(([x, y]) => toPage(p, x, y));
  };
  const all = (pts, test, at = onPage) => pts.length > 0 && pts.every(pt => test(at(pt)));
  const show = (pts, at = onPage) => JSON.stringify(pts.slice(0, 4).map(pt => at(pt).slice(0, 3)));
  const sameLines = (a, b, tol = 1e-6) => !!a && !!b && a.groups.length === b.groups.length && a.groups.every((g, i) => g.kind === b.groups[i].kind && g.segments.length === b.groups[i].segments.length &&
    g.segments.every((s, j) => ['x1', 'y1', 'x2', 'y2'].every(k => Math.abs(s[k] - b.groups[i].segments[j][k]) <= tol)));

  try {
    await MFC_PROJECT.createProject({ name: '3d helpers', width: 900, height: 600, unit: 'px', dpi: 300 });
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    await MFC.importFiles([tiff]); await idle();
    const stack = images()[0];
    stack.set({ originX: 'left', originY: 'top', left: 20, top: 20, scaleX: 5, scaleY: 5 }); stack.setCoords();
    select(stack); MFC.pushHistory();
    $('ch-add-view3d').click();
    for (let i = 0; i < 200 && !view(); i++) await frame();
    await idle();
    view().set({ left: 300, top: 60 }); view().setCoords(); select(view()); await idle();

    // ---- the controls ----
    const boxField = $('ch-view3d-box'), axesField = $('ch-view3d-axes'), gridField = $('ch-view3d-grid');
    assert('The 3D view section has Box, Axes and Floor grid checkboxes: a new view shows the box and the axes, not the grid',
      [boxField, axesField, gridField].every(f => f && f.type === 'checkbox' && f.closest('#channel-view3d')) && boxField.checked && axesField.checked && !gridField.checked &&
      helpers().box.show && helpers().axes.show && !helpers().grid.show && boxField.closest('label').textContent.trim() === 'Box' && gridField.closest('label').textContent.trim() === 'Floor grid');
    assert('…with titles saying what each draws, and a colour and width (pt) for the box and the grid, a width for the axes, a spacing (µm) for the grid',
      /wireframe box/.test(boxField.closest('label').title) && /X \(red\), Y \(green\) and Z \(blue/.test(axesField.closest('label').title) && /floor of the stack/.test(gridField.closest('label').title) &&
      $('ch-view3d-box-color').value === '#ffffff' && $('ch-view3d-box-width').value === '0.5' && $('ch-view3d-axes-width').value === '1' && $('ch-view3d-grid-color').value === '#808080' &&
      $('ch-view3d-grid-width').value === '0.25' && $('ch-view3d-grid-spacing').value === '' && /in µm; empty: automatic/.test($('ch-view3d-grid-spacing').closest('label').title));
    assert('…the grid\'s fields are greyed out while it is off, the others usable', $('ch-view3d-grid-color').disabled && $('ch-view3d-grid-width').disabled && $('ch-view3d-grid-spacing').disabled &&
      !$('ch-view3d-box-color').disabled && !$('ch-view3d-box-width').disabled && !$('ch-view3d-axes-width').disabled);
    window.focus(); boxField.focus(); if (document.activeElement !== boxField) { await frame(); boxField.focus(); await frame(); }
    assert('…they take keyboard focus and are in the Tab order', document.activeElement === boxField && [boxField, axesField, gridField, $('ch-view3d-box-width'), $('ch-view3d-grid-spacing')].every(f => f.tabIndex >= 0));
    boxField.blur();
    const luminance = rgb => { const [r2, g, b2] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r2 + 0.7152 * g + 0.0722 * b2; };
    const ratio = (x, y) => { const [hi, lo] = [luminance(x), luminance(y)].sort((m, n) => n - m); return (hi + 0.05) / (lo + 0.05); };
    const opaque = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\(.*,\s*0\)$|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
    const savedTheme = document.documentElement.dataset.theme, ratios = [];
    for (const theme of ['light', 'sage', 'dark', 'slate']) {
      document.documentElement.dataset.theme = theme; await frame();
      for (const el of [boxField.closest('label'), $('ch-view3d-box-width').closest('label'), $('ch-view3d-helpers-title')]) ratios.push([theme, el.textContent.trim().slice(0, 12), ratio(getComputedStyle(el).color, opaque(el))]);
    }
    document.documentElement.dataset.theme = savedTheme;
    assert('Their words are readable in the four themes (contrast 4.5 or more)', ratios.every(r => r[2] >= 4.5), JSON.stringify(ratios.filter(r => r[2] < 4.5)));

    // ---- on the page ----
    const picture = view().getElement(), planes = raw().channels.map(ch => ch.data.slice());
    const samePixels = () => view().getElement() === picture && raw().channels.every((ch, c) => ch.data.length === planes[c].length && ch.data.every((v, i) => v === planes[c][i]));
    let step = steps();
    await typed('ch-view3d-box-width', 3);
    await typed('ch-view3d-axes-width', 3);
    assert('Widths in points, each change one History step, the view not rendered again', helpers().box.width === 3 && helpers().axes.width === 3 && steps() === step + 2 && samePixels());
    const model = HM.helperDrawing(V3.helperViewOf(view()), [Math.round(raw().width * MFC.getRegistry()[view().mfcId].workingScale) / raw().width, Math.round(raw().height * MFC.getRegistry()[view().mfcId].workingScale) / raw().height],
      [view().cropX || 0, view().cropY || 0, view().width, view().height], [view().scaleX, view().scaleY], 300);
    assert('The panel draws what the model gives for its camera (box and axes)', sameLines(drawn(), model) && drawn().groups.map(g => g.kind).sort().join() === 'axis-x,axis-y,axis-z,box');
    assert('…3 pt wide on the page (12.5 document px at 300 dpi)', Math.abs(group('box').width * view().scaleX - 12.5) < 1e-9);
    const boxMid = middles('box'), xMid = middles('axis-x').slice(0, 1);
    assert('On the page: the box\'s edges are white, the X axis red, on the black view', all(boxMid, rgb => near(rgb, '#ffffff', 40)) && all(xMid, rgb => near(rgb, HM.AXIS_COLORS.x, 60)), show(boxMid) + show(xMid));

    // ---- each one on its own ----
    step = steps();
    await tick('ch-view3d-box', false);
    assert('Box off, in one History step: its edges are gone, the axes stay, its colour and width greyed out, the view not rendered again',
      !helpers().box.show && steps() === step + 1 && all(boxMid, dark) && all(xMid, rgb => near(rgb, HM.AXIS_COLORS.x, 60)) && $('ch-view3d-box-color').disabled && $('ch-view3d-box-width').disabled && samePixels(), show(boxMid));
    await tick('ch-view3d-axes', false);
    assert('Axes off too: nothing is drawn', drawn() === null && all(xMid, dark) && $('ch-view3d-axes-width').disabled);
    step = steps();
    await tick('ch-view3d-grid', true);
    assert('Floor grid on, alone: its fields usable, every 2 µm (automatic), said under it', helpers().grid.show && steps() === step + 1 && !$('ch-view3d-grid-width').disabled && !$('ch-view3d-grid-spacing').disabled &&
      drawn().grid.um === 2 && drawn().grid.auto && $('ch-view3d-grid-info').textContent === 'Floor grid every 2 µm (automatic).' && drawn().groups.length === 1 && group('grid').segments.length === 11 + 7, $('ch-view3d-grid-info').textContent);
    await typed('ch-view3d-grid-width', 3);
    const gridMid = middles('grid');
    assert('…its lines grey on the page', all(gridMid, rgb => near(rgb, '#808080', 50)), show(gridMid));
    await typed('ch-view3d-grid-spacing', 5);
    assert('A typed spacing: every 5 µm (10 px), 8 lines on the 40 × 24 px floor', drawn().grid.um === 5 && !drawn().grid.auto && group('grid').segments.length === 5 + 3 && $('ch-view3d-grid-info').textContent === 'Floor grid every 5 µm.', $('ch-view3d-grid-info').textContent);
    await typed('ch-view3d-grid-spacing', 0.01);
    assert('…one too fine is replaced by the automatic one, and says so', drawn().grid.um === 2 && /0\.01 µm would draw more than 200 squares: the floor grid is every 2 µm \(automatic\)/.test($('ch-view3d-grid-info').textContent), $('ch-view3d-grid-info').textContent);
    await typed('ch-view3d-grid-spacing', '');
    assert('…empty: automatic again', helpers().grid.spacing === null && drawn().grid.um === 2);
    const colour = $('ch-view3d-grid-color'); colour.value = '#00ffff'; colour.dispatchEvent(new Event('change', { bubbles: true })); await idle();
    assert('A new colour: the grid in cyan', helpers().grid.color === '#00ffff' && all(gridMid, rgb => near(rgb, '#00ffff', 70)), show(gridMid));
    await tick('ch-view3d-box', true); await tick('ch-view3d-axes', true);
    assert('Box and axes on again: the box white, the X axis red; the view was never rendered again', all(boxMid, rgb => near(rgb, '#ffffff', 40)) && all(xMid, rgb => near(rgb, HM.AXIS_COLORS.x, 60)) && samePixels(), show(boxMid));

    // ---- they follow the view ----
    await typed('ch-view3d-turn', 70);
    await typed('ch-view3d-zoom', 140);
    const info = raw().view3dInfo, turned = drawn();
    assert('Turned 70° and zoomed 140 %: the lines follow the view\'s new camera', Math.abs(info.turn - 70) < 1e-6 && Math.abs(info.zoom - 1.4) < 1e-9 && !sameLines(turned, model) &&
      sameLines(turned, HM.helperDrawing({ ...V3.helperViewOf(view()), camera: { rotation: info.rotation, zoom: 1.4, pan: info.pan, frame: info.frame } }, [Math.round(raw().width * MFC.getRegistry()[view().mfcId].workingScale) / raw().width, Math.round(raw().height * MFC.getRegistry()[view().mfcId].workingScale) / raw().height],
        [view().cropX || 0, view().cropY || 0, view().width, view().height], [view().scaleX, view().scaleY], 300)));
    const boxTurned = middles('box');
    assert('…and on the page', all(boxTurned, rgb => near(rgb, '#ffffff', 40)), show(boxTurned));

    // ---- while turning ----
    select(view());
    await NAV.startNavigation(view()); await idle();
    const overlay = document.querySelector('.view3d-nav-helpers'), navCanvas = document.querySelector('.view3d-nav-canvas');
    assert('Turning: an overlay for the helpers over the viewer, hidden while the view is at rest (the panel\'s own lines show)', !!overlay && overlay.style.visibility === 'hidden' && NAV.isNavigating(view()));
    navCanvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true })); await frame(); await frame();
    navCanvas.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true })); await frame(); await frame();
    const live = NAV.navigationCamera(), expected = V3.helpersOf(view(), undefined, undefined, live);
    const lines = [...overlay.querySelectorAll('line')];
    const overlayMatches = lines.length === expected.groups.reduce((n, g) => n + g.segments.length, 0) && expected.groups.flatMap(g => g.segments.map(s => [g, s])).every(([g, s], i) =>
      lines[i].getAttribute('data-view3d-helper') === g.kind && lines[i].getAttribute('stroke') === g.color && ['x1', 'y1', 'x2', 'y2'].every(k => Math.abs(Number(lines[i].getAttribute(k)) - s[k]) < 1e-6));
    assert('…once it moves, the overlay shows the helpers from the live camera (turned 5° more, zoomed), line for line', overlay.style.visibility === '' && overlayMatches && !sameLines(expected, turned), `${lines.length} lines`);
    assert('…in the panel\'s own pixels: the overlay spans the panel', overlay.getAttribute('viewBox') === `0 0 ${view().width} ${view().height}`);
    navCanvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await idle(); await idle();
    assert('Done: the panel draws the helpers for the kept view, as the overlay showed them', !NAV.isNavigating() && sameLines(drawn(), expected));

    // ---- undo, redo ----
    step = steps();
    await tick('ch-view3d-axes', false);
    await MFC.undo(); await idle(); select(view()); await idle();
    assert('Undo: the axes back, their box ticked', helpers().axes.show && $('ch-view3d-axes').checked && !!group('axis-x'));
    await MFC.redo(); await idle(); select(view()); await idle();
    assert('Redo: the axes off again', !helpers().axes.show && !$('ch-view3d-axes').checked && !group('axis-x'));
    await tick('ch-view3d-axes', true);

    // ---- exports ----
    canvas.discardActiveObject(); await idle();
    const page = MFC.pageBounds(0), onScreen = drawn(), count = onScreen.groups.reduce((n, g) => n + g.segments.length, 0);
    const svg = (await MFC_EXPORT.buildSVG({ page: 0 })).svg, doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const svgLines = [...doc.querySelectorAll('line[data-view3d-helper]')];
    const n4 = v => Math.round(v * 10000) / 10000;
    const svgSame = svgLines.length === count && onScreen.groups.flatMap(g => g.segments.map(s => [g, s])).every(([g, s], i) => svgLines[i].getAttribute('data-view3d-helper') === g.kind &&
      svgLines[i].getAttribute('stroke') === g.color && Number(svgLines[i].getAttribute('stroke-width')) === n4(g.width) && ['x1', 'y1', 'x2', 'y2'].every(k => Number(svgLines[i].getAttribute(k)) === n4(s[k])));
    assert(`SVG: the helpers as ${count} vector <line>s marked by kind (grid, box, axes), the same as on the page, in the panel's group with its picture`,
      svgSame && svgLines.every(l => l.parentElement.querySelector('image')) && ['grid', 'box', 'axis-x', 'axis-y', 'axis-z'].every(k => svgLines.some(l => l.getAttribute('data-view3d-helper') === k)), `${svgLines.length} of ${count}`);
    const href = svgLines[0].parentElement.querySelector('image').getAttribute('xlink:href'), im = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = href; });
    const ec = document.createElement('canvas'); ec.width = im.naturalWidth; ec.height = im.naturalHeight; ec.getContext('2d').drawImage(im, 0, 0);
    const px = ec.getContext('2d').getImageData(0, 0, ec.width, ec.height).data;
    assert('…never in the pixels: the embedded picture is all black', px.every((v, i) => (i % 4 === 3) || v === 0));
    const boxNow = middles('box'), axesNow = ['axis-x', 'axis-y', 'axis-z'].flatMap(k => middles(k).slice(0, 1)), pageHex = pt => '#' + onPage(pt).slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join('');
    const asOnPage = at => axesNow.length > 0 && axesNow.every(pt => near(at(pt), pageHex(pt), 60) && !dark(at(pt)));
    const pdfjs = await import(new URL('assets/vendor/pdfjs/pdf.min.mjs', document.baseURI).href);
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('assets/vendor/pdfjs/pdf.worker.min.mjs', document.baseURI).href;
    const pdfOf = async () => {
      const bytes = new Uint8Array(await (await MFC_EXPORT.buildPDF()).blob.arrayBuffer());
      const pdf = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, standardFontDataUrl: new URL('assets/vendor/pdfjs/standard_fonts/', document.baseURI).href }).promise;
      const p = await pdf.getPage(1), ops = await p.getOperatorList();
      return { page: p, paths: ops.fnArray.filter(f => f === pdfjs.OPS.constructPath).length };
    };
    V3.setView3DHelpers({ box: { show: false }, axes: { show: false }, grid: { show: false } }, [view()]); await idle();
    const without = (await pdfOf()).paths;
    await MFC.undo(); await idle();
    const { page: pdfPage, paths } = await pdfOf(), strokes = paths - without;
    const vp = pdfPage.getViewport({ scale: MFC.getDocProps().dpi / 72 });
    const rc = document.createElement('canvas'); rc.width = Math.round(vp.width); rc.height = Math.round(vp.height);
    await pdfPage.render({ canvas: rc, canvasContext: rc.getContext('2d'), viewport: vp }).promise;
    const pdfAt = pt => Array.from(rc.getContext('2d').getImageData(Math.round(pt.x - page.left), Math.round(pt.y - page.top), 1, 1).data);
    assert('PDF: the helpers are vector paths (as many more as lines than with them off), the box white and the axes in their colours where the page has them', strokes >= count && helpers().box.show &&
      all(boxNow, rgb => near(rgb, '#ffffff', 40), pdfAt) && asOnPage(pdfAt), `${strokes} more paths for ${count} lines; ${show(boxNow, pdfAt)} ${show(axesNow, pdfAt)} page ${show(axesNow)}`);
    const out = await MFC_EXPORT.buildTIFF({ page: 0 }), buf = await out.blob.arrayBuffer(), ifds = UTIF.decode(buf); UTIF.decodeImage(buf, ifds[0]);
    const rgba = UTIF.toRGBA8(ifds[0]), tw = ifds[0].width;
    const tiffAt = pt => { const i = (Math.round(pt.y - page.top) * tw + Math.round(pt.x - page.left)) * 4; return Array.from(rgba.subarray(i, i + 4)); };
    assert('TIFF: the box white and the axes in their colours where the page has them', all(boxNow, rgb => near(rgb, '#ffffff', 40), tiffAt) && asOnPage(tiffAt), show(boxNow, tiffAt) + show(axesNow, tiffAt));

    // ---- save and reopen ----
    const state = MFC_PROJECT.captureState(), saved = state.objects.find(o => o.mfcId === view().mfcId).display.view3d.helpers;
    assert('Saved as schema 16 or later with display.view3d.helpers', state.schema >= 16 && JSON.stringify(saved) === JSON.stringify({ box: { show: true, color: '#ffffff', width: 3 }, axes: { show: true, width: 3 },
      grid: { show: true, color: '#00ffff', width: 3, spacing: null } }), JSON.stringify(saved));
    const before = drawn();
    const next = MFC_PROJECT.prepareSave(true, '3d-helpers'), archive = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
    await MFC_PROJECT.loadProject(new File([archive], '3d-helpers.fluoforge')); await idle();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    select(view()); await idle();
    assert('Reopened: the same helpers, the same lines, the boxes ticked', sameLines(drawn(), before) && boxField.checked && axesField.checked && gridField.checked && $('ch-view3d-grid-color').value === '#00ffff' &&
      all(middles('box'), rgb => near(rgb, '#ffffff', 40)));

    // ---- projects saved before, and the 0.1.94 fixture ----
    await MFC.closeDocument();
    const fx = await (await fetch('tests/compat/v0.1.62-view3d/project.fluoforge', { cache: 'no-store' })).arrayBuffer();
    await MFC_PROJECT.loadProject(new File([fx], 'project.fluoforge')); await idle();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    select(view()); await idle();
    const oldSvg = (await MFC_EXPORT.buildSVG({ page: 0 })).svg;
    assert('The fixture v0.1.62-view3d opens without helpers: nothing drawn, the boxes unticked, none in its SVG', drawn() === null && !boxField.checked && !axesField.checked && !gridField.checked &&
      !/data-view3d-helper/.test(oldSvg));
    await MFC.closeDocument();
    const fx2 = await (await fetch('tests/compat/v0.1.94-view3d-helpers/project.fluoforge', { cache: 'no-store' })).arrayBuffer();
    await MFC_PROJECT.loadProject(new File([fx2], 'project.fluoforge')); await idle();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    select(view()); await idle();
    const h2 = helpers(), svg2 = (await MFC_EXPORT.buildSVG({ page: 0 })).svg;
    assert('The fixture v0.1.94-view3d-helpers opens with its helpers (an orange box 1 pt, the axes, a grid every 1 µm), each in its SVG', h2.box.show && h2.box.color === '#ffa500' && h2.box.width === 1 &&
      h2.axes.show && h2.grid.show && h2.grid.spacing === 1 && boxField.checked && gridField.checked && ['grid', 'box', 'axis-x', 'axis-y', 'axis-z'].every(k => svg2.includes(`data-view3d-helper="${k}"`)), JSON.stringify(h2));
    assert('No error was reported', !errors.length, errors.join(' | '));
  } finally {
    MFC_ERRORS.report = report;
    if (NAV.isNavigating()) NAV.finishNavigation({ keep: false });
  }
  return checks;
}
