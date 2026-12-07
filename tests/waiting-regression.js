/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P6-T2: a "please wait" message for actions that take time. Imports, a project and a 3D view made slow on purpose
   (their decoding or rendering delayed) show, after half a second and not before, a spinner and "Opening slow.tif…"
   (the file's name as text), "Opening slow.fluoforge…" or "Making the 3D view of …"/"Drawing the 3D view…"; it goes
   away when the image is on the page, the project open or the view drawn. Quick actions show nothing. A failed
   import closes it; two waits at once show the latest and close with the last; the focus never moves. */
async function runWaitingRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const box = () => document.querySelector('.waiting-backdrop');
  const text = () => (box() ? box().querySelector('.waiting-msg').textContent : null);
  const canvas = MFC.getCanvas(), images = () => canvas.getObjects().filter(o => o.mfcType === 'mfcImage');
  const decodeFile = MFC_TIFF.decodeFile, selectPlane = MFC_TIFF.selectPlane, composite = MFC_TIFF.composite;
  /** Watches the waiting box from now: when it first appeared (ms) and its texts, until stopped. */
  const watch = () => {
    const start = performance.now(), seen = { at: null, texts: new Set() };
    const timer = setInterval(() => { if (box()) { if (seen.at == null) seen.at = performance.now() - start; seen.texts.add(text()); } }, 20);
    return { seen, stop: () => clearInterval(timer) };
  };
  const delayed = (fn, ms) => async (...args) => { await wait(ms); return fn(...args); };
  // A small 2-slice 16-bit stack (one channel) and a tiny PNG, made here.
  const tiff = (name, Z = 2) => {
    const W = 16, H = 12, header = `ImageJ=1.54p\nimages=${Z}\nslices=${Z}\nhyperstack=true\nspacing=1\nunit=micron\n`;
    const desc = new TextEncoder().encode(header + '\0'), tags = 10, ifdSize = 2 + tags * 12 + 4, planeBytes = W * H * 2;
    let size = 8 + desc.length;
    const layout = Array.from({ length: Z }, () => { const ifd = size; size += ifdSize; const data = size; size += planeBytes; return { ifd, data }; });
    const buf = new ArrayBuffer(size), dv = new DataView(buf), u8 = new Uint8Array(buf);
    u8.set([0x49, 0x49]); dv.setUint16(2, 42, true); dv.setUint32(4, layout[0].ifd, true); u8.set(desc, 8);
    layout.forEach(({ ifd, data }, z) => {
      let p = ifd; dv.setUint16(p, tags, true); p += 2;
      const tag = (id, type, count, value) => { dv.setUint16(p, id, true); dv.setUint16(p + 2, type, true); dv.setUint32(p + 4, count, true); if (type === 3 && count === 1) dv.setUint16(p + 8, value, true); else dv.setUint32(p + 8, value, true); p += 12; };
      tag(256, 4, 1, W); tag(257, 4, 1, H); tag(258, 3, 1, 16); tag(259, 3, 1, 1); tag(262, 3, 1, 1); tag(270, 2, desc.length, 8);
      tag(273, 4, 1, data); tag(277, 3, 1, 1); tag(278, 4, 1, H); tag(279, 4, 1, planeBytes);
      dv.setUint32(p, z + 1 < Z ? layout[z + 1].ifd : 0, true);
      for (let i = 0; i < W * H; i++) dv.setUint16(data + i * 2, (i * 37 + z * 500) % 4000, true);
    });
    return new File([buf], name, { type: 'image/tiff' });
  };
  try {
    await MFC_PROJECT.createProject({ name: 'Waiting', width: 10, height: 10, unit: 'cm', dpi: 300 });
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    const focus = document.activeElement;

    // ---- a quick import: nothing ----
    let w = watch(), count = images().length;
    await MFC.importFiles([tiff('quick.tif')]); await MFC_TIFF.whenIdle(); await wait(700);
    w.stop();
    assert('A quick import shows no waiting message (no flicker)', images().length === count + 1 && w.seen.at == null && !box());

    // ---- a slow import: after half a second, with its name, until the image is on the page ----
    MFC_TIFF.decodeFile = delayed(decodeFile, 1500);
    w = watch(); count = images().length;
    const importing = MFC.importFiles([tiff('slow <b>stack</b>.tif')]);
    await wait(300);
    assert('A slow import: nothing yet at 0.3 s', !box());
    await wait(500);
    assert('…after half a second: a spinner and "Opening slow <b>stack</b>.tif…", the name as text (not HTML)', !!box() && text() === 'Opening slow <b>stack</b>.tif…' &&
      !!box().querySelector('.spinner') && !box().querySelector('b'), text());
    assert('…announced (role="status")', !!box().querySelector('[role="status"]'));
    await importing; await frame();
    w.stop();
    assert('…gone when the image is on the page', !box() && images().length === count + 1 && w.seen.at >= 450 && w.seen.at < 900, JSON.stringify({ at: w.seen.at }));
    assert('…and the keyboard focus is back where it was (it blocks the page meanwhile, as the Saving dialog does)', document.activeElement === focus, document.activeElement && document.activeElement.outerHTML.slice(0, 80));
    MFC_TIFF.decodeFile = decodeFile;

    // ---- a failed import closes it ----
    MFC_TIFF.decodeFile = delayed(async () => { throw new Error('This file is damaged.'); }, 900);
    const report = MFC_ERRORS.report, reported = [];
    MFC_ERRORS.report = (e, o) => { reported.push(e.message); };
    await MFC.importFiles([tiff('broken.tif')]); await frame();
    MFC_ERRORS.report = report; MFC_TIFF.decodeFile = decodeFile;
    assert('A slow import that fails: the waiting message goes, the error is reported', !box() && reported.includes('This file is damaged.'), reported.join());

    // ---- two at once: the latest shown, closed with the last ----
    let release1, release2;
    const one = MFC_UI.whileWaiting('Opening a.tif…', new Promise(r => { release1 = r; }));
    await wait(600);
    const two = MFC_UI.whileWaiting('Opening b.tif…', new Promise(r => { release2 = r; }));
    await frame();
    assert('Two actions at once: the latest is shown', text() === 'Opening b.tif…');
    release2(); await two; await frame();
    assert('…the first one still running: it is shown again', text() === 'Opening a.tif…');
    release1(); await one; await frame();
    assert('…closed with the last', !box());

    // ---- a slow project ----
    const next = MFC_PROJECT.prepareSave(true, 'slow'), archive = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
    const loadAsync = JSZip.loadAsync; // reading the project file, made slow
    JSZip.loadAsync = delayed(loadAsync.bind(JSZip), 1200);
    w = watch();
    try { await MFC_PROJECT.loadProject(new File([archive], 'slow.fluoforge')); await frame(); } finally { JSZip.loadAsync = loadAsync; }
    w.stop();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    assert('Opening a slow project: "Opening slow.fluoforge…" after half a second, gone once it is open', w.seen.texts.has('Opening slow.fluoforge…') && w.seen.at >= 450 && !box() &&
      images().length >= 2, JSON.stringify({ at: w.seen.at, texts: [...w.seen.texts] }));
    w = watch();
    await MFC_PROJECT.loadProject(new File([archive], 'quick.fluoforge')); await frame(); await wait(600);
    w.stop();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    assert('…a quick one shows nothing (it used to flash "Loading project…")', w.seen.at == null && !document.querySelector('.saving-modal'));

    // ---- the 3D view: adding it and its exact render after turning ----
    const V3 = await import(new URL('js/image/view3d.js', document.baseURI).href);
    const NAV = await import(new URL('js/image/view3d-navigate.js', document.baseURI).href);
    const stack = images().find(o => MFC.getRegistry()[o.mfcId].rawImage.stack);
    canvas.discardActiveObject(); canvas.setActiveObject(stack); MFC.refreshChannelPanel();
    MFC_TIFF.selectPlane = delayed(selectPlane, 1200);
    w = watch();
    const view = await V3.addView3D(stack); await MFC_TIFF.whenIdle(); await frame();
    w.stop(); MFC_TIFF.selectPlane = selectPlane;
    assert('Adding a 3D view of a slow stack: "Making the 3D view of …" after half a second, gone once it is there', !!view && [...w.seen.texts].some(t => /^Making the 3D view of /.test(t)) &&
      w.seen.at >= 450 && !box(), JSON.stringify({ at: w.seen.at, texts: [...w.seen.texts] }));
    canvas.setActiveObject(view); MFC.refreshChannelPanel();
    await NAV.startNavigation(view);
    MFC_TIFF.composite = delayed(composite, 1200);
    w = watch();
    NAV.presetView('top'); // the view moves
    NAV.finishNavigation();
    await wait(1600); await MFC_TIFF.whenIdle(); await frame();
    w.stop(); MFC_TIFF.composite = composite;
    assert('After turning it, its exact render: "Drawing the 3D view…" after half a second, gone once drawn', w.seen.texts.has('Drawing the 3D view…') && w.seen.at >= 450 && !box(),
      JSON.stringify({ at: w.seen.at, texts: [...w.seen.texts] }));
    return { checks };
  } finally {
    MFC_TIFF.decodeFile = decodeFile; MFC_TIFF.selectPlane = selectPlane; MFC_TIFF.composite = composite;
    const NAV = await import(new URL('js/image/view3d-navigate.js', document.baseURI).href);
    if (NAV.isNavigating()) NAV.finishNavigation({ keep: false });
  }
}
