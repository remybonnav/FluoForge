/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P6-T3: a file dropped on an image asks first. "Replace cells.tif with new.tif?" (the names as text), with
   Replace (the focus, Enter), Add as a new image and Cancel (Esc); Tab moves between the three. Replace
   replaces the image in one History step (Undo brings it back); Add imports the file as a new image and
   leaves the panel as it is; Cancel and Esc change nothing. A file dropped on an empty frame fills it
   without asking, and Replace image… in the selection bar does not ask. */
async function runReplaceDropRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const canvas = MFC.getCanvas(), reg = MFC.getRegistry();
  const images = () => canvas.getObjects().filter(o => o.mfcType === 'mfcImage');
  const frames = () => canvas.getObjects().filter(o => o.mfcType === 'imageFrame');
  const ask = () => document.querySelector('.replace-ask-backdrop');
  const $ = id => document.getElementById(id);
  const steps = () => MFC.getHistory().index;
  const until = async (test, what) => {
    for (let i = 0; i < 500; i++) { if (test()) { await MFC_TIFF.whenIdle(); await frame(); return; } await new Promise(r => setTimeout(r, 10)); }
    throw new Error('Timed out waiting: ' + what + ' ' + [...document.querySelectorAll('.error-title, .error-message')].map(e => e.textContent).join(' / '));
  };
  /** A small 16-bit TIFF (one channel), made here. */
  const tiff = (name, W = 16, H = 12) => {
    const header = 'ImageJ=1.54p\nimages=1\nunit=micron\n', desc = new TextEncoder().encode(header + '\0'), tags = 10, ifdSize = 2 + tags * 12 + 4, planeBytes = W * H * 2;
    const ifd = 8 + desc.length, data = ifd + ifdSize, buf = new ArrayBuffer(data + planeBytes), dv = new DataView(buf), u8 = new Uint8Array(buf);
    u8.set([0x49, 0x49]); dv.setUint16(2, 42, true); dv.setUint32(4, ifd, true); u8.set(desc, 8);
    let p = ifd; dv.setUint16(p, tags, true); p += 2;
    const tag = (id, type, count, value) => { dv.setUint16(p, id, true); dv.setUint16(p + 2, type, true); dv.setUint32(p + 4, count, true); if (type === 3 && count === 1) dv.setUint16(p + 8, value, true); else dv.setUint32(p + 8, value, true); p += 12; };
    tag(256, 4, 1, W); tag(257, 4, 1, H); tag(258, 3, 1, 16); tag(259, 3, 1, 1); tag(262, 3, 1, 1); tag(270, 2, desc.length, 8);
    tag(273, 4, 1, data); tag(277, 3, 1, 1); tag(278, 4, 1, H); tag(279, 4, 1, planeBytes); dv.setUint32(p, 0, true);
    for (let i = 0; i < W * H; i++) dv.setUint16(data + i * 2, (i * 37) % 4000, true);
    return new File([buf], name, { type: 'image/tiff' });
  };
  /** Drops files at a page point, as a user does. */
  const dropAt = (point, files) => {
    const dt = new DataTransfer(); files.forEach(f => dt.items.add(f));
    const el = canvas.upperCanvasEl, rect = el.getBoundingClientRect(), vpt = canvas.viewportTransform;
    const p = fabric.util.transformPoint(point, vpt), k = rect.width / (el.width / (canvas.getRetinaScaling ? canvas.getRetinaScaling() : 1));
    el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: rect.left + p.x * k, clientY: rect.top + p.y * k }));
  };
  const key = (k, opts = {}) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts }));
  const TU = await import(new URL('js/ui/templates.js', document.baseURI).href);
  const input = $('replace-input'), inputClick = input.click;
  try {
    await MFC_PROJECT.createProject({ name: 'Replace on drop', width: 10, height: 10, unit: 'cm', dpi: 300 });
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    await MFC.importFiles([tiff('cells.tif', 40, 30)]); await MFC_TIFF.whenIdle(); await frame();
    let target = images()[0];
    const id = target.mfcId, source = reg[id].sourceId, centre = () => canvas.getObjects().find(o => o.mfcId === id).getCenterPoint();
    const unchanged = (count, step) => !ask() && images().length === count && reg[id].sourceId === source && canvas.getObjects().find(o => o.mfcId === id).mfcFileName === 'cells.tif' && steps() === step;

    // ---- the question ----
    let count = images().length, step = steps();
    dropAt(centre(), [tiff('new <b>x</b>.tif', 20, 20)]);
    await until(ask, 'the question');
    const dialog = ask().querySelector('[role="dialog"]'), replace = $('replace-ask-replace'), add = $('replace-ask-add'), cancel = $('replace-ask-cancel');
    assert('A file dropped on an image asks first: "Replace cells.tif with new <b>x</b>.tif?" (the names as text, not HTML)',
      $('replace-ask-title').textContent === 'Replace cells.tif with new <b>x</b>.tif?' && !ask().querySelector('b') && !!dialog && dialog.getAttribute('aria-modal') === 'true' &&
      dialog.getAttribute('aria-labelledby') === 'replace-ask-title', $('replace-ask-title').textContent);
    assert('…with Replace, Add as a new image and Cancel, each with a title', replace.textContent === 'Replace' && add.textContent === 'Add as a new image' && cancel.textContent === 'Cancel' &&
      [replace, add, cancel].every(b => b.title && b.type === 'button'));
    assert('…nothing changed while it asks', images().length === count && reg[id].sourceId === source && steps() === step);
    assert('…Replace has the keyboard focus', document.activeElement === replace, document.activeElement && (document.activeElement.id || document.activeElement.tagName));
    key('Tab');
    assert('…Tab moves on (round to Cancel)', document.activeElement === cancel);
    key('Tab');
    assert('…then Add as a new image', document.activeElement === add);
    key('Tab', { shiftKey: true });
    assert('…Shift+Tab moves back', document.activeElement === cancel);

    // ---- Esc and Cancel ----
    key('Escape'); await frame();
    assert('Esc closes it and changes nothing (same image, no new image, no History step)', unchanged(count, step));
    dropAt(centre(), [tiff('new.tif', 20, 20)]);
    await until(ask, 'the question again');
    $('replace-ask-cancel').click(); await frame();
    assert('Cancel changes nothing either', unchanged(count, step));

    // ---- Add as a new image ----
    dropAt(centre(), [tiff('added.tif', 20, 20)]);
    await until(ask, 'the question (add)');
    $('replace-ask-add').click();
    await until(() => images().length === count + 1, 'the new image');
    assert('Add as a new image imports the file beside it; the panel is left as it is', images().some(o => o.mfcFileName === 'added.tif') &&
      reg[id].sourceId === source && canvas.getObjects().find(o => o.mfcId === id).mfcFileName === 'cells.tif');
    const added = images().find(o => o.mfcFileName === 'added.tif');
    added.set({ left: centre().x + 400, top: centre().y + 400 }); added.setCoords(); // out of the way of the next drops

    // ---- Replace (Enter) ----
    count = images().length; step = steps();
    const box = target.getBoundingRect(true, true);
    dropAt(centre(), [tiff('new.tif', 20, 20)]);
    await until(ask, 'the question (replace)');
    assert('…it names the image under the drop', $('replace-ask-title').textContent === 'Replace cells.tif with new.tif?', $('replace-ask-title').textContent);
    key('Enter');
    await until(() => !ask() && document.querySelector('.replace-backdrop'), 'the channel settings dialog (same channel names, as before)');
    $('replace-fresh').click();
    await until(() => reg[id] && reg[id].sourceId !== source, 'the replacement');
    target = canvas.getObjects().find(o => o.mfcId === id);
    const after = target.getBoundingRect(true, true);
    assert('Enter (Replace) replaces it (after the channel settings dialog, as before): the panel shows new.tif in its place, no image added', !ask() && target.mfcFileName === 'new.tif' && images().length === count &&
      Math.abs(after.left - box.left) < 1 && Math.abs(after.top - box.top) < 1 && Math.abs(after.width - box.width) < 1);
    assert('…in one History step', steps() === step + 1, `${step} -> ${steps()}`);
    await MFC.undo(); await MFC_TIFF.whenIdle(); await frame();
    assert('…and Undo brings the old image back', reg[id].sourceId === source && canvas.getObjects().find(o => o.mfcId === id).mfcFileName === 'cells.tif' && steps() === step);

    // ---- Replace image… in the selection bar does not ask ----
    target = canvas.getObjects().find(o => o.mfcId === id);
    canvas.setActiveObject(target); canvas.fire('selection:created', { selected: [target] }); await frame();
    input.click = () => {}; // no system file chooser: the file is given below
    $('obj-replace-image').click();
    const dt = new DataTransfer(); dt.items.add(tiff('picked.tif', 20, 20)); input.files = dt.files;
    input.dispatchEvent(new Event('change'));
    await until(() => document.querySelector('.replace-backdrop'), 'the channel settings dialog');
    assert('Replace image… in the selection bar (a deliberate choice) does not ask (only the channel settings dialog, as before)', !ask());
    $('replace-fresh').click();
    await until(() => canvas.getObjects().find(o => o.mfcId === id).mfcFileName === 'picked.tif', 'Replace image…');
    assert('…and replaces the image', !ask() && reg[id].sourceId !== source);

    // ---- an empty frame fills without asking ----
    await TU.openBuiltIn('single-inset'); await frame();
    const empty = frames().length;
    dropAt(frames()[0].getCenterPoint(), [tiff('filled.tif', 40, 40)]);
    await until(() => frames().length < empty, 'filling the frame');
    assert('A file dropped on an empty frame (from a template) fills it at once, without asking', !ask() && images().some(o => o.mfcFileName === 'filled.tif'));
    return { checks };
  } finally {
    input.click = inputClick;
    if (ask()) { const c = $('replace-ask-cancel'); if (c) c.click(); }
    if (document.querySelector('.replace-backdrop')) { const f = $('replace-fresh'); if (f) f.click(); }
  }
}
