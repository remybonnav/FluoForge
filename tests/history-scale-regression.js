/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P4-T4: history that scales.
   - Undo, redo and History panel jumps restore by difference: an object whose saved form is the same in the
     two steps stays on the canvas as it is (the same Fabric object, its registry entry, its drawn image), and so
     does one only moved, resized, rotated or flipped, which takes the step's place and size; only the objects
     that changed otherwise, appeared or went away are rebuilt, added or removed, and the stacking order
     becomes the step's.
   - The fingerprint that tells two steps apart is made from a per-object cache: an object already seen is
     not written out again, and the objects a step did not change are shared with the step before it.
   - On a 60-panel figure (15 quick figures of the sample image, zoomed to the page) undo and redo take
     under 50 ms, the canvas drawn (median of 7). */
async function runHistoryScaleRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const canvas = MFC.getCanvas();
  const M = await import(new URL('js/image/montage.js', document.baseURI).href);
  const I = await import(new URL('js/image/import.js', document.baseURI).href);
  const H = await import(new URL('js/core/history.js', document.baseURI).href);
  const Z = await import(new URL('js/core/zoom.js', document.baseURI).href);
  const S = await import(new URL('js/core/state.js', document.baseURI).href);
  const objects = () => canvas.getObjects().filter(o => o.mfcId && !o.mfcIsPageBounds);
  const images = () => objects().filter(o => o.mfcType === 'mfcImage');
  const byId = id => objects().find(o => o.mfcId === id);
  const ids = () => objects().map(o => o.mfcId).join();
  const fp = () => MFC_PROJECT.fingerprint(MFC_PROJECT.captureState());
  const step = () => H.history.stack[H.history.index];
  const label = () => H.history.labels[H.history.index];
  const sameAs = list => list.every(o => byId(o.mfcId) === o);
  const median = list => list.slice().sort((a, b) => a - b)[Math.floor(list.length / 2)];
  const pixels = img => { const c = img.getElement(); return Array.from(c.getContext('2d').getImageData(0, 0, c.width, c.height).data).join(); };
  /** The time of an undo or redo, with the canvas drawn. */
  const timed = async fn => { const t = performance.now(); await fn(); canvas.renderAll(); return performance.now() - t; };
  /** The characters JSON.stringify writes while fn runs. */
  const written = fn => {
    const stringify = JSON.stringify; let chars = 0;
    JSON.stringify = function (...args) { const out = stringify.apply(this, args); chars += out ? out.length : 0; return out; };
    try { fn(); } finally { JSON.stringify = stringify; }
    return chars;
  };
  try {
    if (MFC.hasDocument) MFC.closeDocument();
    // ---- A 60-panel figure: 15 copies of the sample image, each a quick figure (3 channels and the merge) ----
    const blob = await (await fetch(new URL('assets/sample/fluoforge-sample-cells.tif', document.baseURI))).blob();
    await MFC_PROJECT.createProject({ name: 'History at scale', width: 46, height: 22, unit: 'cm', dpi: 300, pages: 1 });
    await I.importFiles(Array.from({ length: 15 }, (_, i) => new File([blob], `cells-${i + 1}.tif`, { type: 'image/tiff' })));
    images().forEach((img, i) => { img.set({ left: 80 + (i % 3) * 1700, top: 150 + Math.floor(i / 3) * 480 }); img.setCoords(); });
    M.quickFigure(images(), { channels: [0, 1, 2], merges: [[0, 1, 2]], grey: false, mergeFirst: false, gapMm: 1 });
    await MFC_TIFF.whenIdle();
    Z.zoomToPage(0);
    H.resetHistory();
    await frame();
    assert('The figure has 60 image panels, each with its source', images().length === 60 && images().every(o => MFC.getRegistry()[o.mfcId]?.sourceId), images().length);
    const total = objects().length;

    // ---- A move: nothing is rebuilt, the moved panel goes back ----
    const moved = images()[17], movedId = moved.mfcId, others = objects().filter(o => o !== moved);
    const start = fp(), startIds = ids(), movedLeft = moved.left, movedLook = moved.getElement();
    moved.set({ left: moved.left + 50 }); moved.setCoords(); MFC.pushHistory();
    assert('A move is one History step', H.history.index === 1 && label() === 'Moved ' + moved.mfcFileName, label());
    const shared = H.history.stack[1].objects.filter((o, i) => o === H.history.stack[0].objects[i]).length;
    assert('The step shares every object it did not change with the step before it', shared === total - 1, `${shared} of ${total}`);
    const afterMove = fp();
    await MFC.undo();
    assert('Undo brings the figure back exactly (fingerprint)', fp() === start && fp() === MFC_PROJECT.fingerprint(step()));
    assert('…keeps every unchanged object (the same Fabric objects)', sameAs(others));
    assert('…and moves the moved panel back (the same object, its image not drawn again)', byId(movedId) === moved && moved.getElement() === movedLook && Math.abs(moved.left - movedLeft) < 1e-6);
    assert('…in the same stacking order, above the page outline', ids() === startIds && canvas.getObjects()[0].mfcIsPageBounds);
    assert('…with every image registered with its source, and nothing else', images().every(o => MFC.getRegistry()[o.mfcId]?.sourceId) &&
      Object.keys(MFC.getRegistry()).every(id => byId(id)));
    assert('…and nothing selected', !canvas.getActiveObject());
    await MFC.redo();
    assert('Redo gives the moved figure back', fp() === afterMove && objects().length === total);

    const turned = images()[8], turnedBefore = fp(), keepAll = objects();
    turned.set({ scaleX: turned.scaleX * 1.5, scaleY: turned.scaleY * 1.5, angle: 30 }); turned.setCoords(); MFC.pushHistory();
    await MFC.undo();
    assert('Undo of a resize and rotation: the panel back to its size and angle, nothing rebuilt', fp() === turnedBefore && turned.angle === 0 && sameAs(keepAll));
    await MFC.redo();
    assert('…and redo', turned.angle === 30 && sameAs(keepAll));
    await MFC.undo();

    // ---- The fingerprint: each object written out once ----
    const stateChars = JSON.stringify(MFC_PROJECT.captureState()).length;
    assert('The fingerprint of a step already seen writes out no object again', written(() => MFC_PROJECT.fingerprint(step())) < 1000);
    const panel = images()[5];
    panel.set({ top: panel.top + 20 }); panel.setCoords();
    const pushChars = written(() => MFC.pushHistory());
    assert(`A History step writes out the figure once, not four times (${pushChars} characters for a ${stateChars}-character figure)`,
      label().startsWith('Moved') && pushChars < 1.3 * stateChars, `${pushChars} / ${stateChars}`);
    const index = H.history.index, again = written(() => MFC.pushHistory());
    assert('A step identical to the last one is not recorded', H.history.index === index && again < 1.3 * stateChars);
    await MFC.undo();

    // ---- A channel change: that panel is rebuilt with its old colours ----
    const merge = images().find(o => o.mfcMontageChannel === -1), mergeId = merge.mfcId, look = pixels(merge);
    const beforeColour = fp(), keepOthers = objects().filter(o => o !== merge);
    MFC.getRegistry()[mergeId].rawImage.channels[1].color = '#ff0000';
    MFC.recomposite(merge); await MFC_TIFF.whenIdle(); MFC.pushHistory();
    assert('A channel change is a History step', label().startsWith('Changed channels'), label());
    assert('…that changes the drawn merge', pixels(byId(mergeId)) !== look);
    await MFC.undo();
    assert('Undo of a channel change: the figure as it was', fp() === beforeColour);
    assert('…the merge rebuilt with its old colour and pixels', byId(mergeId) !== merge && MFC.getRegistry()[mergeId].rawImage.channels[1].color !== '#ff0000' && pixels(byId(mergeId)) === look);
    assert('…every other object kept', sameAs(keepOthers));

    // ---- Delete and add: removed, and put back at their place in the stack ----
    const victim = objects()[30], victimId = victim.mfcId, order = ids(), stay = objects().filter(o => o !== victim);
    canvas.remove(victim); MFC.pushHistory();
    assert('A deletion is a History step', label().startsWith('Deleted'), label());
    await MFC.undo();
    assert('Undo of a deletion puts the object back at its place in the stack', ids() === order && byId(victimId));
    assert('…without rebuilding the others', sameAs(stay));
    await MFC.redo();
    assert('Redo deletes it again', !byId(victimId) && objects().length === total - 1);
    await MFC.undo();
    const text = new fabric.Textbox('Added', { left: 100, top: 40, width: 400, fontSize: 40, fontFamily: 'Liberation Sans' });
    text.mfcId = 'txt' + S.takeId(); text.mfcType = 'text'; MFC.attachTextListeners(text);
    canvas.add(text); MFC.pushHistory();
    const all = objects();
    await MFC.undo();
    assert('Undo of an addition removes it and keeps the rest', !byId(text.mfcId) && sameAs(all.filter(o => o !== text)) && ids() === order);
    await MFC.redo();
    assert('Redo adds it back, on top', objects().at(-1).mfcId === text.mfcId && objects().at(-1).text === 'Added' && sameAs(all.filter(o => o !== text)));

    // ---- Layer order: nothing rebuilt, only the order ----
    const back = images()[40], everything = objects(), orderBefore = ids();
    canvas.bringToFront(back); MFC.pushHistory();
    assert('Bring to front is a History step', label() === 'Changed layer order', label());
    await MFC.undo();
    assert('Undo of a layer order change: the old order, every object kept', ids() === orderBefore && sameAs(everything));
    await MFC.redo();
    assert('Redo: the panel on top again, every object kept', objects().at(-1) === back && sameAs(everything));
    await MFC.undo();

    // ---- Group and ungroup ----
    const pair = images().slice(0, 2), rest = objects().filter(o => !pair.includes(o)), beforeGroup = fp();
    canvas.setActiveObject(new fabric.ActiveSelection(pair, { canvas })); MFC.groupSelection();
    assert('Grouping two panels is a History step', label() === 'Grouped 2 objects', label());
    const group = objects().find(o => o.type === 'group');
    await MFC.undo();
    assert('Undo of a group: the two panels back on their own, the rest kept', fp() === beforeGroup && pair.every(p => byId(p.mfcId)) && sameAs(rest));
    await MFC.redo();
    const regrouped = objects().find(o => o.type === 'group');
    assert('Redo of a group: one group of the two, registered', regrouped && regrouped !== group && regrouped.getObjects().length === 2 &&
      regrouped.getObjects().every(c => MFC.getRegistry()[c.mfcId]?.sourceId) && sameAs(rest));
    const grouped = H.history.index;
    canvas.setActiveObject(regrouped); MFC.ungroupSelection();
    assert('Ungrouping is a History step', H.history.index === grouped + 1 && !objects().includes(regrouped));
    await MFC.undo();
    assert('Undo of an ungroup: the group back (rebuilt: the ungroup took it off the canvas), the rest kept',
      objects().filter(o => o.type === 'group').length === 1 && byId(regrouped.mfcId).getObjects().length === 2 && sameAs(rest));
    await MFC.undo();
    assert('…and undo of the group', fp() === beforeGroup);

    // ---- Page size, and jumping several steps in the History panel ----
    const props = MFC.getDocProps();
    MFC.applyDocProps({ ...props, width: 50 }); MFC.pushHistory();
    assert('A page size change is a History step', label() === 'Changed document properties', label());
    await MFC.undo();
    assert('Undo of a page size change: the old size', MFC.getDocProps().width === props.width && fp() === MFC_PROJECT.fingerprint(step()));
    const last = H.history.stack.length - 1;
    await MFC.jumpToHistory(0);
    assert('Jumping back to the first step: that figure exactly', fp() === start && ids() === startIds);
    const atStart = objects();
    await MFC.jumpToHistory(last);
    assert('…and forward to the last one', fp() === MFC_PROJECT.fingerprint(H.history.stack[last]) && MFC.getDocProps().width === 50);
    const changedOnTheWay = new Set([movedId, panel.mfcId, mergeId, text.mfcId]);
    assert('…every object unchanged on the way kept', atStart.filter(o => !changedOnTheWay.has(o.mfcId)).every(o => byId(o.mfcId) === o));
    const n = H.history.index, top = objects().at(-1);
    top.set({ left: top.left + 5 }); top.setCoords(); MFC.pushHistory();
    assert('…and an edit after the jump is recorded on that step', H.history.index === n + 1 && H.history.stack.length === n + 2);

    // ---- Timing: 7 undos and redos of a move, median under 50 ms ----
    const timing = images()[23];
    timing.set({ left: timing.left + 30 }); timing.setCoords(); MFC.pushHistory();
    await frame();
    const undos = [], redos = [];
    for (let i = 0; i < 7; i++) { undos.push(await timed(() => MFC.undo())); redos.push(await timed(() => MFC.redo())); }
    console.log('history-scale: undo ' + undos.map(t => t.toFixed(1)).join(' ') + ' ms; redo ' + redos.map(t => t.toFixed(1)).join(' ') + ' ms');
    assert(`Undo on a 60-panel figure takes under 50 ms (median ${median(undos).toFixed(1)} ms)`, median(undos) < 50, undos.map(t => t.toFixed(1)).join(' '));
    assert(`Redo on a 60-panel figure takes under 50 ms (median ${median(redos).toFixed(1)} ms)`, median(redos) < 50, redos.map(t => t.toFixed(1)).join(' '));
    return checks;
  } finally {
    if (MFC.hasDocument) MFC.closeDocument();
    canvas.getObjects().slice().forEach(o => canvas.remove(o));
  }
}
