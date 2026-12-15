/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The pasteboard grows to the objects (js/core/zoom.js, boardFor and fitBoard):
   - a figure on its page keeps the canvas it had (the pages plus 260 px on each side);
   - an object moved far off the page (left, above, right, below) is drawn whole and can be clicked, at
     50 %, 100 % and 200 %; the canvas shrinks back when it is deleted or comes back;
   - the view does not jump when the board grows on the left or the top;
   - the board waits for the end of a drag; it stays drawable (under 16000 device px per side);
   - exports and the saved project are the same: objects off the page are still left out. */
async function runPasteboardRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas();
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const settle = async () => { canvas.requestRenderAll(); for (let i = 0; i < 4; i++) await frame(); };
  const Z = await import(new URL('js/core/zoom.js', document.baseURI).href);
  const reference = await (await fetch('tests/fixtures/reference.mfcproj.zip', { cache: 'no-store' })).arrayBuffer();
  await MFC_PROJECT.loadProject(new File([reference], 'reference.mfcproj.zip'));
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  await MFC_TIFF.whenIdle(); await settle();
  const images = () => canvas.getObjects().filter(o => o.mfcType === 'mfcImage');
  const extent = () => { const d = MFC.getDocProps(); const last = MFC.pageBounds(Math.max(0, (d.pages || 1) - 1)); return { width: last.width, height: last.top + last.height }; };
  const zoom = () => Z.getZoomLevel();
  const near = (a, b, tol = 0.5) => Math.abs(a - b) <= tol;
  /** An object's box in the canvas element's pixels. */
  const onCanvas = o => { const b = o.getBoundingRect(true, true), v = canvas.viewportTransform;
    return { left: b.left * v[0] + v[4], top: b.top * v[3] + v[5], right: (b.left + b.width) * v[0] + v[4], bottom: (b.top + b.height) * v[3] + v[5] }; };
  const inside = o => { const s = onCanvas(o); return s.left >= 0 && s.top >= 0 && s.right <= canvas.getWidth() + 0.5 && s.bottom <= canvas.getHeight() + 0.5; };
  const moveTo = async (o, left, top) => { o.set({ left, top }); o.setCoords(); await settle(); };
  /** A click (mouse down and up) at a point of the canvas element, as the editor receives one. */
  const clickAt = async (x, y) => {
    canvas.calcOffset();
    const r = canvas.upperCanvasEl.getBoundingClientRect(), p = { clientX: r.left + x, clientY: r.top + y, bubbles: true };
    canvas.upperCanvasEl.dispatchEvent(new MouseEvent('mousedown', { ...p, buttons: 1 }));
    document.dispatchEvent(new MouseEvent('mouseup', p));
    await settle();
  };
  const clickSelects = async o => { canvas.discardActiveObject(); const s = onCanvas(o); await clickAt((s.left + s.right) / 2, (s.top + s.bottom) / 2); return canvas.getActiveObject() === o; };
  const svgOf = async () => (await MFC_EXPORT.buildSVG()).svg.replace(/(clipPath|CLIPPATH_)\d+/g, '$1');

  // ---- A figure on its page keeps its canvas ----
  Z.setZoom(1); await settle();
  const doc = extent(), start = Z.boardBounds();
  assert('A figure on its page: the canvas is the pages plus 260 px on each side, as before', start.left === -260 && start.top === -260 &&
    canvas.getWidth() === doc.width + 520 && canvas.getHeight() === doc.height + 520, JSON.stringify({ start, w: canvas.getWidth(), h: canvas.getHeight() }));

  // ---- Far off the page: drawn whole and clickable, at 50, 100 and 200 % ----
  const [a, b] = images(), aw = a.getScaledWidth(), bh = b.getScaledHeight();
  const places = { left: [-1500 - aw, 100], above: [200, -1200 - bh], right: [doc.width + 1300, 300], below: [300, doc.height + 1400] };
  for (const [where, [x, y]] of Object.entries(places)) {
    for (const z of [0.5, 1, 2]) {
      Z.setZoom(z); await settle();
      await moveTo(a, x, y);
      const ok = inside(a), clicked = await clickSelects(a);
      assert(`An image 1200 px or more ${where === 'left' || where === 'right' ? 'to the ' + where + ' of' : where} the page is drawn whole and selected by a click, at ${z * 100} %`,
        ok && clicked, JSON.stringify({ box: onCanvas(a), canvas: [canvas.getWidth(), canvas.getHeight()], clicked, board: Z.boardBounds() }));
    }
  }
  Z.setZoom(1); await settle();
  await moveTo(a, places.left[0], places.left[1]); await moveTo(b, places.below[0], places.below[1]);
  assert('Two images off the page, left and below: both drawn whole', inside(a) && inside(b), JSON.stringify([onCanvas(a), onCanvas(b)]));

  // ---- Exports leave them out, as before ----
  const twoOff = await svgOf();
  canvas.remove(a); canvas.remove(b); await settle();
  assert('…the SVG export is the same as with both images deleted: objects off the page are not exported', twoOff === await svgOf());
  assert('The canvas shrinks back to the pages plus 260 px once they are gone', JSON.stringify(Z.boardBounds()) === JSON.stringify(start) && canvas.getWidth() === doc.width + 520, JSON.stringify(Z.boardBounds()));
  canvas.add(a); canvas.add(b); await moveTo(a, 0, 0); await moveTo(b, 300, 300);
  assert('…and when they come back onto the page', JSON.stringify(Z.boardBounds()) === JSON.stringify(start));

  // ---- The view does not jump ----
  Z.setZoom(1); await settle();
  const wrap = document.getElementById('canvas-wrap');
  wrap.scrollLeft = 200; wrap.scrollTop = 150; await settle();
  const seen = Z.viewCenterAnchor().doc, scroll0 = wrap.scrollLeft;
  await moveTo(a, -2000, -1600);
  const seenAfter = Z.viewCenterAnchor().doc;
  assert('The board grows on the left and the top without moving the view: the same point stays in the middle', Z.boardBounds().left < -2000 && Z.boardBounds().top < -1600 &&
    near(seen.x, seenAfter.x, 1) && near(seen.y, seenAfter.y, 1) && wrap.scrollLeft > scroll0, JSON.stringify({ seen, seenAfter, scroll: [scroll0, wrap.scrollLeft] }));
  await moveTo(a, 0, 0);
  const seenBack = Z.viewCenterAnchor().doc;
  assert('…and shrinks back without moving it either', near(seen.x, seenBack.x, 1) && near(seen.y, seenBack.y, 1), JSON.stringify({ seen, seenBack }));

  // ---- During a drag, the board waits for the drop ----
  canvas.discardActiveObject(); await settle();
  const from = onCanvas(a), r = () => canvas.upperCanvasEl.getBoundingClientRect();
  const at = (x, y) => ({ clientX: r().left + x, clientY: r().top + y, bubbles: true });
  const fromX = (from.left + from.right) / 2, fromY = (from.top + from.bottom) / 2, sizeBefore = [canvas.getWidth(), canvas.getHeight()];
  canvas.calcOffset();
  canvas.upperCanvasEl.dispatchEvent(new MouseEvent('mousedown', { ...at(fromX, fromY), buttons: 1 }));
  for (const k of [0.25, 0.5, 1]) document.dispatchEvent(new MouseEvent('mousemove', { ...at(fromX - 1500 * k, fromY), buttons: 1 }));
  await settle();
  const during = [canvas.getWidth(), canvas.getHeight()], movedTo = a.left;
  document.dispatchEvent(new MouseEvent('mouseup', at(fromX - 1500, fromY)));
  await settle();
  assert('While an image is dragged past the edge, the canvas keeps its size; on the drop it grows and holds the image',
    during.join() === sizeBefore.join() && movedTo < -1000 && canvas.getWidth() > sizeBefore[0] && inside(a), JSON.stringify({ sizeBefore, during, after: [canvas.getWidth(), canvas.getHeight()], movedTo }));

  // ---- It stays drawable ----
  Z.setZoom(8); await settle();
  await moveTo(a, -20000, 0);
  const dpr = fabric.devicePixelRatio || 1, sides = [canvas.getWidth() * dpr, canvas.getHeight() * dpr];
  const pagesSides = [(doc.width + 520) * 8 * dpr, (doc.height + 520) * 8 * dpr];
  assert('At 800 % with an image 20000 px off the page, the canvas grows no further than 16000 device px per side (the pages\' own box is never cut)',
    sides.every((s, i) => s <= Math.max(16000, pagesSides[i]) + 1) && sides[0] > pagesSides[0] && Z.boardBounds().left > -20000 && Z.boardBounds().left < -260,
    JSON.stringify({ sides, pagesSides, board: Z.boardBounds() }));
  Z.setZoom(0.5); await settle();
  assert('…and zoomed out to 50 %, the same image is drawn whole', inside(a), JSON.stringify({ box: onCanvas(a), board: Z.boardBounds() }));
  Z.setZoom(1); await settle();
  await moveTo(a, 0, 0);

  // ---- Saved and reopened: the same ----
  await moveTo(b, -1800, 200);
  const state = MFC_PROJECT.fingerprint(MFC_PROJECT.captureState());
  const next = MFC_PROJECT.prepareSave(true, 'board'), archive = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
  await MFC.closeDocument();
  await MFC_PROJECT.loadProject(new File([archive], 'board.fluoforge'));
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  await MFC_TIFF.whenIdle(); await settle();
  const back = images().find(o => o.mfcId === b.mfcId);
  assert('A project with an image off the page reopens with it drawn whole, and the same state', back && inside(back) && MFC_PROJECT.fingerprint(MFC_PROJECT.captureState()) === state,
    JSON.stringify({ box: back && onCanvas(back), board: Z.boardBounds() }));
  canvas.remove(back); await settle();
  return checks;
}
