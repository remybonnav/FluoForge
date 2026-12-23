/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The Shape panel's icons, arrows and new shapes (P7-T6, 1.0.8; js/tools/shape-kinds.js, shape-options.js, shape.js).
   Before, three text buttons (Box, Ellipse, Line), and no arrow, rounded box, triangle or star.
   - Nine icon toggles in a toolbar: one pressed, each with a title and a name, arrow keys move between them, Space
     chooses; Rectangle / Square is greyed for lines, arrows and block arrows.
   - Every shape is drawn with real mouse events by dragging (either way, and with Shift) and by a click, in one
     History step, then Undo and Redo.
   - Arrowheads: Start, End and Size on the selected lines and the next one; the icon pressed follows; an arrow keeps
     its two end handles, its heads after a flip, Modify points and a group; a plain line has no arrowhead field.
   - Star: points and inner radius, on the selected star (its box unchanged) and the next one.
   - Block arrow, triangle, star and rounded box crop an image; names in Layers and History.
   - The tool stays on after a shape; an object under the mouse that is not an image is selected instead (P7-T6a).
   - Saved (format 17) and reopened unchanged; SVG, TIFF and PDF exports look as on screen; Copy holds whole heads. */
async function runShapeToolsRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const $ = id => document.getElementById(id);
  const canvas = MFC.getCanvas();
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const url = p => new URL(p, document.baseURI).href;
  const K = await import(url('js/tools/shape-kinds.js')), L = await import(url('js/tools/line.js')), Z = await import(url('js/core/zoom.js'));
  const F = await import(url('js/layout/flip.js')), P = await import(url('js/tools/path.js')), C = await import(url('js/tools/crop.js'));
  const Hist = await import(url('js/core/history.js')), Lay = await import(url('js/ui/layers.js')), X = await import(url('js/ui/copy-external.js'));
  const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  const k = () => canvas.upperCanvasEl.getBoundingClientRect().width / canvas.getWidth();
  const client = (x, y) => { const r = canvas.upperCanvasEl.getBoundingClientRect(), v = canvas.viewportTransform; return { clientX: r.left + (x * v[0] + v[4]) * k(), clientY: r.top + (y * v[3] + v[5]) * k() }; };
  const mouse = (type, at, keys = {}, buttons = 1) => (type === 'mousedown' ? canvas.upperCanvasEl : document).dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons, ...keys, ...at }));
  const drag = async (x0, y0, x1, y1, keys = {}) => {
    mouse('mousedown', client(x0, y0), keys);
    for (const f of [0.3, 0.7, 1]) mouse('mousemove', client(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f), keys);
    mouse('mouseup', client(x1, y1), keys, 0); await frame();
  };
  const click = async (x, y) => { mouse('mousedown', client(x, y)); mouse('mouseup', client(x, y), {}, 0); await frame(); };
  const icon = kind => document.querySelector(`#shape-kinds [data-shape-kind="${kind}"]`);
  const pressed = () => [...document.querySelectorAll('#shape-kinds [aria-pressed="true"]')].map(b => b.dataset.shapeKind).join();
  const choose = async kind => { MFC.setTool('shape'); icon(kind).click(); await frame(); };
  const draw = async (kind, ...at) => { canvas.discardActiveObject(); await choose(kind); await drag(...at); return canvas.getActiveObject(); };
  const change = async (id, value) => { $(id).value = value; $(id).dispatchEvent(new Event('change', { bubbles: true })); await frame(); };
  const steps = () => MFC.getHistory().labels.length;
  const label = () => MFC.getHistory().labels.at(-1);
  const byId = id => canvas.getObjects().find(o => o.mfcId === id);
  const select = (...list) => { canvas.discardActiveObject(); canvas.setActiveObject(list.length > 1 ? new fabric.ActiveSelection(list, { canvas }) : list[0]); MFC.refreshSelectionBar(); };
  const idle = async () => { await frame(); for (let i = 0; i < 200 && Hist.history.restoring; i++) await frame(); await frame(); };
  /** The outline's box on the page, without the stroke. */
  const boxOf = o => { const c = o.getCenterPoint(), w = (o.type === 'ellipse' ? o.rx * 2 : o.width) * o.scaleX, h = (o.type === 'ellipse' ? o.ry * 2 : o.height) * o.scaleY; return { x: c.x - w / 2, y: c.y - h / 2, w, h }; };
  const px = () => 1.01 / Z.zoomLevel / k(); // mouse events land on whole screen pixels
  const show = o => JSON.stringify(boxOf(o));
  const KINDS = ['rect', 'rounded', 'ellipse', 'line', 'arrow', 'double-arrow', 'block-arrow', 'triangle', 'star'];
  const shapes = () => canvas.getObjects().filter(o => o.mfcType === 'shape');
  try {
    await MFC_PROJECT.createProject({ name: 'Shapes', width: 1000, height: 700, unit: 'px', dpi: 300 });
    await frame(); document.activeElement?.blur(); Z.zoomToPage(); await frame();

    // ---- 1. The icons ----
    MFC.setTool('shape'); await frame();
    const icons = [...$('shape-kinds').querySelectorAll('button')];
    assert('The Shape panel has nine icons, in a toolbar with a name', icons.map(b => b.dataset.shapeKind).join() === KINDS.join() && $('shape-kinds').getAttribute('role') === 'toolbar' && $('shape-kinds').getAttribute('aria-label'));
    assert('Each has a name, a title and a drawing in the text colour', icons.every(b => { const use = b.querySelector('use'); return b.getAttribute('aria-label') && b.title.startsWith(b.getAttribute('aria-label')) && document.querySelector(use.getAttribute('href')) && !/#[0-9a-f]{3}/i.test(document.querySelector(use.getAttribute('href')).innerHTML); }));
    const rects = icons.map(b => b.getBoundingClientRect());
    assert('They sit on one row, none narrower than its drawing', rects.every(r => near(r.top, rects[0].top, 1) && r.width >= 20), rects.map(r => r.width.toFixed(1)).join());
    for (const kind of KINDS) {
      await choose(kind);
      assert(`Choosing ${kind} presses that icon only`, pressed() === kind, pressed());
      assert(`…Rectangle / Square is ${K.ASPECT_KINDS.includes(kind) ? 'available' : 'greyed'}`, $('shape-mode-square').disabled === !K.ASPECT_KINDS.includes(kind) && $('shape-mode-rect').disabled === $('shape-mode-square').disabled);
      assert('…the Arrowheads section shows for lines and arrows, the Star section for a star', $('shape-arrow-section').classList.contains('hidden') === !K.LINE_KINDS.includes(kind) && $('shape-star-section').classList.contains('hidden') === (kind !== 'star'));
    }
    await choose('rect'); icons[0].focus(); icons[0].focus();
    const key = (code, target = document.activeElement) => target.dispatchEvent(new KeyboardEvent('keydown', { key: code, bubbles: true, cancelable: true }));
    key('ArrowRight'); const second = document.activeElement; key('End'); const last = document.activeElement; key('ArrowRight');
    assert('Arrow keys, Home and End move between the icons, without choosing', second === icons[1] && last === icons[8] && document.activeElement === icons[0] && pressed() === 'rect', document.activeElement && document.activeElement.title);
    document.activeElement.blur();

    assert('Rectangle and Square show their whole names', ['shape-mode-rect', 'shape-mode-square'].every(id => $(id).scrollWidth <= $(id).clientWidth + 1), $('shape-mode-rect').scrollWidth);

    // ---- 2. Drawn by dragging ----
    const made = {};
    const at = { rect: [40, 40], rounded: [200, 40], ellipse: [360, 40], 'block-arrow': [520, 40], triangle: [680, 40], star: [840, 40] };
    for (const [kind, [x, y]] of Object.entries(at)) {
      const before = steps(), o = made[kind] = await draw(kind, x, y, x + 120, y + 80), b = boxOf(o), extra = OUTLINE(kind) ? 0 : o.strokeWidth / 2;
      assert(`A ${kind} dragged over 120 × 80 fills that box, in one History step, selected, and the Shape tool stays on`,
        near(b.x, x + extra, px()) && near(b.y, y + extra, px()) && near(b.w, 120, 2 * px()) && near(b.h, 80, 2 * px()) && steps() === before + 1 && canvas.getActiveObject() === o && $('tool-shape').getAttribute('aria-pressed') === 'true', `${show(o)} steps ${steps() - before}`);
    }
    function OUTLINE(kind) { return K.OUTLINE_KINDS.includes(kind); }
    assert('The rounded box has round corners, a fifth of its shorter side', near(made.rounded.rx, made.rounded.height / 5) && near(made.rounded.ry, made.rounded.rx) && made.rounded.rx > 10);
    assert('Each has the panel\'s stroke, and its kind', Object.entries(made).every(([kind, o]) => o.stroke === $('shape-stroke-color').value && (o.mfcShapeKind || 'rect') === kind));
    const tip = o => { const m = o.calcTransformMatrix(); return o.path.filter(c => c[0] !== 'Z').map(c => fabric.util.transformPoint(new fabric.Point(c[1] - o.pathOffset.x, c[2] - o.pathOffset.y), m)); };
    assert('A block arrow dragged to the right points right', near(tip(made['block-arrow'])[3].x, 640, px()));
    const back = await draw('block-arrow', 640, 240, 520, 160);
    assert('…dragged to the left it points left, in the box dragged', near(tip(back)[3].x, 520, px()) && near(boxOf(back).y, 160, px()) && near(boxOf(back).w, 120, 2 * px()), show(back));
    assert('A triangle has its tip at the top, in the middle', near(tip(made.triangle)[0].x, 740, px()) && near(tip(made.triangle)[0].y, 40, px()));
    assert('A star has ten corners (five points)', made.star.path.length === 11 && made.star.mfcStarPoints === 5 && made.star.mfcStarInner === 42);
    canvas.remove(back);

    const square = await draw('rounded', 40, 160, 120, 200, { shiftKey: true });
    const tri = await draw('triangle', 200, 160, 300, 200, { shiftKey: true });
    assert('Shift: a triangle has equal sides', near(boxOf(tri).w / boxOf(tri).h, 2 / Math.sqrt(3), 1e-9) && near(boxOf(square).w, boxOf(square).h, 1e-9), show(tri));
    $('shape-mode-square').click();
    const reg = await draw('star', 360, 160, 460, 200);
    const cs = tip(reg), centre = { x: cs[0].x, y: 0 }, outer = cs.filter((_, i) => i % 2 === 0), side = i => Math.hypot(outer[i].x - outer[(i + 1) % 5].x, outer[i].y - outer[(i + 1) % 5].y);
    assert('Square: a star is regular (its points at equal distances)', [1, 2, 3, 4].every(i => near(side(i), side(0), 1e-6)) && centre.x > 0, [0, 1, 2, 3, 4].map(side).join());
    $('shape-mode-rect').click();
    [square, tri, reg].forEach(o => canvas.remove(o));

    // ---- 3. Placed by a click; lines and arrows ----
    for (const kind of KINDS) {
      canvas.discardActiveObject(); await choose(kind); await click(300, 300);
      const o = canvas.getActiveObject(), b = o && boxOf(o);
      assert(`A click with ${kind} places one of a default size there`, o && b.w >= 100 && b.h >= 60 && near(b.x, 300, px() + 2) && near(b.y, 300, px() + 2), o && show(o));
      canvas.remove(o);
    }
    const line = await draw('line', 40, 300, 240, 300), arrow = await draw('arrow', 40, 340, 240, 340), both = await draw('double-arrow', 40, 380, 240, 380, { shiftKey: true });
    const ends = o => L.lineEnds(o);
    assert('An arrow is a line of two points, tail first, with two end handles', [arrow, both].every(o => L.isLine(o) && Object.keys(o.controls).join() === 'p0,p1' && !o.hasBorders) && near(ends(arrow)[0].x, 40, px()) && near(ends(arrow)[1].x, 240, px()));
    assert('Arrow: a filled head at its end; Double arrow: at both ends; Line: no arrowhead field at all',
      !arrow.mfcArrowStart.replace('none', '') && arrow.mfcArrowEnd === 'arrow' && both.mfcArrowStart === 'arrow' && both.mfcArrowEnd === 'arrow' && !Object.keys(line).some(key => /^mfcArrow/.test(key)));
    assert('Shift keeps a double arrow horizontal', near(ends(both)[0].y, ends(both)[1].y, 1e-9));
    assert('History and Layers name them', label() === 'Added double arrow' && Lay.baseLayerLabel(arrow) === 'Arrow' && Lay.baseLayerLabel(line) === 'Line' && Lay.baseLayerLabel(made.rounded) === 'Rounded box' && Lay.baseLayerLabel(made['block-arrow']) === 'Block arrow', label());

    // ---- 4. The Arrowheads section ----
    select(line); await frame();
    assert('With a line selected, the section shows its heads (none), and Size is greyed', !$('shape-arrow-section').classList.contains('hidden') && $('shape-arrow-start').value === 'none' && $('shape-arrow-end').value === 'none' && $('shape-arrow-size').disabled);
    const plainLine = JSON.stringify(MFC_PROJECT.serializeObject(line));
    let before = steps();
    await change('shape-arrow-end', 'open');
    assert('End: Open puts an open head on the selected line, in one History step', line.mfcArrowEnd === 'open' && line.mfcArrowStart === 'none' && steps() === before + 1, steps() - before);
    before = steps(); await change('shape-arrow-size', '200');
    const head = P.pathArrowGeometry(line, false), base = Math.max(10, line.strokeWidth * 4);
    assert('Size 200 % doubles the head', near(head[0].x - head[1].x, 2 * base, 1e-6) && line.mfcArrowSize === 200 && steps() === before + 1, head[0].x - head[1].x);
    await change('shape-arrow-size', '9999'); assert('A size too large is brought back to 400', line.mfcArrowSize === 400 && $('shape-arrow-size').value === '400');
    await change('shape-arrow-size', ''); assert('An empty size changes nothing', line.mfcArrowSize === 400 && $('shape-arrow-size').value === '400', $('shape-arrow-size').value);
    await change('shape-arrow-size', '100');
    await change('shape-arrow-end', 'none');
    assert('End: None gives back exactly the plain line', JSON.stringify(MFC_PROJECT.serializeObject(line)) === plainLine);
    select(line, arrow); await frame(); await change('shape-arrow-start', 'open');
    assert('With several lines selected, only the setting changed is copied', line.mfcArrowStart === 'open' && !line.mfcArrowEnd.replace('none', '') && arrow.mfcArrowStart === 'open' && arrow.mfcArrowEnd === 'arrow');
    canvas.discardActiveObject(); await choose('line'); await change('shape-arrow-end', 'open');
    assert('With nothing selected, giving the next line a head presses Arrow', pressed() === 'arrow', pressed());
    await change('shape-arrow-start', 'open'); assert('…two heads press Double arrow', pressed() === 'double-arrow', pressed());
    await change('shape-arrow-start', 'none'); await drag(40, 420, 240, 420);
    const next = canvas.getActiveObject();
    assert('…and the next one drawn has them', next.mfcArrowEnd === 'open' && next.mfcArrowStart === 'none' && next.strokeLineCap === 'round');
    await choose('line'); assert('Choosing Line takes the heads away from the next line', $('shape-arrow-end').value === 'none' && $('shape-arrow-start').value === 'none');

    // ---- 5. What an arrow keeps ----
    select(next); await frame(); F.flipSelection('h');
    assert('Flipped, an arrow keeps its head, at the mirrored end', next.mfcArrowEnd === 'open' && near(ends(next)[1].x, 40, 2 * px()) && L.isLine(next), JSON.stringify(ends(next)));
    const arrowJson = JSON.stringify(MFC_PROJECT.serializeObject(next)); before = steps();
    P.modifyPoints(next); P.exitPathEdit(next); await frame();
    assert('Modify points left unchanged gives back the same arrow, without a History step', JSON.stringify(MFC_PROJECT.serializeObject(next)) === arrowJson && steps() === before && Object.keys(next.controls).join() === 'p0,p1', JSON.stringify(MFC_PROJECT.serializeObject(next)) + arrowJson);
    const ink = (o, x, y, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.translate(-x, -y); o.render(g); const d = g.getImageData(0, 0, w, h).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 128) n++; return n; };
    // Large heads at the edge of a large group: Fabric's margin around a group's picture hides the fault for small ones.
    const big = () => { const o = new fabric.Path('M 20 380 L 220 380', { stroke: '#000', strokeWidth: 12, fill: '', strokeUniform: true }); Object.assign(o, { mfcType: 'shape', mfcShapeKind: 'line', mfcArrowEnd: 'arrow', mfcArrowSize: 300 }); MFC.installPathControls(o); return o; };
    const alone = ink(big(), 0, 280, 300, 200), group = new fabric.Group([big(), new fabric.Rect({ left: 100, top: 730, width: 4, height: 4, fill: '#000', strokeWidth: 0 })]);
    const grouped = ink(group, 0, 280, 300, 200);
    assert('Grouped, an arrow is drawn with its whole heads', alone > 5000 && grouped === alone, `${grouped} of ${alone}`);
    select(both, arrow); MFC.groupSelection(); MFC.ungroupSelection(); await frame();
    assert('Grouped and ungrouped, arrows keep their heads and end handles', [both, arrow].every(o => byId(o.mfcId).mfcArrowEnd === 'arrow' && Object.keys(byId(o.mfcId).controls).join() === 'p0,p1'));
    select(byId(both.mfcId)); await frame();
    const area = X.selectionArea().bounds;
    assert('Copy for other software takes whole arrowheads, not only the line', area.height >= 0.9 * base - 1 && area.left <= 40 + px() && area.left + area.width >= 240 - px(), JSON.stringify(area));

    // ---- 6. The Star section ----
    const star = made.star; select(star); await frame();
    assert('With a star selected, the section shows its points and inner radius', !$('shape-star-section').classList.contains('hidden') && $('shape-star-points').value === '5' && $('shape-star-inner').value === '42' && $('shape-arrow-section').classList.contains('hidden'));
    star.set({ scaleX: 1.5, angle: 20 }); star.setCoords();
    const b0 = boxOf(star); before = steps();
    await change('shape-star-points', '8');
    assert('Eight points: the star has them, in the same box, in one History step', star.path.length === 17 && ['x', 'y', 'w', 'h'].every(key => near(boxOf(star)[key], b0[key], 1e-6)) && star.angle === 20 && steps() === before + 1, show(star) + JSON.stringify(b0));
    await change('shape-star-inner', '70'); assert('Its inner radius is set the same way', star.mfcStarInner === 70 && near(boxOf(star).w, b0.w, 1e-6));
    await change('shape-star-points', '99'); assert('Too many points are brought back to 12', star.mfcStarPoints === 12 && $('shape-star-points').value === '12');
    const star2 = await draw('star', 840, 200, 940, 290); assert('The next star drawn has the same settings', star2.mfcStarPoints === 12 && star2.mfcStarInner === 70);
    await MFC.undo(); await idle(); assert('Undo removes it', !byId(star2.mfcId));
    await MFC.undo(); await idle(); assert('…then gives back the star of 8 points', byId(star.mfcId).mfcStarPoints === 8 && byId(star.mfcId).path.length === 17, byId(star.mfcId).mfcStarPoints);
    await MFC.redo(); await idle(); await MFC.redo(); await idle(); assert('Redo puts both back', byId(star2.mfcId) && byId(star.mfcId).mfcStarPoints === 12);

    // ---- 7. Exports look as on screen ----
    canvas.discardActiveObject();
    shapes().forEach((o, i) => { o.set({ stroke: '#102030', strokeWidth: 5 }); if (!L.isLine(o)) o.set('fill', ['#e07030', '#40a060', '#5070d0'][i % 3]); o.dirty = true; });
    byId(made.rounded.mfcId).set({ scaleX: 1.3, angle: 8 }); shapes().forEach(o => o.setCoords()); canvas.renderAll();
    const W = 1000, H = 700, screen = document.createElement('canvas'); screen.width = W; screen.height = H;
    const ctx = screen.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); shapes().forEach(o => o.render(ctx));
    const wanted = ctx.getImageData(0, 0, W, H).data;
    const differ = data => { let n = 0; for (let i = 0; i < W * H * 4; i += 4) if (Math.abs(data[i] - wanted[i]) > 90 || Math.abs(data[i + 1] - wanted[i + 1]) > 90 || Math.abs(data[i + 2] - wanted[i + 2]) > 90) n++; return n; };
    const inked = (() => { let n = 0; for (let i = 0; i < wanted.length; i += 4) if (wanted[i] < 250) n++; return n; })();
    const out = await MFC_EXPORT.buildSVG({ page: 0 }), svg = await MFC_EXPORT.renderSVG(out);
    let off = differ(svg.getContext('2d').getImageData(0, 0, W, H).data);
    assert('The SVG export, rendered, is what the screen shows (under 0.1 % of the drawn pixels differ)', inked > 40000 && off < inked * 0.001, `${off} of ${inked}`);
    assert('…all in vectors: no picture in the file', !/<image/.test(out.svg) && /<polyline/.test(out.svg) && /<polygon/.test(out.svg));
    const buf = await (await MFC_EXPORT.buildTIFF({ page: 0 })).blob.arrayBuffer(), ifds = UTIF.decode(buf); UTIF.decodeImage(buf, ifds[0]);
    off = differ(UTIF.toRGBA8(ifds[0])); assert('The TIFF export too', ifds[0].width === W && off < inked * 0.001, `${off} of ${inked}`);
    const pdfjs = await import(url('assets/vendor/pdfjs/pdf.min.mjs')); pdfjs.GlobalWorkerOptions.workerSrc = url('assets/vendor/pdfjs/pdf.worker.min.mjs');
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await (await MFC_EXPORT.buildPDF()).blob.arrayBuffer()), isEvalSupported: false }).promise, page = await doc.getPage(1), vp = page.getViewport({ scale: 300 / 72 });
    const pc = document.createElement('canvas'); pc.width = W; pc.height = H; await page.render({ canvas: pc, canvasContext: pc.getContext('2d'), viewport: vp }).promise;
    off = differ(pc.getContext('2d').getImageData(0, 0, W, H).data); assert('The PDF export too (under 0.5 %)', off < inked * 0.005, `${off} of ${inked}`);

    // ---- 8. Saved and reopened ----
    const state = MFC_PROJECT.captureState(), text = JSON.stringify(state.objects);
    assert('The figure is saved in format 17 or later', state.schema >= 17, state.schema);
    await MFC_PROJECT.restoreState(JSON.parse(JSON.stringify(state))); await idle();
    assert('Reopened, every shape is unchanged', JSON.stringify(MFC_PROJECT.captureState().objects) === text);
    const again = byId(arrow.mfcId);
    assert('…an arrow has its heads and its end handles, and the export is the same', again.mfcArrowEnd === 'arrow' && Object.keys(again.controls).join() === 'p0,p1' && (await MFC_EXPORT.buildSVG({ page: 0 })).svg === out.svg);
    const old = JSON.parse(JSON.stringify(state)); old.schema = 16;
    const oldArrow = (await MFC_PROJECT.migrateState(old)).state.objects.find(o => o.mfcId === arrow.mfcId);
    assert('A line of an older figure opens without heads, as it was drawn', !('mfcArrowEnd' in oldArrow) && !('mfcArrowStart' in oldArrow));

    // ---- 9. Crop to shape ----
    for (const kind of ['rounded', 'block-arrow', 'triangle', 'star']) {
      const target = new fabric.Rect({ left: 400, top: 450, width: 200, height: 150, fill: '#888', strokeWidth: 0 }); Object.assign(target, { mfcId: 'shpT' + kind, mfcType: 'shape' });
      const o = await draw(kind, 440, 480, 560, 570); canvas.insertAt(target, 0); select(target, o); await frame();
      const pair = C.cropToShapePair();
      assert(`Crop to shape accepts a ${kind}`, pair && pair.shape === o && await C.cropToShape() && !!target.clipPath && target.clipPath.mfcShapeKind === kind);
      canvas.discardActiveObject(); canvas.remove(target);
    }

    // ---- 10. The tool stays on; an object under the mouse is selected instead (P7-T6a) ----
    // Before, the Select tool came back after each shape, and an icon chosen then drew nothing.
    await MFC_PROJECT.createProject({ name: 'Several', width: 1000, height: 700, unit: 'px', dpi: 300 }); await frame();
    Z.zoomToPage(); await frame();
    const all = () => canvas.getObjects().length; let base0 = 0; const count = () => all() - base0, on = () => MFC.currentTool === 'shape' && $('tool-shape').getAttribute('aria-pressed') === 'true', act = () => canvas.getActiveObject();
    const esc = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    const raster = document.createElement('canvas'); raster.width = 300; raster.height = 300; raster.getContext('2d').fillRect(0, 0, 300, 300);
    await MFC.importFiles([new File([await new Promise(r => raster.toBlob(r))], 'cells.png', { type: 'image/png' })]); await MFC_TIFF.whenIdle();
    const photo = canvas.getObjects().find(o => o.mfcType === 'mfcImage');
    photo.set({ left: 500, top: 50, scaleX: 400 / photo.width, scaleY: 400 / photo.height }); photo.setCoords(); canvas.discardActiveObject(); base0 = all() - 1; // the image counts as one, with what importing added
    MFC.setTool('shape'); icon('rect').click(); $('shape-fill-enabled').checked = false;
    await drag(40, 40, 200, 140); const box = act(); icon('ellipse').click();
    assert('After a shape, choosing another icon keeps the tool on and the shape selected', on() && act() === box && pressed() === 'ellipse');
    await drag(260, 40, 400, 140); const oval = act();
    assert('…and the next drag draws it, without going back to the toolbar', on() && oval !== box && oval.type === 'ellipse' && count() === 3, count());
    icon('arrow').click(); await drag(40, 200, 200, 200); const arr = act();
    assert('…then a third one', on() && L.isLine(arr) && K.hasArrowheads(arr) && count() === 4);
    let n = steps(); await click(40 + 80, 41);
    assert('A click on the outline of a shape selects it: nothing is drawn, no History step', act() === box && count() === 4 && steps() === n && on());
    canvas.discardActiveObject(); const from = box.left; await drag(120, 41, 140, 61);
    assert('A drag on it moves it, in one step', act() === box && count() === 4 && near(box.left - from, 20, 8) && steps() === n + 1 && on(), box.left - from);
    await drag(box.aCoords.br.x, box.aCoords.br.y, box.aCoords.br.x + 30, box.aCoords.br.y + 30);
    assert('A drag on a handle of the selected shape resizes it', act() === box && count() === 4 && box.getScaledWidth() > 170, box.getScaledWidth());
    icon('line').click(); await drag(90, 90, 150, 110);
    assert('Inside an unfilled frame, a drag draws', count() === 5 && L.isLine(act()) && on());
    canvas.remove(act()); canvas.discardActiveObject(); box.set('fill', '#336699'); await click(120, 100);
    assert('A filled shape is selected anywhere inside', act() === box && count() === 4);
    oval.set({ fill: '#336699' }); canvas.discardActiveObject(); icon('rect').click(); await drag(262, 42, 270, 52);
    assert('…but not in the empty corner beside an ellipse', act() !== oval && count() === 5); canvas.remove(act()); canvas.discardActiveObject();
    icon('rect').click(); await drag(540, 90, 640, 190); const onPhoto = act();
    assert('Over an image, a drag draws: the image stays where it is', onPhoto !== photo && onPhoto.type === 'rect' && count() === 5 && photo.left === 500 && on());
    await click(700, 300); assert('…and a click places a shape there', act() !== photo && count() === 6); canvas.remove(act());
    canvas.discardActiveObject(); await click(590, 91); assert('A shape on the image is selected', act() === onPhoto && count() === 5);
    canvas.discardActiveObject(); canvas.bringToFront(photo); await drag(590, 91, 660, 150);
    assert('A shape hidden behind the image is not', act() !== onPhoto && count() === 6); canvas.remove(act()); canvas.bringToFront(onPhoto);
    const words = new fabric.Textbox('Cell', { left: 40, top: 500, width: 160, fontSize: 40 }); Object.assign(words, { mfcId: 'txtS', mfcType: 'text' }); canvas.add(words); MFC.setTool('shape');
    await click(80, 520); assert('A text is selected', act() === words && count() === 6);
    words.exitEditing && words.exitEditing(); canvas.discardActiveObject(); words.mfcLocked = true; MFC.setTool('shape'); await drag(80, 510, 160, 540);
    assert('A locked object is drawn over', act() !== words && count() === 7); canvas.remove(act()); canvas.discardActiveObject();
    canvas.upperCanvasEl.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ...client(300, 400) }));
    const free = canvas.upperCanvasEl.style.cursor; canvas.upperCanvasEl.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ...client(80, 200) }));
    assert('The pointer is a cross where a press draws, and changes over an object', free === 'crosshair' && canvas.upperCanvasEl.style.cursor !== 'crosshair', free + ' ' + canvas.upperCanvasEl.style.cursor);
    mouse('mousedown', client(300, 400)); mouse('mousemove', client(380, 460)); esc(); mouse('mouseup', client(380, 460), {}, 0); await frame();
    assert('Esc while drawing drops the shape; the tool stays on', count() === 6 && on());
    await click(80, 200); esc(); await frame();
    assert('Esc then goes back to the Select tool, the selection kept', MFC.currentTool === 'select' && act() === arr);
    icon('star').click(); await drag(260, 400, 360, 500);
    assert('With the Select tool, an icon of the Shape panel brings the Shape tool back', on() && act().mfcShapeKind === 'star' && count() === 7);
    MFC.setTool('select'); canvas.setActiveObject(arr); MFC.setTool('shape'); P.modifyPoints(arr); await frame();
    assert('Modifying points goes to the Select tool, so a click outside ends it without drawing', MFC.currentTool === 'select'); P.exitPathEdit(arr);
  } finally {
    document.querySelectorAll('.context-menu, .recovery-modal').forEach(m => m.remove());
    canvas.discardActiveObject(); MFC.setTool('select');
  }
  return checks;
}
