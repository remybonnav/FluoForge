/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Objects of a selection of several keep their top-left origin when they are stored (1.0.1). Before, js/project.js
   (serializeObject) stored them with their centre as origin. Add labels leaves the panels selected when it records
   its History step, so after Redo, after Undo of a later step, after reopening a project saved with several objects
   selected, or after pasting a copied selection, the images came back with a centre origin. The Crop tool, which
   reads left/top as the corner, then showed its border half an image away, and Apply wrote a broken crop.
   Checked: the stored state, Undo and Redo around Add labels, the Crop tool and Apply crop after them, a project
   saved with two images selected, a pasted copy, a selection turned 30°, and the repair of a state stored the old
   way (as in projects saved by earlier versions). */
async function runSelectionOriginRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas();
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const settle = async () => { canvas.requestRenderAll(); for (let i = 0; i < 3; i++) await frame(); await MFC_TIFF.whenIdle(); };
  const { absoluteBox } = await import(new URL('js/core/zoom.js', document.baseURI).href);
  const open = async (blob, name) => {
    await MFC_PROJECT.loadProject(new File([blob], name));
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    await settle();
  };
  await open(await (await fetch('tests/fixtures/reference.mfcproj.zip', { cache: 'no-store' })).blob(), 'reference.mfcproj.zip');

  const byId = id => canvas.getObjects().find(o => o.mfcId === id);
  const [a, b] = canvas.getObjects().filter(o => o.mfcType === 'mfcImage'); // the second is turned −6°
  const ids = [a.mfcId, b.mfcId];
  const box = o => { const r = absoluteBox(o); return { left: r.left, top: r.top, width: r.width, height: r.height }; };
  const near = (p, q, tol = 1e-6) => Object.keys(q).every(k => Math.abs(p[k] - q[k]) <= tol);
  const show = p => JSON.stringify(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Math.round(v * 1000) / 1000])));
  const select = async objs => {
    canvas.discardActiveObject();
    canvas.setActiveObject(objs.length === 1 ? objs[0] : new fabric.ActiveSelection(objs, { canvas }));
    await settle();
  };
  // Their boxes on the page, and their corners (left/top): the second image is turned −6°, so these differ.
  const boxes = new Map(ids.map(id => [id, box(byId(id))])), corners = new Map(ids.map(id => [id, { left: byId(id).left, top: byId(id).top }]));
  const topLeftAtPlace = (label) => {
    for (const id of ids) {
      const o = byId(id);
      assert(`${label}: ${id} has its top-left origin`, o.originX === 'left' && o.originY === 'top', `${o.originX}/${o.originY}`);
      assert(`${label}: ${id} is where it was, its corner at left/top`, near(box(o), boxes.get(id)) && near({ left: o.left, top: o.top }, corners.get(id)),
        `${show(box(o))} left/top ${show({ left: o.left, top: o.top })} instead of ${show(boxes.get(id))} ${show(corners.get(id))}`);
    }
  };
  // The Crop tool on one image: its border is the image's box; Apply crops the region drawn and keeps it in place.
  const cropCheck = async (label) => {
    const img = byId(ids[0]), before = box(img);
    await select([img]);
    MFC.setTool('crop'); await settle();
    const rect = canvas.getActiveObject();
    assert(`${label}: the Crop tool's border is the image`, rect && rect !== img && near({ left: rect.left, top: rect.top, width: rect.width * rect.scaleX, height: rect.height * rect.scaleY }, before, 0.01),
      rect && show({ left: rect.left, top: rect.top, width: rect.width * rect.scaleX, height: rect.height * rect.scaleY }) + ' for ' + show(before));
    rect.set({ left: before.left + 40, top: before.top + 30, width: 200, height: 150, scaleX: 1, scaleY: 1 }); rect.setCoords();
    MFC.applyCrop(); await settle();
    const after = box(img);
    assert(`${label}: Apply crop keeps the region drawn, in place`, near(after, { left: before.left + 40, top: before.top + 30, width: 200, height: 150 }, 0.01) &&
      Math.abs(img.cropX - 40 / img.scaleX) < 1e-6 && Math.abs(img.cropY - 30 / img.scaleY) < 1e-6, `${show(after)} crop ${img.cropX},${img.cropY}`);
    MFC.setTool('select');
    await MFC.undo(); await settle();
    assert(`${label}: Undo takes the crop back`, near(box(byId(ids[0])), before, 0.01) && !(byId(ids[0]).cropX), show(box(byId(ids[0]))));
  };

  // 1. Add labels with both images selected: its History step stores them by their top-left corner.
  await select([a, b]);
  MFC.setTool('legend'); await settle();
  document.getElementById('labels-add').click(); await settle();
  assert('Add labels leaves the two panels selected (P6-T6a)', canvas.getActiveObject()?.type === 'activeSelection');
  const labels = canvas.getObjects().filter(o => o.mfcSideLabel);
  assert('Add labels added labels', labels.length >= 2, labels.length);
  const stored = MFC_PROJECT.captureState();
  for (const id of ids) {
    const json = stored.objects.find(o => o.mfcId === id);
    assert(`The state stored while ${id} is part of the selection keeps its top-left origin and its corner as left/top`,
      json.originX === 'left' && json.originY === 'top' && near({ left: json.left, top: json.top }, corners.get(id)),
      `${json.originX}/${json.originY} ${show({ left: json.left, top: json.top })}`);
  }
  canvas.discardActiveObject(); MFC.setTool('select'); await settle();

  // 2. A later step, then Undo: the Add labels step comes back.
  labels[0].set('opacity', 0.5); canvas.fire('object:modified', { target: labels[0] }); MFC.pushHistory(); await settle();
  await MFC.undo(); await settle();
  topLeftAtPlace('Undo of a step after Add labels');
  await cropCheck('After Undo of a step after Add labels');
  // 3. Undo of Add labels, then Redo.
  await MFC.undo(); await settle();
  assert('Undo takes the labels away', !canvas.getObjects().some(o => o.mfcSideLabel));
  topLeftAtPlace('Undo of Add labels');
  await MFC.redo(); await settle();
  assert('Redo brings the labels back', canvas.getObjects().filter(o => o.mfcSideLabel).length === labels.length);
  topLeftAtPlace('Redo of Add labels');
  await cropCheck('After Redo of Add labels');

  // 4. A project saved while the two images are selected reopens with them by their top-left corner.
  await select([byId(ids[0]), byId(ids[1])]);
  const next = MFC_PROJECT.prepareSave(false, ''); const saved = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
  await MFC.closeDocument(); await open(saved, 'saved.fluoforge');
  topLeftAtPlace('A project saved with both images selected, reopened');
  await cropCheck('A project saved with both images selected, reopened');

  // 5. A copied selection is pasted by its top-left corner, 24 px down and right.
  await select([byId(ids[0]), byId(ids[1])]);
  MFC.copySelection(); await MFC.pasteSelection(); await settle();
  const pasted = canvas.getActiveObject().getObjects();
  canvas.discardActiveObject(); await settle();
  assert('A pasted copy of a selection of two images: both have their top-left origin, 24 px from the originals',
    pasted.length === 2 && pasted.every((o, i) => o.originX === 'left' && o.originY === 'top' &&
      near(box(o), { ...boxes.get(ids[i]), left: boxes.get(ids[i]).left + 24, top: boxes.get(ids[i]).top + 24 })),
    JSON.stringify(pasted.map(o => [o.originX, o.originY, show(box(o))])));
  pasted.forEach(o => canvas.remove(o)); MFC.pushHistory(); await settle();

  // 6. A selection turned 30°: each image is stored by its own corner, and comes back with the same transform.
  await select([byId(ids[0]), byId(ids[1])]);
  const selection = canvas.getActiveObject(); selection.rotate(30); selection.setCoords();
  const matrices = new Map(ids.map(id => [id, byId(id).calcTransformMatrix()]));
  const turned = MFC_PROJECT.captureState();
  canvas.discardActiveObject();
  await MFC_PROJECT.restoreState(turned, { resetHistory: false }); await settle();
  for (const id of ids) {
    const o = byId(id), m = o.calcTransformMatrix(), want = matrices.get(id);
    assert(`In a selection turned 30°, ${id} comes back with its top-left origin and the same transform`,
      o.originX === 'left' && o.originY === 'top' && m.every((v, i) => Math.abs(v - want[i]) < 1e-6), JSON.stringify([o.originX, m.map(v => Math.round(v * 1000) / 1000), want.map(v => Math.round(v * 1000) / 1000)]));
  }

  // 7. A state stored the old way (centre origin, as projects saved by earlier versions): repaired when restored.
  await open(saved, 'saved.fluoforge');
  const old = MFC_PROJECT.captureState();
  for (const id of ids) {
    const json = old.objects.find(o => o.mfcId === id), c = byId(id).getCenterPoint();
    Object.assign(json, { originX: 'center', originY: 'center', left: c.x, top: c.y });
  }
  for (const reuse of [false, true]) {
    await MFC_PROJECT.restoreState(old, { resetHistory: !reuse, reuse }); await settle();
    topLeftAtPlace(`A state with centre-origin images, restored ${reuse ? 'by difference (Undo, Redo)' : 'whole (opening)'}`);
  }
  await cropCheck('A state with centre-origin images, restored');

  canvas.discardActiveObject(); MFC.setTool('select'); await settle();
  return checks;
}
