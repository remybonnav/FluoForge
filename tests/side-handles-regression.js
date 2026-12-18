/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The side handles change only the width or only the height (1.0.3). Before, js/core/canvas-events.js forced the
   same scale on both axes on every resize, keeping the larger: a side handle changed the height with the width (or
   the reverse), did nothing when dragged inwards on the right or the bottom, and moved the object when dragged
   inwards on the left or the top. Now the corners keep the proportions (Shift: free), the sides change one size,
   from the opposite edge, both ways. Images (their pixels stay square), calibration bars, and groups or selections
   holding one of them or a text have no side handles (keepsProportions, js/ui/locks.js). An inset keeps square
   pixels when its outline's shape changes: its height follows. Checked with real drags of the handles. */
async function runSideHandlesRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas();
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const settle = async () => { canvas.requestRenderAll(); await frame(); await frame(); await MFC_TIFF.whenIdle(); };
  const P = await import(new URL('js/core/preferences.js', document.baseURI).href);
  const snap = P.getPreference('snap.enabled');
  P.setGlobalPreference('snap.enabled', false); // the sizes are checked exactly: no edge snaps
  const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;
  const box = o => { o.setCoords(); const r = o.getBoundingRect(true, true); return { left: r.left, top: r.top, right: r.left + r.width, bottom: r.top + r.height, w: r.width, h: r.height }; };
  const show = b => `${b.left.toFixed(1)},${b.top.toFixed(1)} ${b.w.toFixed(1)}×${b.h.toFixed(1)}`;
  const select = async (...objs) => {
    canvas.discardActiveObject();
    canvas.setActiveObject(objs.length === 1 ? objs[0] : new fabric.ActiveSelection(objs, { canvas }));
    await settle();
  };
  /** A real mouse drag of handle `key` of the selected object, by (dx, dy) document px. */
  const drag = async (o, key, dx, dy, keys = {}) => {
    canvas.renderAll(); canvas.calcOffset(); o.setCoords();
    const control = o.oCoords[key], rect = canvas.upperCanvasEl.getBoundingClientRect(), z = canvas.viewportTransform[0];
    const x = rect.left + control.x, y = rect.top + control.y;
    const at = f => ({ bubbles: true, cancelable: true, button: 0, clientX: x + dx * z * f, clientY: y + dy * z * f, ...keys });
    canvas.upperCanvasEl.dispatchEvent(new MouseEvent('mousedown', { ...at(0), buttons: 1 }));
    document.dispatchEvent(new MouseEvent('mousemove', { ...at(0.5), buttons: 1 }));
    document.dispatchEvent(new MouseEvent('mousemove', { ...at(1), buttons: 1 }));
    document.dispatchEvent(new MouseEvent('mouseup', at(1)));
    await settle();
  };
  /** The resize handles a selected object shows and can be grabbed by. */
  const handles = o => ['tl', 'mt', 'tr', 'ml', 'mr', 'bl', 'mb', 'br'].filter(k => o.isControlVisible(k)).join(',');
  const SIDES = 'tl,mt,tr,ml,mr,bl,mb,br', CORNERS = 'tl,tr,bl,br';

  try {
    // ---- A rectangle drawn with the Shape tool, on an empty figure ----
    await MFC_PROJECT.createProject({ name: 'Side handles', width: 20, height: 15, unit: 'cm', dpi: 300, pages: 1 });
    MFC.setTool('shape'); MFC.setShapeKind('rect');
    const toClient = (x, y) => { const p = fabric.util.transformPoint(new fabric.Point(x, y), canvas.viewportTransform), r = canvas.upperCanvasEl.getBoundingClientRect(); return { clientX: r.left + p.x, clientY: r.top + p.y }; };
    const mouse = (type, x, y, target = canvas.upperCanvasEl) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mouseup' ? 0 : 1, ...toClient(x, y) }));
    canvas.calcOffset();
    mouse('mousedown', 700, 600); mouse('mousemove', 950, 700, document); mouse('mousemove', 1100, 900, document); mouse('mouseup', 1100, 900, document);
    await settle(); MFC.setTool('select'); await settle();
    let rect = canvas.getObjects().find(o => o.mfcType === 'shape');
    assert('A rectangle was drawn', !!rect && near(box(rect).w, 400 + rect.strokeWidth, 2), rect && show(box(rect)));
    await select(rect);
    assert('A rectangle shows its four corner and four side handles', handles(rect) === SIDES, handles(rect));

    // The right handle: wider, then narrower, from the left edge; the height does not change.
    let b = box(rect);
    await drag(rect, 'mr', 60, 0);
    let a = box(rect);
    assert('Right handle dragged right: only the width grows, the left edge stays', near(a.w, b.w + 60) && near(a.h, b.h) && near(a.left, b.left) && near(a.top, b.top), `${show(b)} → ${show(a)}`);
    b = a; await drag(rect, 'mr', -90, 0); a = box(rect);
    assert('Right handle dragged left: the width shrinks (before, nothing happened), the height and left edge stay', near(a.w, b.w - 90) && near(a.h, b.h) && near(a.left, b.left), `${show(b)} → ${show(a)}`);
    // The left handle: from the right edge, both ways, without moving the object.
    b = a; await drag(rect, 'ml', -50, 0); a = box(rect);
    assert('Left handle dragged left: only the width grows, the right edge stays', near(a.w, b.w + 50) && near(a.h, b.h) && near(a.right, b.right) && near(a.top, b.top), `${show(b)} → ${show(a)}`);
    b = a; await drag(rect, 'ml', 70, 0); a = box(rect);
    assert('Left handle dragged right: the width shrinks and the right edge stays (before, the object moved)', near(a.w, b.w - 70) && near(a.h, b.h) && near(a.right, b.right), `${show(b)} → ${show(a)}`);
    // The top and bottom handles: only the height.
    b = a; await drag(rect, 'mt', 0, -40); a = box(rect);
    assert('Top handle dragged up: only the height grows, the bottom edge stays', near(a.h, b.h + 40) && near(a.w, b.w) && near(a.bottom, b.bottom) && near(a.left, b.left), `${show(b)} → ${show(a)}`);
    b = a; await drag(rect, 'mt', 0, 55); a = box(rect);
    assert('Top handle dragged down: the height shrinks and the bottom edge stays (before, the object moved)', near(a.h, b.h - 55) && near(a.w, b.w) && near(a.bottom, b.bottom), `${show(b)} → ${show(a)}`);
    b = a; await drag(rect, 'mb', 0, 45); a = box(rect);
    assert('Bottom handle dragged down: only the height grows, the top edge stays', near(a.h, b.h + 45) && near(a.w, b.w) && near(a.top, b.top), `${show(b)} → ${show(a)}`);
    b = a; await drag(rect, 'mb', 0, -35); a = box(rect);
    assert('Bottom handle dragged up: the height shrinks (before, nothing happened), the top edge stays', near(a.h, b.h - 35) && near(a.w, b.w) && near(a.top, b.top), `${show(b)} → ${show(a)}`);
    // Each drag is one History step.
    await MFC.undo(); await settle();
    assert('Undo takes back the last side drag only', near(box(rect = canvas.getObjects().find(o => o.mfcType === 'shape')).h, b.h) && near(box(rect).w, b.w), show(box(rect)));
    await MFC.redo(); await settle();
    rect = canvas.getObjects().find(o => o.mfcType === 'shape'); await select(rect);
    // The corners keep the proportions the object has now (not a square); Shift resizes freely.
    const ratio = o => (o.width * o.scaleX) / (o.height * o.scaleY);
    const before = ratio(rect);
    assert('After the side drags, the rectangle is not in its first proportions', Math.abs(before - 400 / 300) > 0.05, before);
    await drag(rect, 'br', 80, 20);
    assert('A corner resizes in proportion, keeping the current shape', Math.abs(ratio(rect) - before) < 0.01 && box(rect).w > a.w + 10, `${before} → ${ratio(rect)}`);
    const shaped = ratio(rect);
    await drag(rect, 'br', 60, -40, { shiftKey: true });
    assert('Shift and a corner: free resize', Math.abs(ratio(rect) - shaped) > 0.05, `${shaped} → ${ratio(rect)}`);
    // Stored and restored with its own width and height.
    const sx = rect.scaleX, sy = rect.scaleY;
    await MFC_PROJECT.restoreState(MFC_PROJECT.captureState(), { resetHistory: false }); await settle();
    rect = canvas.getObjects().find(o => o.mfcType === 'shape');
    assert('Stored and restored with its own width and height', near(rect.scaleX, sx, 1e-6) && near(rect.scaleY, sy, 1e-6), `${rect.scaleX},${rect.scaleY} vs ${sx},${sy}`);

    // ---- The reference figure: images, inset outline, text, selections and groups ----
    await MFC_PROJECT.loadProject(new File([await (await fetch('tests/fixtures/reference.mfcproj.zip', { cache: 'no-store' })).blob()], 'reference.mfcproj.zip'));
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove()); await settle();
    const byId = id => canvas.getObjects().find(o => o.mfcId === id);
    const image = canvas.getObjects().find(o => o.mfcType === 'mfcImage' && !o.mfcIsInset && !o.angle);
    await select(image);
    assert('An image shows its corner handles only (no side handle stretches its pixels)', handles(image) === CORNERS && image.isControlVisible('mtr'), handles(image));
    const ib = box(image), iscale = image.scaleX;
    await drag(image, 'br', 40, 10);
    assert('An image\'s corner resizes it in proportion', near(image.scaleX, image.scaleY, 1e-9) && image.scaleX > iscale && box(image).w > ib.w, `${image.scaleX},${image.scaleY}`);
    await MFC.undo(); await settle();
    const inset = canvas.getObjects().find(o => o.mfcIsInset);
    await select(inset);
    assert('An inset (an image) has no side handles either', handles(inset) === CORNERS, handles(inset));

    const contour = byId('refContour');
    await select(contour);
    assert('An inset outline has side handles', handles(contour) === SIDES, handles(contour));
    const insetBox = box(inset), cb = box(contour);
    await drag(contour, 'mr', 30, 0);
    const insetAfter = canvas.getObjects().find(o => o.mfcIsInset);
    assert('Inset outline, right handle: only its width grows', near(box(contour).w, cb.w + 30) && near(box(contour).h, cb.h), `${show(cb)} → ${show(box(contour))}`);
    assert('…and the inset keeps square pixels and its width; its height follows the outline\'s shape',
      near(insetAfter.scaleX, insetAfter.scaleY, 1e-9) && near(box(insetAfter).w, insetBox.w, 1) && box(insetAfter).h < insetBox.h - 10 &&
      near(insetAfter.width / insetAfter.height, contour.width * contour.scaleX / (contour.height * contour.scaleY), 0.02),
      `${insetAfter.scaleX},${insetAfter.scaleY} ${show(box(insetAfter))} was ${show(insetBox)}`);
    await MFC.undo(); await settle();

    const text = byId('refTextbox');
    await select(text);
    assert('A text box keeps its side handles (the sides set its width and height, the corners scale the text)', handles(text) === SIDES, handles(text));
    const shape = canvas.getObjects().find(o => o.mfcType === 'shape');
    if (shape) {
      await select(shape, contour);
      assert('A selection of shapes and outlines has side handles', handles(canvas.getActiveObject()) === SIDES, handles(canvas.getActiveObject()));
    }
    await select(image, contour);
    assert('A selection holding an image has no side handles', handles(canvas.getActiveObject()) === CORNERS, handles(canvas.getActiveObject()));
    await select(text, contour);
    assert('A selection holding a text has no side handles (stretching would distort the letters)', handles(canvas.getActiveObject()) === CORNERS, handles(canvas.getActiveObject()));
    const group = new fabric.Group([new fabric.Rect({ width: 20, height: 20 }), new fabric.Group([new fabric.Rect({ left: 30, width: 20, height: 20 }), new fabric.Textbox('x', { left: 60 })])]);
    assert('A group holding a text, even in a nested group, has no side handles', handles(group) === CORNERS, handles(group));
    const plain = new fabric.Group([new fabric.Rect({ width: 20, height: 20 }), new fabric.Rect({ left: 30, width: 20, height: 20 })]);
    assert('A group of shapes has side handles', handles(plain) === SIDES, handles(plain));
  } finally {
    P.setGlobalPreference('snap.enabled', snap);
    canvas.discardActiveObject(); MFC.setTool('select');
  }
  return checks;
}
