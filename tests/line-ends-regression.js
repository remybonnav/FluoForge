/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Lines with two end points, never boxes (P7-T4, 1.0.6). A line from the Shape tool is a path of two points. Before,
   it had Fabric's box (side, corner and rotation handles): a side handle stretched it into a box with a huge scale,
   and a slanted line could not be made exactly horizontal or vertical. Now (js/tools/line.js), with real mouse
   events on the canvas:
   - a line selected alone shows exactly two end handles and no border; dragging one end moves that end only;
     Shift keeps it at 0°, 45° or 90° from the other end; it snaps to the page (Alt: freely); one Undo step;
   - it is clicked on its stroke, not in the empty box around it; dragging it moves it;
   - the Shape panel's Line section types its length and angle, or makes it horizontal or vertical, around its middle,
     and reads the line back; the selection bar's Rotation turns it; a flat line's side of 0 cannot be typed;
   - a line keeps no scale: a resized selection or an ungrouped group gives two clean points again, at the same
     place; a line saved with a scale (1.0.5 and before) opens as two points, same place, same look; saved and opened
     again, unchanged; a locked line has no handles. */
async function runLineEndsRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const $ = id => document.getElementById(id);
  const canvas = MFC.getCanvas();
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const L = await import(new URL('js/tools/line.js', document.baseURI).href);
  const Z = await import(new URL('js/core/zoom.js', document.baseURI).href);
  const P = await import(new URL('js/core/preferences.js', document.baseURI).href);
  const LK = await import(new URL('js/ui/locks.js', document.baseURI).href);
  const saved = { enabled: P.getPreference('snap.enabled'), toPage: P.getPreference('snap.toPage'), units: P.getPreference('units.size') };
  P.setGlobalPreference('snap.enabled', false);
  const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  const k = () => canvas.upperCanvasEl.getBoundingClientRect().width / canvas.getWidth();
  const client = (x, y) => { const r = canvas.upperCanvasEl.getBoundingClientRect(), v = canvas.viewportTransform; return { clientX: r.left + (x * v[0] + v[4]) * k(), clientY: r.top + (y * v[3] + v[5]) * k() }; };
  const screen = c => { const r = canvas.upperCanvasEl.getBoundingClientRect(); return { clientX: r.left + c.x * k(), clientY: r.top + c.y * k() }; };
  const mouse = (type, at, keys = {}, buttons = 1) => (type === 'mousedown' ? canvas.upperCanvasEl : document).dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons, ...keys, ...at }));
  /** A real drag from `from` (client point) to the document point (x, y). */
  const drag = async (from, x, y, keys = {}) => {
    const to = client(x, y);
    mouse('mousedown', from, keys);
    for (const f of [0.25, 0.6, 1]) mouse('mousemove', { clientX: from.clientX + (to.clientX - from.clientX) * f, clientY: from.clientY + (to.clientY - from.clientY) * f }, keys);
    mouse('mouseup', to, keys, 0); await frame();
  };
  const ends = o => L.lineEnds(o);
  const worldEnds = o => L.lineEnds(o, o.calcTransformMatrix());
  const same = (p, q, tol = 1e-6) => near(p.x, q.x, tol) && near(p.y, q.y, tol);
  const SAVED = 0.01; // a saved object (History, a project file) keeps 2 decimals, as Fabric writes numbers
  const px = () => 1.01 / Z.zoomLevel / k(); // mouse events land on whole screen pixels
  const show = ps => ps.map(p => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(' → ');
  const steps = () => MFC.getHistory().labels.length;
  const endHandle = (o, i) => { canvas.setActiveObject(o); canvas.renderAll(); o.setCoords(); return screen(o.oCoords['p' + i]); };
  const change = (id, value) => { $(id).value = value; $(id).dispatchEvent(new Event('change', { bubbles: true })); return frame(); };
  const saveDescriptor = Object.getOwnPropertyDescriptor(window, 'showSaveFilePicker');
  try {
    await MFC_PROJECT.createProject({ name: 'Lines', width: 1000, height: 700, unit: 'px', dpi: 300 });
    await frame(); document.activeElement?.blur();
    Z.zoomToPage(); await frame();

    // ---- 1. Drawn with the Shape tool: two end handles, no box ----
    MFC.setTool('shape'); MFC.setShapeKind('line'); await frame();
    await drag(client(200, 200), 500, 320);
    const line = canvas.getActiveObject();
    MFC.setTool('select'); canvas.setActiveObject(line); canvas.renderAll(); await frame();
    assert('A line drawn with the Shape tool goes from where the drag starts to where it ends', L.isLine(line) && same(ends(line)[0], { x: 200, y: 200 }, px()) && same(ends(line)[1], { x: 500, y: 320 }, px()), show(ends(line)));
    const v = canvas.viewportTransform, e0 = ends(line)[0];
    assert('Selected, it shows exactly two handles, one on each end, and no border: no side, corner or rotation handle',
      Object.keys(line.oCoords).join() === 'p0,p1' && line.hasBorders === false && same(line.oCoords.p0, { x: e0.x * v[0] + v[4], y: e0.y * v[3] + v[5] }, 1e-6),
      Object.keys(line.oCoords).join());
    const thick = new fabric.Path('M 100 600 L 400 600', { stroke: '#000', strokeWidth: 30, fill: 'transparent', strokeUniform: true });
    thick.mfcId = 'shpThick'; thick.mfcType = 'shape'; thick.mfcShapeKind = 'line'; MFC.installPathControls(thick); canvas.add(thick);
    canvas.setActiveObject(thick); canvas.renderAll();
    assert('A thick line (30 px) has the same two handles and no box', Object.keys(thick.oCoords).join() === 'p0,p1' && !thick.hasBorders);
    canvas.remove(thick);

    // ---- 2. Dragging an end moves that end only, in one Undo step ----
    let before = steps();
    const first = ends(line)[0];
    await drag(endHandle(line, 1), 650, 150);
    assert('Dragging the second end with the mouse moves it there; the first end stays exactly where it was',
      same(ends(line)[0], first, 1e-9) && same(ends(line)[1], { x: 650, y: 150 }, px()) && line.scaleX === 1 && line.scaleY === 1 && !line.angle, show(ends(line)));
    assert('The drag is one History step', steps() === before + 1, steps() - before);
    const second = ends(line)[1];
    await drag(endHandle(line, 0), 100, 400);
    assert('Dragging the first end moves only the first end', same(ends(line)[0], { x: 100, y: 400 }, px()) && same(ends(line)[1], second, 1e-9), show(ends(line)));
    const moved = ends(line)[0];
    await MFC.undo(); await frame();
    let back = canvas.getObjects().find(o => o.mfcId === line.mfcId);
    assert('Undo puts that end back, and the line still has its two end handles', same(ends(back)[0], first, SAVED) && same(ends(back)[1], second, SAVED) && Object.keys(back.controls).join() === 'p0,p1', show(ends(back)));
    await MFC.redo(); await frame();
    let o = canvas.getObjects().find(x => x.mfcId === line.mfcId);
    assert('Redo moves it again', same(ends(o)[0], moved, SAVED), show(ends(o)));

    // ---- 3. Shift: 0°, 45° or 90° from the other end ----
    await drag(endHandle(o, 1), 400, 130, { shiftKey: true }); // 300 right, 270 up: nearest is 45° up
    let [a, b] = ends(o);
    assert('With Shift, the end lands at exactly 45° from the other end', near(L.lineAngle(o), 315, 1e-9) && same(a, ends(o)[0], 0) && same(a, moved, SAVED), `${L.lineAngle(o)} ${show(ends(o))}`);
    await drag(endHandle(o, 1), 500, 420, { shiftKey: true });
    assert('…at exactly 0° (horizontal)', ends(o)[1].y === ends(o)[0].y && near(L.lineAngle(o), 0, 1e-9) && same(ends(o)[0], moved, SAVED), show(ends(o)));
    await drag(endHandle(o, 1), 110, 650, { shiftKey: true });
    assert('…at exactly 90° (vertical)', ends(o)[1].x === ends(o)[0].x && near(L.lineAngle(o), 90, 1e-9) && same(ends(o)[0], moved, SAVED), show(ends(o)));

    // ---- 4. Snapping: the end snaps to the page edge; Alt drags freely ----
    P.setGlobalPreference('snap.enabled', true); P.setGlobalPreference('snap.toPage', true);
    await drag(endHandle(o, 1), 996, 520);
    assert('With snapping on, a dragged end snaps onto the page edge', near(ends(o)[1].x, 1000, 1e-9) && same(ends(o)[0], moved, SAVED), show(ends(o)));
    await drag(endHandle(o, 1), 996, 520, { altKey: true });
    assert('With Alt, it goes where the mouse is, not onto the edge', near(ends(o)[1].x, 996, px()) && !near(ends(o)[1].x, 1000, 1), show(ends(o)));
    P.setGlobalPreference('snap.enabled', false);

    // ---- 5. Clicked on its stroke, not in the empty box ----
    await drag(endHandle(o, 1), 700, 100); // a slanted line from (100,400) to (700,100)
    canvas.discardActiveObject(); canvas.renderAll();
    mouse('mousedown', client(130, 130)); mouse('mouseup', client(130, 130), {}, 0); await frame();
    assert('A click inside the empty box of a slanted line does not select it', canvas.getActiveObject() !== o, canvas.getActiveObject() && canvas.getActiveObject().type);
    mouse('mousedown', client(400, 250)); mouse('mouseup', client(400, 250), {}, 0); await frame();
    assert('A click on the line selects it', canvas.getActiveObject() === o);
    canvas.discardActiveObject(); canvas.renderAll();
    const off = 3 / Z.zoomLevel; // a few screen px off the stroke still reaches it
    mouse('mousedown', client(400 + off, 250 + off)); mouse('mouseup', client(400 + off, 250 + off), {}, 0); await frame();
    assert('A click a few screen px beside the stroke selects it too', canvas.getActiveObject() === o);
    before = steps();
    const was = ends(o);
    await drag(client(400, 250), 450, 280);
    const d0 = { x: ends(o)[0].x - was[0].x, y: ends(o)[0].y - was[0].y }, d1 = { x: ends(o)[1].x - was[1].x, y: ends(o)[1].y - was[1].y };
    assert('Dragging the line moves it whole (both ends by the same amount), in one step',
      same(d0, d1, 1e-9) && same(d0, { x: 50, y: 30 }, 2 * px()) && steps() === before + 1, `${JSON.stringify(d0)} ${JSON.stringify(d1)}`);

    // ---- 6. The Shape panel's Line section ----
    P.setGlobalPreference('units.size', 'px'); await frame();
    canvas.setActiveObject(o); canvas.fire('selection:created', { selected: [o] }); await frame();
    assert('With a line selected, the Shape panel shows its Line section, reading its length and angle',
      !$('shape-line-section').classList.contains('hidden') && near(parseFloat($('shape-line-length').value), L.lineLength(o), 1e-3) && near(parseFloat($('shape-line-angle').value), Math.round(L.lineAngle(o) * 10) / 10, 1e-9),
      `${$('shape-line-length').value} ${$('shape-line-angle').value}`);
    let mid = { x: (ends(o)[0].x + ends(o)[1].x) / 2, y: (ends(o)[0].y + ends(o)[1].y) / 2 };
    const length0 = L.lineLength(o);
    $('shape-line-horizontal').click(); await frame();
    [a, b] = ends(o);
    assert('Horizontal makes it flat around its middle, keeping its length and its direction', a.y === b.y && near(a.y, mid.y, 1e-9) && near((a.x + b.x) / 2, mid.x, 1e-9) && near(b.x - a.x, length0, 1e-6), show(ends(o)));
    $('shape-line-vertical').click(); await frame();
    [a, b] = ends(o);
    assert('Vertical makes it upright around its middle', a.x === b.x && near(a.x, mid.x, 1e-9) && near((a.y + b.y) / 2, mid.y, 1e-9) && near(Math.abs(b.y - a.y), length0, 1e-6), show(ends(o)));
    await change('shape-line-length', 250);
    await change('shape-line-angle', 30);
    [a, b] = ends(o);
    assert('A typed length and angle give that line, around its middle', near(L.lineLength(o), 250, 1e-9) && near(L.lineAngle(o), 30, 1e-9) &&
      near(b.x - a.x, 250 * Math.cos(Math.PI / 6), 1e-9) && near(b.y - a.y, 125, 1e-9) && near((a.x + b.x) / 2, mid.x, 1e-9) && near((a.y + b.y) / 2, mid.y, 1e-9), show(ends(o)));
    await drag(endHandle(o, 1), b.x + 40, b.y - 90);
    assert('After a drag of an end, the panel reads the new length and angle', near(parseFloat($('shape-line-length').value), L.lineLength(o), 1e-3) && near(parseFloat($('shape-line-angle').value), Math.round(L.lineAngle(o) * 10) / 10, 1e-9),
      `${$('shape-line-length').value} vs ${L.lineLength(o)}`);
    assert('The selection bar\'s Rotation shows the line\'s direction', parseFloat($('obj-angle').value) === Math.round(L.lineAngle(o)) % 360, $('obj-angle').value);
    mid = { x: (ends(o)[0].x + ends(o)[1].x) / 2, y: (ends(o)[0].y + ends(o)[1].y) / 2 };
    const length1 = L.lineLength(o);
    await change('obj-angle', 90);
    [a, b] = ends(o);
    assert('Typing a Rotation of 90 makes the line point down, around its middle, with no rotation of its own (still no box)',
      a.x === b.x && b.y > a.y && near(L.lineLength(o), length1, 1e-6) && near((a.y + b.y) / 2, mid.y, 1e-9) && !o.angle && Object.keys(o.oCoords).join() === 'p0,p1', show(ends(o)));
    $('obj-rotate-cw').click(); await frame();
    assert('The rotate button turns it 90° more (now horizontal, pointing left)', ends(o)[0].y === ends(o)[1].y && ends(o)[1].x < ends(o)[0].x && !o.angle, show(ends(o)));
    MFC.refreshSelectionBar(); await frame();
    assert('A flat line\'s height (0) cannot be typed: use Length', $('obj-height').disabled && !$('obj-width').disabled);
    before = L.lineLength(o);
    await change('obj-width', before * 2);
    assert('Its width typed stretches it: still two plain points', near(L.lineLength(o), before * 2, 1e-6) && o.scaleX === 1 && o.scaleY === 1, `${L.lineLength(o)} ${o.scaleX}`);
    const rect = new fabric.Rect({ left: 600, top: 500, width: 80, height: 60, fill: '#ccc' }); rect.mfcId = 'shpR'; rect.mfcType = 'shape'; canvas.add(rect);
    canvas.setActiveObject(rect); canvas.fire('selection:updated', { selected: [rect] }); await frame();
    assert('With a box selected, there is no Line section', $('shape-line-section').classList.contains('hidden'));
    for (const id of ['shape-line-length', 'shape-line-angle', 'shape-line-horizontal', 'shape-line-vertical'])
      assert(`The Line section's ${id.replace('shape-line-', '')} has a title`, $(id).title.length > 20);
    canvas.setActiveObject(o); canvas.fire('selection:updated', { selected: [o] }); await frame();
    $('shape-line-horizontal').focus(); $('shape-line-horizontal').focus();
    assert('Its buttons take the keyboard focus', document.activeElement === $('shape-line-horizontal'));
    document.activeElement.blur();

    // ---- 7. A locked line has no handles ----
    LK.setPositionLock(o, true); canvas.renderAll();
    assert('A position-locked line shows no handles', o.hasControls === false);
    LK.setPositionLock(o, false);

    // ---- 8. Resized with other objects, or in a group: two clean points again ----
    await drag(endHandle(o, 0), 100, 100); await drag(endHandle(o, 1), 300, 250);
    rect.set({ left: 400, top: 300 }); rect.setCoords();
    canvas.setActiveObject(new fabric.ActiveSelection([o, rect], { canvas })); canvas.renderAll();
    let sel = canvas.getActiveObject(); sel.setCoords();
    const br = sel.oCoords.br, from = screen(br), dx = 120 * canvas.viewportTransform[0] * k(), dy = 40 * canvas.viewportTransform[3] * k();
    mouse('mousedown', from, { shiftKey: true });
    mouse('mousemove', { clientX: from.clientX + dx / 2, clientY: from.clientY + dy / 2 }, { shiftKey: true });
    mouse('mousemove', { clientX: from.clientX + dx, clientY: from.clientY + dy }, { shiftKey: true });
    const expected = worldEnds(o);
    mouse('mouseup', { clientX: from.clientX + dx, clientY: from.clientY + dy }, { shiftKey: true }, 0); await frame();
    sel = canvas.getActiveObject();
    assert('(the selection was stretched)', !(near(expected[1].x - expected[0].x, 200, 1)), show(expected));
    canvas.discardActiveObject(); canvas.renderAll();
    assert('A line stretched with another object is two plain points when the mouse is released, where it was drawn',
      o.scaleX === 1 && o.scaleY === 1 && !o.angle && !o.skewX && same(ends(o)[0], expected[0], 1e-6) && same(ends(o)[1], expected[1], 1e-6), `${show(ends(o))} vs ${show(expected)}`);
    canvas.setActiveObject(new fabric.ActiveSelection([o, rect], { canvas }));
    MFC.groupSelection(); const group = canvas.getActiveObject();
    group.set({ scaleX: 1.5, scaleY: 0.5, angle: 20 }); group.setCoords();
    const inGroup = worldEnds(o);
    MFC.ungroupSelection(); await frame();
    assert('A line taken out of a stretched, turned group is two plain points, at the same place',
      o.scaleX === 1 && o.scaleY === 1 && !o.angle && !o.skewX && !o.skewY && same(worldEnds(o)[0], inGroup[0], 1e-6) && same(worldEnds(o)[1], inGroup[1], 1e-6), `${show(worldEnds(o))} vs ${show(inGroup)}`);
    canvas.discardActiveObject(); canvas.remove(rect); canvas.renderAll();

    // ---- 9. Lines saved with a scale (1.0.5 and before) ----
    const old = (d, props) => { const p = new fabric.Path(d, { stroke: '#d0342c', strokeWidth: 6, fill: 'transparent', strokeUniform: true, strokeDashArray: [12, 6], ...props }); p.mfcId = 'shpOld' + Math.random().toString(36).slice(2); p.mfcType = 'shape'; p.mfcShapeKind = 'line'; return p; };
    const flat = old('M 100 500 L 400 500', { scaleY: 1716, top: 500 }), turned = old('M 500 400 L 650 400', { scaleX: 2, angle: 30, flipY: true, left: 450, top: 380 });
    canvas.add(flat, turned); canvas.renderAll(); // as a saved project carries them (no handles installed)
    // Drawn without Fabric's object cache, which draws a turned object from a turned bitmap (resampled): the geometry itself.
    const looks = obj => { const c = new fabric.StaticCanvas(null, { width: 1000, height: 700, enableRetinaScaling: false }); obj.objectCaching = false; c.add(obj); c.renderAll(); return c.getContext().getImageData(0, 0, 1000, 700).data; };
    const flatClone = await new Promise(r => flat.clone(r, ['mfcShapeKind'])), turnedClone = await new Promise(r => turned.clone(r, ['mfcShapeKind']));
    const wasFlat = worldEnds(flat), wasTurned = worldEnds(turned), lookFlat = looks(flatClone), lookTurned = looks(turnedClone);
    delete window.showSaveFilePicker; if (window.showSaveFilePicker) window.showSaveFilePicker = undefined;
    const download = MFC_EXPORT.download; let file = null;
    MFC_EXPORT.download = (blob, name) => { file = { blob, name }; };
    try {
      await MFC_PROJECT.saveProject(false);
      await MFC_PROJECT.loadProject(new File([file.blob], file.name));
      document.querySelectorAll('.recovery-modal').forEach(m => m.remove()); await frame();
      const reopened = id => canvas.getObjects().find(x => x.mfcId === id);
      const f2 = reopened(flat.mfcId), t2 = reopened(turned.mfcId);
      assert('A line saved with a huge vertical scale opens as two plain points, at the same place, with its end handles',
        f2 && f2.scaleY === 1 && f2.scaleX === 1 && same(worldEnds(f2)[0], wasFlat[0], SAVED) && same(worldEnds(f2)[1], wasFlat[1], SAVED) && Object.keys(f2.controls).join() === 'p0,p1', f2 && `${f2.scaleY} ${show(worldEnds(f2))}`);
      assert('A line saved stretched, turned and flipped opens as two plain points at the same place',
        t2 && t2.scaleX === 1 && !t2.angle && !t2.flipY && same(worldEnds(t2)[0], wasTurned[0], SAVED) && same(worldEnds(t2)[1], wasTurned[1], SAVED), t2 && `${show(worldEnds(t2))} vs ${show(wasTurned)}`);
      const diff = (x, y) => { let n = 0; for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) > 24 || Math.abs(x[i + 3] - y[i + 3]) > 24) n++; return n; };
      const nowFlat = looks(await new Promise(r => f2.clone(r, ['mfcShapeKind']))), nowTurned = looks(await new Promise(r => t2.clone(r, ['mfcShapeKind'])));
      assert('…and they look the same: line width, dashes and ends (pixels)', diff(nowFlat, lookFlat) === 0 && diff(nowTurned, lookTurned) === 0, `${diff(nowFlat, lookFlat)} ${diff(nowTurned, lookTurned)}`);
      const svg1 = (await MFC_EXPORT.buildSVG()).svg, state1 = JSON.stringify(MFC_PROJECT.captureState().objects.filter(x => x.mfcShapeKind === 'line'));
      await MFC_PROJECT.saveProject(false);
      await MFC_PROJECT.loadProject(new File([file.blob], file.name));
      document.querySelectorAll('.recovery-modal').forEach(m => m.remove()); await frame();
      const svg2 = (await MFC_EXPORT.buildSVG()).svg, state2 = JSON.stringify(MFC_PROJECT.captureState().objects.filter(x => x.mfcShapeKind === 'line'));
      assert('Saved and opened again: the lines and the SVG export are unchanged', state1 === state2 && svg1 === svg2, state1 === state2 ? 'svg differs' : 'state differs');
    } finally { MFC_EXPORT.download = download; }
  } finally {
    P.setGlobalPreference('snap.enabled', saved.enabled); P.setGlobalPreference('snap.toPage', saved.toPage); P.setGlobalPreference('units.size', saved.units);
    if (saveDescriptor) Object.defineProperty(window, 'showSaveFilePicker', saveDescriptor); else delete window.showSaveFilePicker;
    document.querySelectorAll('.context-menu, .recovery-modal').forEach(m => m.remove());
    MFC.setTool('select');
  }
  return checks;
}
