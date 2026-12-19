/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Flip horizontal and vertical (P7-T3, 1.0.7; js/layout/flip.js). Before, there was no command to flip.
   - Each type (an image, a turned image, a box, an ellipse, a path, a stamp, a plot, a line, a turned group holding a
     text) flips both ways from the options bar: its look on the page is its mirror around its own centre (a line: its
     ends mirrored, still two plain points); one History step; flipped twice it is exactly the object it was.
   - A text alone cannot be flipped: the buttons, the right-click menu and the command palette are greyed, with a title
     saying why; a locked object neither. A selection of an image, a box and a text is mirrored around its centre, and
     the text is not mirrored (it only moves); in a turned group a text keeps its look on the page. Undo, one step.
   - An image's own things (reference figure): its inset outline stays on its pixels, its inset flips in place, a mark
     and an ROI linked to it are mirrored with it (the ROI's label still reads, next to its outline), its scale bar
     stays in its corner; a new inset of a flipped panel is flipped like it.
   - Exports of a flipped image (TIFF, SVG rendered, PDF rendered with pdf.js) are the unflipped export mirrored, pixel
     for pixel; Crop on a flipped panel takes what it shows, Adjust crop and Uncrop work on it; a layout grid keeps the
     flip; saved and opened again, the project and its SVG are unchanged. */
async function runFlipRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const $ = id => document.getElementById(id);
  const canvas = MFC.getCanvas();
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const url = p => new URL(p, document.baseURI).href;
  const F = await import(url('js/layout/flip.js')), L = await import(url('js/tools/line.js')), A = await import(url('js/tools/annotate.js'));
  const I = await import(url('js/tools/inset.js')), C = await import(url('js/tools/crop.js')), Gd = await import(url('js/layout/grid.js'));
  const Hist = await import(url('js/core/history.js'));
  const ACT = await import(url('js/core/actions.js')), D = await import(url('js/image/display-settings.js'));
  const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  const SAVED = 0.01; // History and project files keep 2 decimals
  const steps = () => MFC.getHistory().labels.length;
  const json = o => JSON.stringify(MFC_PROJECT.serializeObject(o));
  const byId = id => canvas.getObjects().find(o => o.mfcId === id) || null;
  const select = (...list) => { canvas.discardActiveObject(); canvas.setActiveObject(list.length > 1 ? new fabric.ActiveSelection(list, { canvas }) : list[0]); MFC.refreshSelectionBar(); };
  const flip = async axis => { $(axis === 'h' ? 'obj-flip-h' : 'obj-flip-v').click(); await frame(); };
  const mirror = (axis, c) => (axis === 'h' ? [-1, 0, 0, 1, 2 * c.x, 0] : [1, 0, 0, -1, 0, 2 * c.y]);
  const isMirror = (before, after, axis, c, tol = 1e-9) => { const want = fabric.util.multiplyTransformMatrices(mirror(axis, c), before); return after.every((v, i) => near(v, want[i], tol)); };
  const at = (m, axis, c) => (axis === 'h' ? { x: 2 * c.x - m[4], y: m[5] } : { x: m[4], y: 2 * c.y - m[5] });
  const show = m => m.map(v => v.toFixed(4)).join(',');
  const idle = async () => { await MFC_TIFF.whenIdle(); await frame(); for (let i = 0; i < 200 && Hist.history.restoring; i++) await frame(); await frame(); };
  const picture = (w, h) => new Promise(resolve => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'), data = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4; data.data.set([40 + x * 2, 30 + y * 4, x < 12 && y < 9 ? 250 : (x * 7 + y * 3) % 200, 255], i);
    }
    ctx.putImageData(data, 0, 0); c.toBlob(b => resolve(new File([b], 'asymmetric.png', { type: 'image/png' })), 'image/png');
  });
  const saveDescriptor = Object.getOwnPropertyDescriptor(window, 'showSaveFilePicker');
  const download = MFC_EXPORT.download;
  try {
    await MFC_PROJECT.createProject({ name: 'Flip', width: 1000, height: 700, unit: 'px', dpi: 300 });
    await frame(); document.activeElement?.blur();
    const W = 80, H = 50, X = 100, Y = 100;
    await MFC.importFiles([await picture(W, H)]); await idle();
    const img = canvas.getObjects().find(o => o.mfcType === 'mfcImage');
    img.set({ left: X, top: Y, scaleX: 1, scaleY: 1, angle: 0 }); img.setCoords(); canvas.discardActiveObject(); canvas.renderAll();
    assert('(an 80 × 50 image at 1:1 on the page)', img.width === W && img.height === H && !img.flipX, `${img.width}×${img.height}`);

    // ---- 1. Controls: titles, a text alone, a locked object ----
    select(img); await frame();
    for (const id of ['obj-flip-h', 'obj-flip-v'])
      assert(`${id}: in the options bar, enabled for an image, with a title and a name`, !$(id).disabled && /Flip (horizontal|vertical): mirror/.test($(id).title) && $(id).getAttribute('aria-label'), $(id).title);
    $('obj-flip-h').focus(); $('obj-flip-h').focus(); // Firefox: the first focus() after a canvas click can be taken back
    assert('The Flip buttons take the keyboard focus', document.activeElement === $('obj-flip-h'), `${document.activeElement && (document.activeElement.id || document.activeElement.tagName)} ${JSON.stringify($('obj-flip-h').getBoundingClientRect())} ${getComputedStyle($('obj-flip-h')).display} ${$('sel-transform').className}`); $('obj-flip-h').blur();
    assert('The Arrange menu and the command palette have Flip horizontal and Flip vertical, available for an image',
      document.querySelector('#menu-arrange-list [data-action="arrange.flip-horizontal"]') && document.querySelector('#menu-arrange-list [data-action="arrange.flip-vertical"]') &&
      ACT.actionAvailable(ACT.actionById('arrange.flip-horizontal'), D.contextOf()) && ACT.actionById('arrange.flip-vertical').category === 'Arrange');
    const menuEntries = () => ACT.itemsOf(ACT.actionById('flip'), D.contextOf());
    assert('The right-click menu has Flip horizontal and Flip vertical (a default item)', menuEntries().map(e => e.label).join() === 'Flip horizontal,Flip vertical' &&
      menuEntries().every(e => e.enabled) && ACT.defaultMenuIds().includes('flip'));
    const text = new fabric.Textbox('Label', { left: 600, top: 120, width: 120, fontSize: 30, fontFamily: 'Liberation Sans' });
    Object.assign(text, { mfcId: 'txtFlip', mfcType: 'text' }); canvas.add(text);
    select(text); await frame();
    const textBefore = json(text);
    assert('A text alone cannot be flipped: both buttons are greyed, with a title saying why', $('obj-flip-h').disabled && $('obj-flip-v').disabled && /never mirrored/.test($('obj-flip-h').title), $('obj-flip-h').title);
    assert('…the right-click menu greys both, with the same title, and the command palette does not offer them',
      menuEntries().every(e => !e.enabled && /never mirrored/.test(e.title)) && !ACT.actionAvailable(ACT.actionById('arrange.flip-horizontal'), D.contextOf()) &&
      /never mirrored/.test(ACT.titleOf(ACT.actionById('arrange.flip-vertical'), D.contextOf())));
    assert('…and asked anyway, nothing changes', F.flipSelection('h') === false && json(text) === textBefore);
    img.mfcPositionLocked = true; select(img); await frame();
    assert('A position-locked image cannot be flipped (greyed, title says it is locked)', $('obj-flip-h').disabled && /locked/.test($('obj-flip-h').title) && F.flipSelection('h') === false && !img.flipX);
    img.mfcPositionLocked = false;

    // ---- 2. Exports of a flipped image, pixel for pixel ----
    canvas.discardActiveObject(); canvas.renderAll();
    const region = (rgba, width) => { const out = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = ((Y + y) * width + X + x) * 4; out.push([rgba[i], rgba[i + 1], rgba[i + 2]]); } return out; };
    const tiff = async () => { const out = await MFC_EXPORT.buildTIFF({ page: 0 }), buf = await out.blob.arrayBuffer(), ifds = UTIF.decode(buf); UTIF.decodeImage(buf, ifds[0]); return region(UTIF.toRGBA8(ifds[0]), ifds[0].width); };
    const svg = async () => { const c = await MFC_EXPORT.renderSVG(await MFC_EXPORT.buildSVG({ page: 0 })); return region(c.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width); };
    const pdfjs = await import(url('assets/vendor/pdfjs/pdf.min.mjs'));
    pdfjs.GlobalWorkerOptions.workerSrc = url('assets/vendor/pdfjs/pdf.worker.min.mjs');
    const pdf = async () => {
      const bytes = new Uint8Array(await (await MFC_EXPORT.buildPDF()).blob.arrayBuffer());
      const doc = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, standardFontDataUrl: url('assets/vendor/pdfjs/standard_fonts/') }).promise;
      const page = await doc.getPage(1), vp = page.getViewport({ scale: MFC.getDocProps().dpi / 72 });
      const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      await page.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: vp }).promise;
      return region(c.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width);
    };
    const flipped = (pix, axis) => pix.map((_, n) => { const x = n % W, y = Math.floor(n / W); return pix[axis === 'h' ? y * W + (W - 1 - x) : (H - 1 - y) * W + x]; });
    const differ = (p, q, tol) => p.filter((v, n) => v.some((c, k) => Math.abs(c - q[n][k]) > tol)).length;
    const plain = { tiff: await tiff(), svg: await svg(), pdf: await pdf() };
    assert('(the picture is not symmetric)', differ(plain.tiff, flipped(plain.tiff, 'h'), 0) > 1000 && differ(plain.tiff, flipped(plain.tiff, 'v'), 0) > 1000);
    for (const axis of ['h', 'v']) {
      select(img); const m0 = img.calcTransformMatrix(), c0 = img.getCenterPoint(), s0 = steps(), j0 = json(img);
      await flip(axis);
      assert(`Flip ${axis === 'h' ? 'horizontal' : 'vertical'}: the image is mirrored in place (its box unchanged), in one History step`,
        (axis === 'h' ? img.flipX && !img.flipY : img.flipY && !img.flipX) && img.left === X && img.top === Y && isMirror(m0, img.calcTransformMatrix(), axis, c0) && steps() === s0 + 1, show(img.calcTransformMatrix()));
      canvas.discardActiveObject(); canvas.renderAll();
      const now = { tiff: await tiff(), svg: await svg(), pdf: await pdf() };
      assert(`…its TIFF export is the unflipped one mirrored, pixel for pixel (${axis})`, differ(now.tiff, flipped(plain.tiff, axis), 0) === 0, differ(now.tiff, flipped(plain.tiff, axis), 0));
      assert(`…its SVG export, rendered, too (${axis})`, differ(now.svg, flipped(plain.svg, axis), 0) === 0, differ(now.svg, flipped(plain.svg, axis), 0));
      assert(`…its PDF export, rendered by pdf.js, too (${axis})`, differ(now.pdf, flipped(plain.pdf, axis), 2) === 0, differ(now.pdf, flipped(plain.pdf, axis), 2));
      select(img); await flip(axis);
      assert(`Flipped twice (${axis}), it is exactly the image it was`, json(img) === j0 && img.left === X && img.top === Y);
    }

    // ---- 3. Crop, Adjust crop and Uncrop of a flipped panel; a layout grid keeps the flip ----
    select(img); await flip('h'); const flippedTiff = await tiff();
    select(img); MFC.setTool('crop'); await frame();
    C.cropRect.set({ left: X + 40, top: Y, width: 40, height: H, scaleX: 1, scaleY: 1 }); C.cropRect.setCoords(); MFC.applyCrop(); MFC.setTool('select'); await frame();
    assert('Crop of the right half of a horizontally flipped panel keeps what it showed there: the left half of the file, at the same place',
      img.cropX === 0 && img.width === 40 && img.left === X + 40 && img.flipX, `${img.cropX} ${img.width} ${img.left}`);
    canvas.discardActiveObject(); canvas.renderAll();
    const croppedTiff = await tiff(), shownBefore = flippedTiff.filter((_, n) => n % W >= 40), shownNow = croppedTiff.filter((_, n) => n % W >= 40);
    assert('…exported, those pixels are exactly the ones the flipped panel showed', differ(shownNow, shownBefore, 0) === 0, differ(shownNow, shownBefore, 0));
    select(img); $('obj-adjust-crop').click(); await frame();
    const helper = canvas.getObjects().find(o => o.mfcIsPreview && o.type === 'image');
    assert('Adjust crop opens on a flipped panel (no longer refused), its whole frame shown flipped the same way, lined up with the crop',
      C.cropRect && helper && helper.flipX && near(helper.left, X, 1e-9), helper && helper.left);
    MFC.applyCrop(); MFC.setTool('select'); await frame();
    assert('…applied unchanged, the crop and the place stay', img.cropX === 0 && img.width === 40 && img.left === X + 40);
    select(img); await frame(); $('obj-uncrop').click(); await frame();
    canvas.discardActiveObject(); canvas.renderAll();
    assert('Uncrop of the flipped panel gives back the whole flipped panel, where it was', img.cropX === 0 && img.width === W && img.left === X && differ(await tiff(), flippedTiff, 0) === 0, img.left);
    const grid = Gd.createGrid([img], { cellW: 20 });
    assert('A flipped panel placed in a layout grid stays flipped, and stays flipped when the grid lays it out again', grid && img.flipX && (Gd.relayoutGrids(), img.flipX), grid && img.flipX);
    canvas.remove(grid); delete img.mfcGridId;
    select(img); await flip('h'); img.set({ left: X, top: Y, scaleX: 1, scaleY: 1 }); img.setCoords();

    // ---- 4. Each type flips both ways, and twice gives it back ----
    const shape = (o, id, kind) => { Object.assign(o, { mfcId: id, mfcType: 'shape' }, kind ? { mfcShapeKind: kind } : {}); canvas.add(o); return o; };
    const box = shape(new fabric.Rect({ left: 300, top: 300, width: 60, height: 30, angle: 20, fill: '#d0342c', strokeWidth: 0 }), 'shpBox');
    const ellipse = shape(new fabric.Ellipse({ left: 420, top: 300, rx: 40, ry: 15, angle: -35, fill: '#2c6cd0', strokeWidth: 0 }), 'shpEllipse', 'ellipse');
    const path = shape(new fabric.Path('M 0 0 L 60 10 L 20 40 Z', { left: 520, top: 300, fill: '#2a2', strokeWidth: 2, stroke: '#000' }), 'shpPath', 'path');
    const stamp = A.placeStamp('arrowhead', new fabric.Point(650, 320));
    const line = shape(new fabric.Path('M 700 400 L 820 460', { stroke: '#000', strokeWidth: 4, fill: 'transparent', strokeUniform: true }), 'shpLine', 'line');
    MFC.installPathControls(line);
    const plotFile = new File(['<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 120 80"><rect x="5" y="5" width="30" height="60" fill="#c33"/><circle cx="90" cy="20" r="12" fill="#33c"/></svg>'], 'plot.svg', { type: 'image/svg+xml' });
    await MFC.importFiles([plotFile]); await idle();
    const plot = canvas.getObjects().find(o => o.mfcType === 'mfcVector');
    plot.set({ left: 300, top: 450, angle: 10 }); plot.setCoords();
    assert('(a box, an ellipse, a path, a stamp, a line and a plot)', stamp && plot && L.isLine(line));
    img.set({ angle: 30 }); img.setCoords();
    for (const [name, o] of [['A turned image', img], ['A turned box', box], ['A turned ellipse', ellipse], ['A path', path], ['A stamp', stamp], ['A turned plot', plot]]) {
      for (const axis of ['h', 'v']) {
        select(o); await frame();
        const m0 = o.calcTransformMatrix(), c0 = o.getCenterPoint(), j0 = json(o), s0 = steps();
        await flip(axis);
        const c1 = o.getCenterPoint();
        assert(`${name}, flipped ${axis === 'h' ? 'horizontally' : 'vertically'}: its look is its mirror around its centre, in one step`,
          isMirror(m0, o.calcTransformMatrix(), axis, c0) && near(c1.x, c0.x, 1e-9) && near(c1.y, c0.y, 1e-9) && steps() === s0 + 1, show(o.calcTransformMatrix()) + ' vs ' + show(m0));
        select(o); await flip(axis);
        assert(`…flipped twice, exactly the object it was (${axis})`, json(o) === j0, json(o));
      }
    }
    assert('A turned object flipped turns the other way: 30° becomes −30°', (select(img), F.flipSelection('h'), near(img.angle, -30)) && (F.flipSelection('h'), near(img.angle, 30)), img.angle);
    img.set({ angle: 0 }); img.setCoords();
    for (const axis of ['h', 'v']) {
      select(line); await frame();
      const [a, b] = L.lineEnds(line), mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, j0 = json(line);
      await flip(axis);
      const [a1, b1] = L.lineEnds(line), m = p => (axis === 'h' ? { x: 2 * mid.x - p.x, y: p.y } : { x: p.x, y: 2 * mid.y - p.y });
      assert(`A line flipped (${axis}) has its two ends mirrored around its middle and stays two plain points with its end handles`,
        near(a1.x, m(a).x) && near(a1.y, m(a).y) && near(b1.x, m(b).x) && near(b1.y, m(b).y) && line.scaleX === 1 && !line.flipX && !line.flipY && !line.angle && Object.keys(line.controls).join() === 'p0,p1');
      select(line); await flip(axis);
      assert(`…flipped twice, it is the line it was (${axis})`, json(line) === j0, json(line));
    }
    // A turned group holding a box and a text.
    const inner = shape(new fabric.Rect({ left: 600, top: 520, width: 50, height: 20, fill: '#a3a', strokeWidth: 0 }), 'shpInner');
    const caption = new fabric.Textbox('Caption', { left: 670, top: 520, width: 110, fontSize: 24, fontFamily: 'Liberation Sans' });
    Object.assign(caption, { mfcId: 'txtCaption', mfcType: 'text' }); canvas.add(caption);
    select(inner, caption); MFC.groupSelection(); const group = canvas.getActiveObject();
    group.set({ angle: 25 }); group.setCoords();
    for (const axis of ['h', 'v']) {
      select(group); await frame();
      const c0 = group.getCenterPoint(), mi = inner.calcTransformMatrix(), mt = caption.calcTransformMatrix(), j0 = json(group);
      await flip(axis);
      const t1 = caption.calcTransformMatrix(), want = at(mt, axis, c0);
      assert(`A turned group flipped (${axis}): the box in it is mirrored around the group's centre`, isMirror(mi, inner.calcTransformMatrix(), axis, c0, 1e-6), show(inner.calcTransformMatrix()));
      assert(`…the text in it keeps its look on the page (not mirrored, same angle) and only its place is mirrored`,
        [0, 1, 2, 3].every(i => near(t1[i], mt[i], 1e-9)) && near(t1[4], want.x, 1e-6) && near(t1[5], want.y, 1e-6), show(t1) + ' vs ' + show(mt));
      select(group); await flip(axis);
      assert(`…flipped twice, the group is what it was (${axis})`, json(group) === j0, json(group));
    }
    canvas.discardActiveObject(); [group, box, ellipse, path, stamp, line, plot].forEach(o => canvas.remove(o)); canvas.renderAll();

    // ---- 5. A selection of an image, a box and a text ----
    const red = shape(new fabric.Rect({ left: 300, top: 120, width: 70, height: 40, angle: 15, fill: '#d0342c', strokeWidth: 0 }), 'shpRed');
    text.set({ angle: 10 }); text.setCoords();
    canvas.discardActiveObject(); Hist.pushHistory(); // the step Undo goes back to
    const state0 = JSON.stringify(MFC_PROJECT.captureState().objects);
    select(img, red, text);
    const sel = canvas.getActiveObject(), c0 = sel.getCenterPoint(), before = [img, red, text].map(o => o.calcTransformMatrix()), s0 = steps();
    await flip('h');
    const now = canvas.getActiveObject(), tm = text.calcTransformMatrix(), want = at(before[2], 'h', c0);
    assert('A selection of an image, a box and a text flips around its centre: the image and the box are mirrored',
      isMirror(before[0], img.calcTransformMatrix(), 'h', c0, 1e-6) && isMirror(before[1], red.calcTransformMatrix(), 'h', c0, 1e-6), show(img.calcTransformMatrix()));
    assert('…the text is not mirrored: it still reads left to right at its angle, and only its place is mirrored',
      !text.flipX && !text.flipY && near(text.angle, 10) && [0, 1, 2, 3].every(i => near(tm[i], before[2][i], 1e-9)) && near(tm[4], want.x, 1e-6) && near(tm[5], want.y, 1e-6), show(tm));
    assert('…the three stay selected, in one History step', now && now.type === 'activeSelection' && now.getObjects().length === 3 && steps() === s0 + 1);
    $('btn-undo').click(); await idle(); canvas.discardActiveObject();
    { const now0 = MFC_PROJECT.captureState().objects, was0 = JSON.parse(state0);
      const diffs = now0.map((o, i) => Object.keys(o).filter(k => JSON.stringify(o[k]) !== JSON.stringify(was0[i] && was0[i][k])).map(k => `${o.mfcId}.${k}: ${JSON.stringify(was0[i] && was0[i][k])} → ${JSON.stringify(o[k])}`)).flat();
      assert('Undo brings the three back as they were, in one step', JSON.stringify(now0) === state0, diffs.join('; ').slice(0, 800)); }
    $('btn-redo').click(); await idle();
    const redone = byId(img.mfcId);
    assert('…and Redo flips them again', redone && redone.flipX && !byId('txtFlip').flipX);
    canvas.discardActiveObject(); canvas.renderAll();
    const flippedState = JSON.stringify(MFC_PROJECT.captureState().objects), svg1 = (await MFC_EXPORT.buildSVG()).svg;

    // ---- 6. Saved and opened again ----
    delete window.showSaveFilePicker; if (window.showSaveFilePicker) window.showSaveFilePicker = undefined;
    let file = null; MFC_EXPORT.download = (blob, name) => { file = { blob, name }; };
    await MFC_PROJECT.saveProject(false);
    await MFC_PROJECT.loadProject(new File([file.blob], file.name));
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove()); await idle();
    const reopenedState = JSON.stringify(MFC_PROJECT.captureState().objects), svg2 = (await MFC_EXPORT.buildSVG()).svg;
    const firstDiff = (x, y) => { let i = 0; while (i < x.length && x[i] === y[i]) i++; return i >= x.length && x.length === y.length ? 'same' : x.slice(Math.max(0, i - 120), i + 120) + ' ≠ ' + y.slice(Math.max(0, i - 120), i + 120); };
    assert('A flipped project saved and opened again is unchanged, and so is its SVG export', reopenedState === flippedState && svg2 === svg1,
      reopenedState === flippedState ? 'svg: ' + firstDiff(svg2, svg1) : 'state: ' + firstDiff(reopenedState, flippedState));

    // ---- 7. What belongs to an image (the reference figure) ----
    const bytes = await (await fetch('tests/fixtures/reference.mfcproj.zip', { cache: 'no-store' })).arrayBuffer();
    await MFC_PROJECT.loadProject(new File([bytes], 'reference.mfcproj.zip'));
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove()); await idle();
    const ref = byId('img1'), inset = byId('img3'), contour = inset && byId(inset.mfcInsetContourId);
    const bar = canvas.getObjects().find(o => o.mfcType === 'scalebar' && o.mfcAttachedTo === 'img1' && o.mfcCorner);
    assert('(img1 has an inset outline, an inset and a corner scale bar)', ref && contour && inset.mfcInsetSourceId === 'img1' && bar);
    select(bar); await frame();
    assert('A scale bar alone cannot be flipped (greyed, with why)', $('obj-flip-h').disabled && /never mirrored/.test($('obj-flip-h').title));
    const rb = ref.getBoundingRect(true, true);
    const mark = A.placeStamp('arrowhead', new fabric.Point(rb.left + rb.width * 0.2, rb.top + rb.height * 0.3));
    mark.mfcAnnotationFor = 'img1'; A.onObjectModified(mark);
    const roi = new fabric.Rect({ left: rb.left + rb.width * 0.6, top: rb.top + rb.height * 0.5, width: 30, height: 20, fill: 'transparent', stroke: '#ff0', strokeWidth: 2 });
    Object.assign(roi, { mfcId: 'shpRoi', mfcType: 'shape', mfcRoi: true, mfcAnnotationFor: 'img1' }); canvas.add(roi); A.onObjectModified(roi);
    const roiLabel = new fabric.Textbox('ROI 1', { left: roi.left, top: roi.top - 20, width: 60, fontSize: 14, fontFamily: 'Liberation Sans' });
    Object.assign(roiLabel, { mfcId: 'txtRoi', mfcType: 'text', mfcRoiFor: 'shpRoi', mfcAnnotationFor: 'img1', mfcRoiOffset: { dx: 0, dy: -20 } }); canvas.add(roiLabel);
    canvas.renderAll();
    I.followSourceImage(ref); // the outline where its panel puts it
    const centre = ref.getCenterPoint(), crop0 = ['mfcCropX', 'mfcCropY', 'mfcCropW', 'mfcCropH'].map(k => contour[k]), cBox = contour.getBoundingRect(true, true);
    const covers = () => { const r = I.contourSourceRegion(contour, ref); return [r.left, r.top, r.right, r.bottom]; }, covered = covers();
    const markM = mark.calcTransformMatrix(), roiM = roi.calcTransformMatrix(), u0 = mark.mfcAnnotationAnchor.u, insetC = inset.getCenterPoint(), insetFlip = !!inset.flipX;
    const barBox = bar.getBoundingRect(true, true), ref0 = JSON.stringify(MFC_PROJECT.captureState().objects), s1 = steps();
    select(ref); await flip('h');
    const cBox1 = contour.getBoundingRect(true, true);
    assert('Flipping img1: its inset outline stays on the same pixels of the file (it covers the same region of it), an upright box of the same size',
      ['mfcCropX', 'mfcCropY', 'mfcCropW', 'mfcCropH'].every((k, i) => near(contour[k], crop0[i], 1e-9)) && covers().every((v, i) => near(v, covered[i], 1e-6)) &&
      near(cBox1.top, cBox.top, 1e-6) && near(cBox1.width, cBox.width, 1e-6) && contour.scaleX > 0 && contour.scaleY > 0 && !((contour.angle || 0) % 360) &&
      cBox1.left + cBox1.width / 2 > centre.x !== cBox.left + cBox.width / 2 > centre.x, `${covers()} vs ${covered}; ${cBox.left} → ${cBox1.left}`);
    assert('…its inset flips in place, showing its region the way the panel does', !!inset.flipX !== insetFlip && near(inset.getCenterPoint().x, insetC.x, 1e-9) && near(inset.getCenterPoint().y, insetC.y, 1e-9));
    assert('…a mark linked to it is mirrored with it, around the same centre (it stays on its pixels)', isMirror(markM, mark.calcTransformMatrix(), 'h', centre, 1e-6) && near(mark.mfcAnnotationAnchor.u, 1 - u0, 1e-6), show(mark.calcTransformMatrix()));
    const rB = roi.getBoundingRect(true, true);
    assert('…an ROI too, and its label is not mirrored and stays next to its outline', isMirror(roiM, roi.calcTransformMatrix(), 'h', centre, 1e-6) && !roiLabel.flipX &&
      near(roiLabel.left, rB.left + roiLabel.mfcRoiOffset.dx, 1e-6) && near(roiLabel.top, rB.top + roiLabel.mfcRoiOffset.dy, 1e-6) && roiLabel.mfcRoiOffset.dy === -20);
    const barBox1 = bar.getBoundingRect(true, true);
    assert('…its scale bar stays in its corner of the panel, readable', near(barBox1.left, barBox.left, 1e-6) && near(barBox1.top, barBox.top, 1e-6) && !bar.flipX);
    assert('…all in one History step', steps() === s1 + 1);
    select(ref); await flip('h');
    const objectDiffs = (now, was) => now.map((o, i) => Object.keys(o).filter(k => JSON.stringify(o[k]) !== JSON.stringify(was[i] && was[i][k])).map(k => `${o.mfcId}.${k}: ${JSON.stringify(was[i] && was[i][k]).slice(0, 80)} → ${JSON.stringify(o[k]).slice(0, 80)}`)).flat().join('; ').slice(0, 900);
    const refNow = MFC_PROJECT.captureState().objects;
    assert('Flipped back, everything is where it was (the outline included)', JSON.stringify(refNow) === ref0 &&
      near(contour.getBoundingRect(true, true).left, cBox.left, SAVED) && near(contour.getBoundingRect(true, true).top, cBox.top, SAVED), `${JSON.stringify(refNow) === ref0} ${refNow.length}/${JSON.parse(ref0).length} box ${contour.getBoundingRect(true, true).left},${contour.getBoundingRect(true, true).top} vs ${cBox.left},${cBox.top} ` + objectDiffs(refNow, JSON.parse(ref0)) + objectDiffs(JSON.parse(ref0), refNow));
    select(ref); await flip('v');
    const outline = I.makeInsetContour(rb.left + 10, rb.top + 10, 40, 30, ref); I.finishInsetContour(outline); I.createInsetFromContour(outline); await idle();
    const newInset = canvas.getObjects().find(o => o.mfcIsInset && o.mfcInsetContourId === outline.mfcId);
    assert('A new inset of a flipped panel is flipped like it', newInset && newInset.flipY && !newInset.flipX);
  } finally {
    MFC_EXPORT.download = download;
    if (saveDescriptor) Object.defineProperty(window, 'showSaveFilePicker', saveDescriptor); else delete window.showSaveFilePicker;
    document.querySelectorAll('.context-menu, .recovery-modal').forEach(m => m.remove());
    MFC.setTool('select');
  }
  return checks;
}
