/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The infinite canvas (js/core/zoom.js): the canvas element is the visible area at every zoom, and the view moves
   over the document.
   - The canvas is the size of the visible area at 50, 100, 200 and 2000 %, and draws at 2000 % (before, its
     element was the whole pasteboard at the zoom: 34400 × 44800 px at 2000 %, which browsers do not draw).
   - An object far off the page (left, above, right, below) is drawn and can be clicked at 50, 100, 200 and
     2000 % (whole, when it fits in the view); also inside a selection of several objects, and while it is dragged.
   - Scrolling moves the view; the scroll range follows the objects without moving the view.
   - Exports and the saved project are the same: objects off the page are still left out. */
async function runPasteboardRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas();
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const settle = async () => { canvas.requestRenderAll(); for (let i = 0; i < 4; i++) await frame(); };
  const quiet = async () => { await settle(); await new Promise(r => setTimeout(r, 320)); await settle(); }; // the scroll range waits 250 ms after a scroll
  const Z = await import(new URL('js/core/zoom.js', document.baseURI).href);
  const reference = await (await fetch('tests/fixtures/reference.mfcproj.zip', { cache: 'no-store' })).arrayBuffer();
  await MFC_PROJECT.loadProject(new File([reference], 'reference.mfcproj.zip'));
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  await MFC_TIFF.whenIdle(); await settle();
  const wrap = document.getElementById('canvas-wrap');
  const images = () => canvas.getObjects().filter(o => o.mfcType === 'mfcImage');
  const extent = () => { const d = MFC.getDocProps(); const last = MFC.pageBounds(Math.max(0, (d.pages || 1) - 1)); return { width: last.width, height: last.top + last.height }; };
  const near = (a, b, tol = 0.5) => Math.abs(a - b) <= tol;
  const dpr = () => fabric.devicePixelRatio || 1;
  /** An object's box in the canvas element's pixels (from its absolute transform: also inside a selection). */
  const onCanvas = o => { const b = Z.absoluteBox(o), v = canvas.viewportTransform;
    return { left: b.left * v[0] + v[4], top: b.top * v[3] + v[5], right: (b.left + b.width) * v[0] + v[4], bottom: (b.top + b.height) * v[3] + v[5] }; };
  const inside = o => { const s = onCanvas(o); return s.left >= 0 && s.top >= 0 && s.right <= canvas.getWidth() + 0.5 && s.bottom <= canvas.getHeight() + 0.5; };
  /** Whether something is drawn at a point of the canvas element (the pasteboard around the pages is transparent). */
  const drawnAt = (x, y) => canvas.lowerCanvasEl.getContext('2d').getImageData(Math.round(x * dpr()), Math.round(y * dpr()), 1, 1).data[3] > 0;
  const isView = () => canvas.getWidth() === wrap.clientWidth && canvas.getHeight() === wrap.clientHeight &&
    canvas.lowerCanvasEl.width <= Math.ceil(wrap.clientWidth * dpr()) && canvas.lowerCanvasEl.height <= Math.ceil(wrap.clientHeight * dpr());
  const lookAt = async (x, y) => { Z.scrollToAnchor({ doc: { x, y }, view: { x: wrap.clientWidth / 2, y: wrap.clientHeight / 2 } }); await settle(); };
  const moveTo = async (o, left, top) => { o.set({ left, top }); o.setCoords(); await settle(); };
  const centreOf = o => { const s = onCanvas(o); return [(s.left + s.right) / 2, (s.top + s.bottom) / 2]; };
  /** A click (mouse down and up) at a point of the canvas element, as the editor receives one. */
  const clickAt = async (x, y) => {
    canvas.calcOffset();
    const r = canvas.upperCanvasEl.getBoundingClientRect(), p = { clientX: r.left + x, clientY: r.top + y, bubbles: true };
    canvas.upperCanvasEl.dispatchEvent(new MouseEvent('mousedown', { ...p, buttons: 1 }));
    document.dispatchEvent(new MouseEvent('mouseup', p));
    await settle();
  };
  const clickSelects = async o => { canvas.discardActiveObject(); const [x, y] = centreOf(o); await clickAt(x, y); return canvas.getActiveObject() === o; };
  const svgOf = async () => (await MFC_EXPORT.buildSVG()).svg.replace(/(clipPath|CLIPPATH_)\d+/g, '$1');

  // ---- The canvas is the visible area, at every zoom ----
  const doc = extent();
  for (const z of [0.5, 1, 2, 20]) {
    Z.setZoom(z); await settle();
    assert(`At ${z * 100} %, the canvas is the visible area (${wrap.clientWidth} × ${wrap.clientHeight} px), not the pasteboard at the zoom`, isView(),
      JSON.stringify({ canvas: [canvas.getWidth(), canvas.getHeight()], element: [canvas.lowerCanvasEl.width, canvas.lowerCanvasEl.height], view: [wrap.clientWidth, wrap.clientHeight] }));
  }
  Z.setZoom(20); await lookAt(doc.width / 2, 40); canvas.renderAll();
  assert('At 2000 %, the page is drawn (before, the canvas was too large for the browser and stayed blank)', drawnAt(canvas.getWidth() / 2, canvas.getHeight() / 2));

  // ---- Far off the page: drawn whole and clickable, at 50, 100 and 200 %; drawn and clickable at 2000 % ----
  const [a, b] = images(), aw = a.getScaledWidth(), ah = a.getScaledHeight();
  const places = { left: [-3000 - aw, 100], above: [200, -2600 - ah], right: [doc.width + 2800, 300], below: [300, doc.height + 2900] };
  for (const [where, [x, y]] of Object.entries(places)) {
    await moveTo(a, x, y);
    for (const z of [0.5, 1, 2, 20]) {
      Z.setZoom(z); await lookAt(x + aw / 2, y + ah / 2);
      const fits = aw * z <= canvas.getWidth() && ah * z <= canvas.getHeight(), whole = fits ? inside(a) : true;
      const [cx, cy] = centreOf(a);
      canvas.renderAll();
      const drawn = drawnAt(cx, cy), clicked = await clickSelects(a);
      assert(`An image 2500 px or more ${where === 'left' || where === 'right' ? 'to the ' + where + ' of' : where} the page is drawn${fits ? ' whole' : ' (larger than the view)'} and selected by a click, at ${z * 100} %`,
        whole && drawn && clicked && isView(), JSON.stringify({ box: onCanvas(a), canvas: [canvas.getWidth(), canvas.getHeight()], whole, drawn, clicked }));
    }
  }

  // ---- In a selection of several objects, it stays drawn whole where it was ----
  Z.setZoom(0.25); await moveTo(a, -2200, 100); await moveTo(b, 200, 200); await lookAt(-800, 500); await quiet();
  const alone = onCanvas(a), view0 = Z.viewRect();
  canvas.setActiveObject(new fabric.ActiveSelection([a, b], { canvas })); await quiet();
  const inSel = onCanvas(a), view1 = Z.viewRect();
  assert('An image off the page selected with another one stays drawn whole, at the same place in the view', inside(a) &&
    ['left', 'top', 'right', 'bottom'].every(k => near(alone[k], inSel[k])) && near(view0.left, view1.left) && near(view0.top, view1.top),
    JSON.stringify({ alone, inSel, view0, view1 }));
  canvas.discardActiveObject(); await settle();

  // ---- While it is dragged, it is drawn whole ----
  await moveTo(a, -700, 100); await lookAt(-800, 500); await quiet();
  const [fx, fy] = centreOf(a), r = () => canvas.upperCanvasEl.getBoundingClientRect();
  const at = (x, y) => ({ clientX: r().left + x, clientY: r().top + y, bubbles: true });
  canvas.discardActiveObject(); await settle(); canvas.calcOffset();
  canvas.upperCanvasEl.dispatchEvent(new MouseEvent('mousedown', { ...at(fx, fy), buttons: 1 }));
  for (const k of [0.25, 0.5, 1]) document.dispatchEvent(new MouseEvent('mousemove', { ...at(fx - 450 * k, fy), buttons: 1 }));
  await settle(); canvas.renderAll();
  const during = onCanvas(a), duringDrawn = drawnAt((during.left + during.right) / 2, (during.top + during.bottom) / 2), movedTo = a.left;
  document.dispatchEvent(new MouseEvent('mouseup', at(fx - 450, fy)));
  await settle();
  assert('While an image is dragged from 700 to 2500 px off the page, it is drawn whole (before, it was cut at the edge of the pasteboard until the drop)',
    movedTo < -2300 && inside(a) && duringDrawn, JSON.stringify({ during, movedTo, duringDrawn }));

  // ---- Scrolling moves the view; the scroll range follows the objects without moving it ----
  Z.setZoom(1); await moveTo(a, 0, 0); await lookAt(doc.width / 2, doc.height / 2); await quiet();
  const start = Z.scrollRange(), before = Z.viewRect(), size = [canvas.getWidth(), canvas.getHeight()];
  wrap.scrollLeft += 120; wrap.scrollTop += 80; await settle();
  const after = Z.viewRect();
  assert('Scrolling moves the view by as much, and the canvas keeps its size', near(after.left - before.left, 120, 1) && near(after.top - before.top, 80, 1) &&
    canvas.getWidth() === size[0] && canvas.getHeight() === size[1], JSON.stringify({ before, after }));
  assert('…and a click still reaches what is under it', await clickSelects(b));
  wrap.scrollLeft -= 120; wrap.scrollTop -= 80; await quiet();
  const seen = Z.viewRect();
  await moveTo(a, -6000, -5000); await quiet();
  const grown = Z.scrollRange(), seenAfter = Z.viewRect();
  assert('An image moved 6000 px off the page: the scroll range takes it in (one view around it), and the view does not move',
    grown.x0 <= -6000 - wrap.clientWidth && grown.y0 <= -5000 - wrap.clientHeight && near(seen.left, seenAfter.left) && near(seen.top, seenAfter.top),
    JSON.stringify({ start, grown, seen, seenAfter }));
  await moveTo(a, 0, 0); await quiet();
  const back = Z.scrollRange(), seenBack = Z.viewRect();
  assert('…and when it comes back, the range shrinks back to what it was, still without moving the view',
    JSON.stringify(back) === JSON.stringify(start) && near(seen.left, seenBack.left) && near(seen.top, seenBack.top), JSON.stringify({ start, back, seen, seenBack }));

  // ---- Exports leave objects off the page out, as before ----
  await moveTo(a, places.left[0], places.left[1]); await moveTo(b, places.below[0], places.below[1]);
  const twoOff = await svgOf();
  canvas.remove(a); canvas.remove(b); await settle();
  assert('With two images off the page, the SVG export is the same as with both deleted: objects off the page are not exported', twoOff === await svgOf());
  canvas.add(a); canvas.add(b); await moveTo(a, 0, 0); await moveTo(b, 300, 300);

  // ---- Saved and reopened: the same ----
  await moveTo(b, -1800, 200);
  const state = MFC_PROJECT.fingerprint(MFC_PROJECT.captureState());
  const next = MFC_PROJECT.prepareSave(true, 'board'), archive = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
  await MFC.closeDocument();
  await MFC_PROJECT.loadProject(new File([archive], 'board.fluoforge'));
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  await MFC_TIFF.whenIdle(); await settle();
  const reopened = images().find(o => o.mfcId === b.mfcId);
  Z.setZoom(1); await lookAt(-1800 + reopened.getScaledWidth() / 2, 200 + reopened.getScaledHeight() / 2);
  assert('A project with an image off the page reopens with it drawn whole, and the same state', reopened && inside(reopened) && isView() &&
    MFC_PROJECT.fingerprint(MFC_PROJECT.captureState()) === state, JSON.stringify({ box: reopened && onCanvas(reopened) }));
  canvas.remove(reopened); await settle();
  return checks;
}
