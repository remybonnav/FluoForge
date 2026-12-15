/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The manual's picture tool measures an object's box on screen (scripts/doc-media/lib/app.mjs, boxOnScreen) with the
   app's absoluteBox (js/core/zoom.js), from its absolute transform, so the box is the same whether the object is selected alone or with others (B-T7). Before, it
   took Fabric's bounding rectangle, which for an object inside an active selection is relative to the selection, so a
   click or drag aimed at it landed elsewhere. Checked at 100 % and 50 %, for two images and a rotated text box, and
   against a real click: the middle of the box measured inside the selection hits the object. */
async function runDocMediaBoxRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas();
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const settle = async () => { canvas.requestRenderAll(); for (let i = 0; i < 3; i++) await frame(); };
  const { boxOnScreen } = await import(new URL('scripts/doc-media/lib/app.mjs', document.baseURI).href);
  const Z = await import(new URL('js/core/zoom.js', document.baseURI).href);
  const reference = await (await fetch('tests/fixtures/reference.mfcproj.zip', { cache: 'no-store' })).arrayBuffer();
  await MFC_PROJECT.loadProject(new File([reference], 'reference.mfcproj.zip'));
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  await MFC_TIFF.whenIdle(); await settle();

  const [a, b] = canvas.getObjects().filter(o => o.mfcType === 'mfcImage');
  const text = new fabric.Textbox('Label', { left: 420, top: 520, width: 160, fontSize: 30, angle: 25 });
  canvas.add(text); await settle();
  const near = (p, q) => ['x', 'y', 'w', 'h'].every(k => Math.abs(p[k] - q[k]) <= 0.5);
  const show = (p) => JSON.stringify(['x', 'y', 'w', 'h'].map(k => Math.round(p[k] * 10) / 10));
  const select = async (objs) => {
    canvas.discardActiveObject();
    canvas.setActiveObject(objs.length === 1 ? objs[0] : new fabric.ActiveSelection(objs, { canvas }));
    await settle();
  };

  for (const z of [1, 0.5]) {
    Z.setZoom(z); await settle();
    const alone = new Map();
    for (const o of [a, b, text]) {
      await select([o]);
      const box = boxOnScreen(canvas, o, Z.absoluteBox), r = o.getBoundingRect(), el = canvas.upperCanvasEl.getBoundingClientRect();
      alone.set(o, box);
      assert(`At ${z * 100} %, a ${o === text ? 'rotated text box' : 'image'} selected alone: the box is Fabric's bounding rectangle on screen`,
        near(box, { x: el.left + r.left, y: el.top + r.top, w: r.width, h: r.height }), show(box));
    }
    await select([a, b, text]);
    for (const o of [a, b, text]) {
      const box = boxOnScreen(canvas, o, Z.absoluteBox);
      assert(`At ${z * 100} %, the same ${o === text ? 'rotated text box' : 'image'} inside a selection of three: the same box`,
        o.group && near(box, alone.get(o)), `${show(box)} instead of ${show(alone.get(o))}`);
    }
  }

  // A click at the middle of the box measured inside the selection reaches that object.
  Z.setZoom(1, { doc: { x: 0, y: 0 }, view: { x: 0, y: 0 } }); await settle();
  await select([a, b, text]);
  const box = boxOnScreen(canvas, b, Z.absoluteBox), el0 = canvas.upperCanvasEl.getBoundingClientRect().toJSON(), at = { clientX: box.x + box.w / 2, clientY: box.y + box.h / 2, bubbles: true };
  assert('The middle of the box is on the canvas, in view', at.clientX > el0.left && at.clientX < el0.right && at.clientY > el0.top && at.clientY < el0.bottom, JSON.stringify([at.clientX, at.clientY, el0]));
  canvas.discardActiveObject(); await settle();
  canvas.calcOffset();
  canvas.upperCanvasEl.dispatchEvent(new MouseEvent('mousedown', { ...at, buttons: 1 }));
  document.dispatchEvent(new MouseEvent('mouseup', at));
  await settle();
  { const got = canvas.getActiveObject(); assert('A click at the middle of the box measured inside a selection selects that image', got === b, JSON.stringify({ got: got && got.type, sel: b.selectable, ev: b.evented, lock: b.lockMovementX, box: show(box), b: b.getBoundingRect(), el0, el: canvas.upperCanvasEl.getBoundingClientRect(), z: Z.getZoomLevel(), wrap: [document.getElementById('canvas-wrap').scrollLeft, document.getElementById('canvas-wrap').scrollTop] })); }

  canvas.discardActiveObject(); canvas.remove(text); await settle();
  return checks;
}
