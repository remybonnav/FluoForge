/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P5-T9a: a scale bar is never resized by hand, only from the Scale bar panel, so its length always says what it
   measures. On the bar of the 0.1.77 fixture (a labelled 50 µm bar on a 0.5 µm/px image):
   - its resize handles (corners and sides) are neither drawn nor grabbed, the rotation handle stays; Fabric's scaling
     is locked; a real drag on a corner or a side does not resize it;
   - W, H and the aspect lock of the selection bar are greyed out, and a typed W changes nothing;
   - the same for a multi-selection or a group holding a bar (moved and rotated, never resized by hand); other
     objects keep all their handles;
   - the panel still changes it (one History step) and the rebuilt bar is locked too; it still moves; resizing its
     image alone still recalibrates it;
   - locked after Undo, Redo, reopening and a paste. */
async function runScalebarLockRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas(), $ = id => document.getElementById(id);
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const idle = async () => { await MFC_TIFF.whenIdle(); await frame(); };
  const errors = [], report = MFC_ERRORS.report;
  MFC_ERRORS.report = (e, o) => { errors.push((o && o.title ? o.title + ': ' : '') + e.message); report(e, o); };
  const bars = () => canvas.getObjects().filter(o => o.mfcType === 'scalebar');
  const byId = id => canvas.getObjects().find(o => o.mfcId === id);
  const steps = () => MFC.getHistory().index;
  const select = async (...objs) => {
    canvas.discardActiveObject();
    canvas.setActiveObject(objs.length === 1 ? objs[0] : new fabric.ActiveSelection(objs, { canvas }));
    canvas.fire('selection:created', { selected: objs }); await frame();
  };
  const setPx = (id, px) => { const el = $(id); el.value = px; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const RESIZE = ['ml', 'mr', 'mt', 'mb', 'tl', 'tr', 'bl', 'br'];
  /** The handles Fabric draws for `o` selected. */
  const drawnHandles = o => {
    const drawn = [], render = fabric.Control.prototype.render;
    fabric.Control.prototype.render = function (...args) { const key = Object.keys(o.controls).find(k => o.controls[k] === this); if (key) drawn.push(key); return render.apply(this, args); };
    try { canvas.renderAll(); } finally { fabric.Control.prototype.render = render; }
    return drawn.sort().join();
  };
  const locked = o => drawnHandles(o) === 'mtr' && RESIZE.every(k => !o.isControlVisible(k)) && o.isControlVisible('mtr') && o.lockScalingX && o.lockScalingY;
  const el = canvas.upperCanvasEl, k = () => el.getBoundingClientRect().width / canvas.getWidth();
  const fromScreen = (sx, sy) => { const r = el.getBoundingClientRect(); return { clientX: r.left + sx * k(), clientY: r.top + sy * k() }; };
  const mouse = (kind, at, target = el) => target.dispatchEvent(new MouseEvent(kind, { bubbles: true, cancelable: true, button: 0, buttons: kind === 'mouseup' ? 0 : 1, ...at }));
  /** A real mouse drag from where handle `key` of the selected object `o` is, by (dx, dy) screen px. */
  const dragHandle = async (o, key, dx, dy) => {
    o.setCoords();
    if (key === 'onscreen') { // a corner handle the canvas shows (a large selection may reach past it)
      const W = canvas.getWidth(), H = canvas.getHeight();
      key = ['br', 'bl', 'tr', 'tl'].find(h => { const p = o.oCoords[h]; return p.x > 10 && p.y > 10 && p.x < W - 10 && p.y < H - 10; });
      if (!key) throw new Error('no corner handle of the selection is on screen');
    }
    const c = o.oCoords[key], from = fromScreen(c.x, c.y), to = fromScreen(c.x + dx, c.y + dy);
    mouse('mousedown', from);
    mouse('mousemove', { clientX: (from.clientX + to.clientX) / 2, clientY: (from.clientY + to.clientY) / 2 }, document);
    mouse('mousemove', to, document); mouse('mouseup', to, document); await frame();
  };
  const size = o => [o.scaleX, o.scaleY, Math.round(o.getScaledWidth() * 1000), Math.round(o.getScaledHeight() * 1000)].join();
  const rectOf = bar => bar.getObjects()[0];

  try {
    const blob = await (await fetch(new URL('tests/compat/v0.1.77/project.fluoforge', document.baseURI))).blob();
    await MFC_PROJECT.loadProject(new File([blob], 'v0.1.77.fluoforge')); await idle();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    MFC.setTool('select');
    let bar = bars()[0];
    const img = byId(bar.mfcAttachedTo);

    // ---- a bar alone ----
    await select(bar);
    assert('A scale bar (saved by 0.1.77) shows only its rotation handle: its corner and side handles are neither drawn nor grabbed, and its scaling is locked',
      locked(bar), drawnHandles(bar));
    await select(img);
    assert('…an image keeps its corner and rotation handles (no side handles since 1.0.3, side-handles-regression)', drawnHandles(img) === 'bl,br,mtr,tl,tr' && img.isControlVisible('br') && !img.lockScalingX, drawnHandles(img));
    await select(bar);
    const before = size(bar), rectWidth = rectOf(bar).width;
    for (const [key, dx, dy] of [['br', 60, 30], ['mr', 80, 0], ['tl', -40, -20], ['mb', 0, 25]]) {
      await select(bar); await dragHandle(bar, key, dx, dy); bar = bars()[0];
    }
    assert('Real drags on its corners and sides do not resize it: the same scale, size and bar length', size(bar) === before && rectOf(bar).width === rectWidth && bar.scaleX === 1 && bar.scaleY === 1 && !errors.length, size(bar) + ' vs ' + before);
    await select(bar);
    assert('The selection bar greys out W, H and the aspect lock for a bar; X, Y and the angle stay', $('obj-width').disabled && $('obj-height').disabled && $('obj-lock-aspect').disabled &&
      !$('obj-x').disabled && !$('obj-y').disabled && !$('obj-angle').disabled);
    let n = steps();
    $('obj-width').disabled = false; $('obj-width').value = '300'; $('obj-width').dispatchEvent(new Event('change', { bubbles: true })); await frame(); // as if typed anyway
    assert('…and a width typed anyway changes nothing, with no History step', size(bars()[0]) === before && steps() === n, size(bars()[0]));

    // ---- moving and rotating still work ----
    bar = bars()[0]; await select(bar);
    n = steps();
    const left = bar.left, c = bar.getCenterPoint(), v = canvas.viewportTransform, from = fromScreen(c.x * v[0] + v[4], c.y * v[3] + v[5]);
    mouse('mousedown', from); mouse('mousemove', { clientX: from.clientX + 15, clientY: from.clientY + 5 }, document);
    mouse('mousemove', { clientX: from.clientX + 30, clientY: from.clientY + 10 }, document); mouse('mouseup', { clientX: from.clientX + 30, clientY: from.clientY + 10 }, document); await frame();
    bar = bars()[0];
    assert('It still moves with the mouse, in one History step, its size unchanged', bar.left > left + 5 && steps() === n + 1 && size(bar) === before, `${left} → ${bar.left}, ${steps() - n} steps`);
    await MFC.undo(); await idle(); bar = bars()[0];

    // ---- the panel ----
    await select(bar);
    n = steps();
    setPx('sbs-length', 80); await idle();
    bar = bars()[0];
    const entry = MFC.getRegistry()[img.mfcId], pxPerUm = entry.workingScale * img.scaleX / entry.rawImage.voxelSizeUm;
    assert('The Scale bar panel still changes it: 80 µm is the right length on its image, in one History step', bar.mfcLengthUm === 80 && Math.abs(rectOf(bar).width * bar.scaleX - 80 * pxPerUm) < 0.01 && steps() === n + 1,
      `${rectOf(bar).width} vs ${80 * pxPerUm}`);
    await select(bar);
    assert('…and the rebuilt bar is locked too', locked(bar), drawnHandles(bar));
    setPx('sbs-thickness', 10); await idle(); bar = bars()[0]; await select(bar);
    assert('…its thickness too (10 px), still locked', Math.abs(rectOf(bar).height - 10) < 0.01 && locked(bar), drawnHandles(bar));

    // ---- resizing its image alone still recalibrates it ----
    await select(img);
    const um = bar.mfcLengthUm;
    $('obj-width').value = String(Math.round(img.getScaledWidth() * 1.5)); $('obj-width').dispatchEvent(new Event('change', { bubbles: true })); await idle();
    bar = bars()[0];
    const pxPerUm2 = entry.workingScale * img.scaleX / entry.rawImage.voxelSizeUm;
    assert('Resizing its image alone still gives the bar its new length (the same µm)', bar.mfcLengthUm === um && Math.abs(rectOf(bar).width * bar.scaleX - um * pxPerUm2) < 0.01 && Math.abs(pxPerUm2 / pxPerUm - 1.5) < 0.02,
      `${rectOf(bar).width} vs ${um * pxPerUm2}`);

    // ---- a selection and a group holding a bar ----
    await select(img, bar);
    const sel = canvas.getActiveObject(), imgSize = size(img), barSize = size(bar), selSize = size(sel);
    assert('A selection of the image and its bar: only the rotation handle, scaling locked, W and H greyed out', locked(sel) && $('obj-width').disabled && $('obj-height').disabled, drawnHandles(sel));
    await dragHandle(sel, 'onscreen', 60, 40);
    const selAfter = size(sel); canvas.discardActiveObject(); await frame(); // Fabric gives the members the selection's scale when it is dropped
    assert('…a real drag on its corner resizes neither', selAfter === selSize && size(img) === imgSize && size(bars()[0]) === barSize, `${selAfter} vs ${selSize}; ${size(img)} vs ${imgSize}`);
    const shape = new fabric.Rect({ left: 20, top: 20, width: 40, height: 30, fill: '#00ff00' }); Object.assign(shape, { mfcId: 'lock-shape', mfcType: 'shape', mfcShapeKind: 'rect' });
    canvas.add(shape); MFC.pushHistory();
    await select(img, shape);
    assert('…a selection without a bar can still be resized (its corners: it holds an image, so no side handles since 1.0.3)', drawnHandles(canvas.getActiveObject()) === 'bl,br,mtr,tl,tr' && !canvas.getActiveObject().lockScalingX, drawnHandles(canvas.getActiveObject()));
    await select(shape, bars()[0]);
    n = steps();
    MFC.groupSelection(); await idle();
    const group = canvas.getObjects().find(o => o.type === 'group' && o.getObjects().some(x => x.mfcType === 'scalebar'));
    await select(group);
    assert('A group holding a bar: only the rotation handle, scaling locked, W and H greyed out', group && steps() === n + 1 && locked(group) && $('obj-width').disabled && $('obj-height').disabled, group && drawnHandles(group));
    const groupSize = size(group);
    await dragHandle(group, 'br', 50, 50);
    assert('…a real drag on its corner does not resize it', size(group) === groupSize, `${size(group)} vs ${groupSize}`);
    MFC.ungroupSelection(); await idle();
    canvas.discardActiveObject(); canvas.remove(canvas.getObjects().find(o => o.mfcId === 'lock-shape')); MFC.pushHistory(); await idle();

    // ---- Undo, Redo (the bar rebuilt from the History), reopening, paste ----
    bar = bars()[0]; await select(bar);
    setPx('sbs-thickness', 12); await idle();
    const thick12 = bars()[0];
    await MFC.undo(); await idle();
    bar = bars()[0]; await select(bar);
    assert('After Undo, the bar brought back (10 px) is locked', bar !== thick12 && Math.abs(rectOf(bar).height - 10) < 0.01 && locked(bar), drawnHandles(bar));
    await MFC.redo(); await idle();
    bar = bars()[0]; await select(bar);
    assert('After Redo too (12 px)', Math.abs(rectOf(bar).height - 12) < 0.01 && locked(bar), drawnHandles(bar));
    const next = MFC_PROJECT.prepareSave(true, 'scalebar-lock'), archive = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
    await MFC_PROJECT.loadProject(new File([archive], 'scalebar-lock.fluoforge')); await idle();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    MFC.setTool('select');
    bar = bars()[0]; await select(bar);
    assert('After reopening too, and the saved bar is unchanged (scale 1)', locked(bar) && bar.scaleX === 1 && bar.scaleY === 1, drawnHandles(bar));
    MFC.copySelection(); await MFC.pasteSelection(); await idle();
    const pasted = bars().find(b => b.mfcId !== bar.mfcId);
    await select(pasted);
    assert('A pasted bar is locked too', bars().length === 2 && pasted && locked(pasted), pasted && drawnHandles(pasted));
    MFC.setTool('scalebar'); await frame();
    await select(pasted);
    assert('…also with the Scale bar tool', locked(pasted), drawnHandles(pasted));
    MFC.setTool('select');
    assert('No error was reported', !errors.length, errors.join(' | '));
  } finally {
    MFC_ERRORS.report = report;
  }
  return checks;
}
