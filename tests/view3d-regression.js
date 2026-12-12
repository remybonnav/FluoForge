/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* PI-T15: a 3D view from a Z stack, turned, zoomed and panned freely. On a 2-channel, 6-slice 16-bit hyperstack
   (0.5 µm/px, Z step 2 µm), 2100 px wide so its on-screen preview is smaller than its exports:
   - "Add 3D view" makes a linked panel next to the stack, in one History step: a black frame the stack's size,
     the stack turned 30° and tilted 20°, zoomed to fit;
   - navigation: the cube badge (or "Turn, zoom and pan") puts a live WebGL viewer over the panel; drag turns,
     the wheel zooms, right-drag pans, keys too; none of it moves the panel, zooms the page or reaches the figure's
     shortcuts; Esc (or a click outside) keeps the new view in one History step; the viewer's picture matches the
     exact render to rounding (in a browser without WebGL2, such as Firefox on the CI's machines, that viewer is the
     processor's, compared without averaging); without WebGL2 the processor draws the viewer (a message says so
     once): it turns, sharpens when it stops, its picture without averaging is the exact render's, byte for byte
     (in the workers and without them), and Esc keeps the view, which the panel then shows exactly;
   - acceptance: the front view renders the maximum projection (the same exported pixels); other views are
     reproducible (the same bytes after other views, after save and reopen, with or without workers); exports
     are rendered from source data (equal to an independent render of the raw planes, not the smaller preview);
   - the section: turn, tilt, roll, zoom, the views (front, top, side, reset, fit), the view's size; scale bars
     follow the zoom; depth to scale from the Z step and pixel size (and warnings when not); blending re-rendered
     from the display range; undo; the comparison link;
   - the figure report (JSON, Methods, Markdown, CSV), Image info and the figure check say how the view was made;
   - the controls: titles, keyboard; series and Replace image refuse a 3D view. */
async function runView3DRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas(), $ = id => document.getElementById(id);
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const idle = async () => { await MFC_TIFF.whenIdle(); await frame(); await MFC_TIFF.whenIdle(); };
  const V = await import(new URL('js/image/volume-model.js', document.baseURI).href);
  const V3 = await import(new URL('js/image/view3d.js', document.baseURI).href);
  const NAV = await import(new URL('js/image/view3d-navigate.js', document.baseURI).href);
  const GL = await import(new URL('js/image/volume-gl.js', document.baseURI).href);
  const CPU = await import(new URL('js/image/volume-cpu.js', document.baseURI).href);
  const REPORT = await import(new URL('js/ui/figure-report.js', document.baseURI).href);
  const INFO = await import(new URL('js/ui/image-info.js', document.baseURI).href);
  const PANELS = await import(new URL('js/ui/export-panels.js', document.baseURI).href);
  const SERIES = await import(new URL('js/image/series.js', document.baseURI).href);
  const CHECK = await import(new URL('js/ui/figure-check.js', document.baseURI).href);
  const SB = await import(new URL('js/tools/scalebar.js', document.baseURI).href);
  window.focus();
  const toasts = [], errors = [];
  const toast = MFC_UI.toast, report = MFC_ERRORS.report;
  MFC_UI.toast = m => { toasts.push(m); toast(m); };
  MFC_ERRORS.report = (e, o) => { errors.push((o && o.title ? o.title + ': ' : '') + e.message); report(e, o); };

  // ---- the stack: a ring (channel 1) and a bar that moves with Z (channel 2) ----
  const W = 2100, H = 60, C = 2, Z = 6;
  const tiff = (() => {
    const pages = [];
    for (let z = 0; z < Z; z++) for (let c = 0; c < C; c++) {
      const p = new Uint16Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const dx = (x % 300) - 150, dy = y - 30, r = Math.sqrt(dx * dx + dy * dy);
        p[y * W + x] = c === 0 ? (Math.abs(r - 12 - z) < 2 ? 3000 + 50 * z : 100 + ((x * 7 + y * 3 + z) % 13)) : ((x % 300) > 40 + z * 30 && (x % 300) < 60 + z * 30 && y > 15 && y < 45 ? 3500 : 50);
      }
      pages.push(p);
    }
    const header = `ImageJ=1.54p\nimages=${C * Z}\nchannels=${C}\nslices=${Z}\nhyperstack=true\nmode=composite\nspacing=2\nunit=micron\nmin=0\nmax=4000\n`;
    const desc = new TextEncoder().encode(header + '\0'), tags = 11, ifdSize = 2 + tags * 12 + 4, planeBytes = W * H * 2;
    let size = 8 + desc.length; const rational = size; size += 8;
    const layout = pages.map(() => { const ifd = size; size += ifdSize; const data = size; size += planeBytes; return { ifd, data }; });
    const buf = new ArrayBuffer(size), dv = new DataView(buf), u8 = new Uint8Array(buf);
    u8.set([0x49, 0x49]); dv.setUint16(2, 42, true); dv.setUint32(4, layout[0].ifd, true); u8.set(desc, 8);
    dv.setUint32(rational, 2, true); dv.setUint32(rational + 4, 1, true); // 2 px per µm
    pages.forEach((page, i) => {
      const { ifd, data } = layout[i]; let p = ifd; dv.setUint16(p, tags, true); p += 2;
      const tag = (id, type, count, value) => { dv.setUint16(p, id, true); dv.setUint16(p + 2, type, true); dv.setUint32(p + 4, count, true); if (type === 3 && count === 1) dv.setUint16(p + 8, value, true); else dv.setUint32(p + 8, value, true); p += 12; };
      tag(256, 4, 1, W); tag(257, 4, 1, H); tag(258, 3, 1, 16); tag(259, 3, 1, 1); tag(262, 3, 1, 1); tag(270, 2, desc.length, 8);
      tag(273, 4, 1, data); tag(277, 3, 1, 1); tag(278, 4, 1, H); tag(279, 4, 1, planeBytes); tag(282, 5, 1, rational);
      dv.setUint32(p, i + 1 < pages.length ? layout[i + 1].ifd : 0, true);
      new Uint8Array(buf, data, planeBytes).set(new Uint8Array(page.buffer));
    });
    return new File([buf], 'rings.tif', { type: 'image/tiff' });
  })();

  const views = () => canvas.getObjects().filter(o => o.mfcType === 'mfcImage');
  const view3d = () => views()[1], raw = () => MFC.getRegistry()[view3d().mfcId].rawImage, info = () => raw().view3dInfo;
  const select = img => { canvas.setActiveObject(img); MFC.refreshChannelPanel(); };
  const typed = async (id, value) => { $(id).value = String(value); $(id).dispatchEvent(new Event('change')); await idle(); };
  const equal = (a, b) => a.length === b.length && Array.prototype.every.call(a, (v, i) => v === b[i]);
  const pixelsOf = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  const close = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

  try {
    await MFC_PROJECT.createProject({ name: '3d', width: 4500, height: 600, unit: 'px', dpi: 300 });
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    await MFC.importFiles([tiff]); await idle();
    const stackPanel = views()[0], stackEntry = MFC.getRegistry()[stackPanel.mfcId];
    // One page pixel per source pixel (its preview is smaller: 1 / workingScale page px per preview px).
    stackPanel.set({ originX: 'left', originY: 'top', left: 20, top: 20, scaleX: 1 / stackEntry.workingScale, scaleY: 1 / stackEntry.workingScale }); stackPanel.setCoords();
    select(stackPanel); MFC.pushHistory();
    assert('Setting up: a 2-channel, 6-slice 16-bit stack, 0.5 µm/px, Z step 2 µm, shown as a maximum projection, previewed smaller than it is',
      stackEntry.rawImage.stack.sizeZ === Z && stackEntry.rawImage.zMode === 'max' && stackEntry.rawImage.voxelSizeUm === 0.5 && stackEntry.workingScale < 1);

    // ---- the button and the panel ----
    const add = $('ch-add-view3d');
    assert('A Z stack shows "Add 3D view", with a title saying what it makes', !add.classList.contains('hidden') && /turn, zoom and pan/.test(add.title) && /depth to scale/.test(add.title) && add.tabIndex >= 0);
    const steps = MFC.getHistory().index;
    add.click();
    for (let i = 0; i < 100 && views().length < 2; i++) await frame();
    await idle();
    assert('"Add 3D view" adds one panel, a view of the same file, in one History step', !!view3d() && MFC.getHistory().index === steps + 1 && !errors.length &&
      MFC.getRegistry()[view3d().mfcId].sourceId === stackEntry.sourceId, errors.join(' | '));
    assert('…to the right of the stack, at the same print scale, selected, linked to it in a comparison group',
      view3d().left > stackPanel.left + stackPanel.getScaledWidth() && Math.abs(view3d().top - stackPanel.top) < 0.5 && Math.abs(view3d().scaleX * MFC.getRegistry()[view3d().mfcId].workingScale - 1) < 1e-9 &&
      canvas.getActiveObject() === view3d() && Number.isInteger(view3d().mfcCompareGroup) && view3d().mfcCompareGroup === stackPanel.mfcCompareGroup);
    const fit = (rotation, spacing = 4) => V.fitZoom({ width: W, height: H, sizeZ: Z, spacing }, rotation, [W, H]);
    assert('By default: maximum intensity, a frame the stack\'s size, turned 30° and tilted 20°, zoomed to fit, depth to scale (2 µm ÷ 0.5 µm = 4 px per slice)',
      info().mode === 'max' && raw().width === W && raw().height === H && close(info().turn, 30) && close(info().tilt, 20) && close(info().roll, 0) && info().fitted &&
      info().zoom === fit(info().rotation) && info().toScale && info().spacing === 4, JSON.stringify(info()));
    assert('A toast says so and points to the cube badge', /turned 30°, tilted 20°/.test(toasts.at(-1)) && /cube badge/.test(toasts.at(-1)), toasts.at(-1));
    assert('The 3D view section shows its settings and depth; the Z display controls are not shown for it',
      !$('channel-view3d').classList.contains('hidden') && $('ch-view3d-mode').value === 'max' && $('ch-view3d-turn').value === '30' && $('ch-view3d-tilt').value === '20' &&
      $('ch-view3d-roll').value === '0' && $('ch-view3d-width').value === String(W) && $('ch-view3d-height').value === String(H) &&
      /Depth to scale: 4 px per slice/.test($('ch-view3d-info').textContent) && $('channel-stack').classList.contains('hidden') && $('ch-view3d-opacity-row').classList.contains('hidden'),
      $('ch-view3d-info').textContent);
    canvas.requestRenderAll(); await frame();
    const badges = [...document.querySelectorAll('.view3d-badge')];
    assert('The 3D view (and only it) has a cube badge over its top-left corner, with a title, outside the figure', badges.length === 1 && badges[0].dataset.id === view3d().mfcId &&
      /Turn, zoom and pan this 3D view/.test(badges[0].title) && !canvas.upperCanvasEl.contains(badges[0]));

    // ---- navigation ----
    // A browser without WebGL2 (Firefox on the CI's machines) navigates with the processor's viewer: without averaging
    // there (its limits raised until the picture below is taken), so that picture is compared at the stack's resolution.
    const gpu = GL.webgl2Available(), cpuLimits = { ...CPU.CPU_VIEWER };
    if (!gpu) Object.assign(CPU.CPU_VIEWER, { maxSide: 4096, voxels: 1e9, largest: 4096 });
    const page0 = { zoom: MFC.getZoomLevel(), left: view3d().left, top: view3d().top, scale: view3d().scaleX }, before = { rotation: info().rotation, zoom: info().zoom }, navSteps = MFC.getHistory().index;
    badges[0].click();
    for (let i = 0; i < 100 && !document.querySelector('.view3d-nav'); i++) await frame();
    await frame();
    const nav = document.querySelector('.view3d-nav'), el = document.querySelector('.view3d-nav-canvas'), bar = document.querySelector('.view3d-nav-bar');
    assert('The badge starts navigation: a viewer over the panel, focused, with a toolbar (Reset, Front, Top, Side, Done); the badge and the panel\'s handles are hidden',
      NAV.isNavigating(view3d()) && nav && el && document.activeElement === el && [...bar.querySelectorAll('button')].map(b => b.textContent).join() === 'Reset,Front,Top,Side,Done' &&
      [...bar.querySelectorAll('button')].every(b => b.title) && !document.querySelector('.view3d-badge') && view3d().hasControls === false && $('ch-view3d-navigate').getAttribute('aria-pressed') === 'true');
    const r = nav.getBoundingClientRect(), canvasRect = canvas.upperCanvasEl.getBoundingClientRect(), k = canvasRect.width / canvas.getWidth();
    const vpt = canvas.viewportTransform, box = view3d().getBoundingRect(true, true);
    const expectLeft = canvasRect.left + (box.left * vpt[0] + vpt[4]) * k, expectWidth = box.width * vpt[0] * k, expectHeight = box.height * vpt[3] * k;
    assert('…covering the panel exactly on screen', Math.abs(r.left - expectLeft) < 1.5 && Math.abs(r.width - expectWidth) < 1.5 && Math.abs(r.height - expectHeight) < 1.5,
      `${r.left},${r.width},${r.height} vs ${expectLeft},${expectWidth},${expectHeight}`);
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const pointer = (type, x, y, extra = {}) => el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 7, bubbles: true, cancelable: true, ...extra }));
    pointer('pointerdown', cx, cy); for (let i = 1; i <= 5; i++) pointer('pointermove', cx + i * 4, cy + i); pointer('pointerup', cx + 20, cy + 5);
    await frame(); await frame();
    const turned = NAV.navigationCamera();
    assert('Dragging turns the view (the section\'s angles follow); the panel does not move', !equal(turned.rotation, before.rotation) && view3d().left === page0.left && view3d().top === page0.top &&
      $('ch-view3d-turn').value !== '30');
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: -200, clientX: cx, clientY: cy, bubbles: true, cancelable: true }));
    await frame();
    assert('The wheel zooms the view, not the page', NAV.navigationCamera().zoom > turned.zoom * 1.3 && MFC.getZoomLevel() === page0.zoom && view3d().scaleX === page0.scale);
    const panBefore = NAV.navigationCamera().pan;
    pointer('pointerdown', cx, cy, { button: 2 }); pointer('pointermove', cx + 30, cy, { button: 2 }); pointer('pointerup', cx + 30, cy, { button: 2 });
    await frame();
    assert('Right-drag pans the view', NAV.navigationCamera().pan[0] > panBefore[0] && close(NAV.navigationCamera().pan[1], panBefore[1], 1e-6));
    const turnedAgain = NAV.navigationCamera().rotation;
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    await frame();
    assert('Keys over the viewer move the view and never reach the figure\'s shortcuts (Delete leaves the panel; an arrow turns, it does not nudge)',
      views().length === 2 && view3d().left === page0.left && MFC.getHistory().index === navSteps && !equal(NAV.navigationCamera().rotation, turnedAgain));
    // The viewer's picture of the whole frame against the exact render of the same camera (on the CPU, from the raw planes).
    const live = NAV.navigationCamera(), picture = await NAV.navigationPicture(W, H);
    Object.assign(CPU.CPU_VIEWER, cpuLimits);
    const exactRaw = { ...raw(), channels: raw().channels.map(c => ({ ...c })), view3d: { ...raw().view3d, rotation: live.rotation, zoom: live.zoom, pan: live.pan } };
    await MFC_TIFF.ensureView3D(exactRaw);
    const exact = pixelsOf(await MFC_TIFF.composite(exactRaw, 1));
    let sum = 0, big = 0;
    for (let i = 0; i < exact.length; i += 4) for (let c = 0; c < 3; c++) { const d = Math.abs(exact[i + c] - picture[i + c]); sum += d; if (d > 24) big++; }
    const mean = sum / (exact.length * 0.75), share = big / (exact.length * 0.75);
    assert('The viewer\'s picture is the exact render to rounding: the same camera, sampling and colours (mean difference under 1 level of 255, under 0.5 % of values off by more than 24)' +
      (gpu ? '' : ' (no WebGL2 in this browser: the processor\'s viewer)'), mean < 1 && share < 0.005, `mean ${mean.toFixed(3)}, ${(share * 100).toFixed(3)} % off`);
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await idle();
    const kept = info();
    assert('Esc keeps the new view, in one History step; the viewer goes, the badge and handles come back',
      !NAV.isNavigating() && !document.querySelector('.view3d-nav') && MFC.getHistory().index === navSteps + 1 && equal(kept.rotation, live.rotation) && kept.zoom === live.zoom &&
      equal(kept.pan, live.pan) && !kept.fitted && view3d().hasControls !== false && document.querySelectorAll('.view3d-badge').length === 1);
    assert('…and the panel shows the exact render of it (from the raw planes)', equal(raw().channels[0].data, exactRaw.channels[0].data) && equal(raw().channels[1].data, exactRaw.channels[1].data));
    await MFC.undo(); await idle();
    assert('Undo brings back the first view', equal(info().rotation, before.rotation) && info().zoom === before.zoom);
    await MFC.redo(); await idle();
    assert('…and redo the turned one', equal(info().rotation, live.rotation));
    select(view3d());
    $('ch-view3d-navigate').click();
    for (let i = 0; i < 100 && !document.querySelector('.view3d-nav'); i++) await frame();
    const navigateButton = NAV.isNavigating(view3d());
    document.querySelector('.view3d-nav-bar button:nth-child(2)').click(); // Front
    await frame();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 2, clientY: 2 }));
    await idle();
    assert('"Turn, zoom and pan" in the section starts navigation too (a keyboard path); the toolbar\'s Front view; a click outside the panel finishes',
      navigateButton && !NAV.isNavigating() && equal(V.matrixOf(info().rotation), [1, 0, 0, 0, 1, 0, 0, 0, 1]) && info().zoom === 1 && info().fitted);

    // ---- acceptance: the front view is the maximum projection ----
    const merges = async () => {
      const zip = await JSZip.loadAsync((await PANELS.buildPanelsZip()).blob), out = [];
      for (const name of Object.keys(zip.files).filter(n => /_merge\.png$/.test(n)).sort()) {
        const bmp = await createImageBitmap(await zip.file(name).async('blob')), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
        const g = c.getContext('2d'); g.drawImage(bmp, 0, 0); out.push({ name, width: c.width, height: c.height, data: g.getImageData(0, 0, c.width, c.height).data });
      }
      return out;
    };
    let m = await merges();
    assert('The front view exports exactly the maximum projection: the same pixels as the stack panel (Export panels, at source resolution)',
      m.length === 2 && m[0].width === W && m[1].width === W && equal(m[0].data, m[1].data), m.map(x => `${x.name} ${x.width}×${x.height}`).join(', '));

    // ---- acceptance: other views reproducible, exports from source data ----
    select(view3d());
    await typed('ch-view3d-turn', 25); await typed('ch-view3d-tilt', -15); await typed('ch-view3d-roll', 5); await typed('ch-view3d-zoom', 90);
    assert('Turn, tilt, roll and zoom typed in the section set the view', close(info().turn, 25, 1e-6) && close(info().tilt, -15, 1e-6) && close(info().roll, 5, 1e-6) && info().zoom === 0.9);
    const stackPlanes = await Promise.all(raw().channels.map((ch, c) => stackEntry.rawImage.stack.planesAt(c, 0))); // decoded when needed (P4-T5)
    const settings = { rotation: info().rotation, zoom: 0.9, pan: info().pan, frame: [W, H], spacing: 4 };
    const independent = { ...raw(), view3d: undefined, stack: undefined, channels: raw().channels.map((ch, c) => ({ ...ch, data: V.renderView(stackPlanes[c], W, H, settings) })) };
    const expected = pixelsOf(await MFC_TIFF.composite(independent, 1));
    m = await merges();
    assert(`The view exports at full resolution (${W} × ${H} px, not its ${view3d().width} px preview), exactly an independent render of the raw planes`,
      m.length === 2 && m.every(x => x.width === W && x.height === H) && view3d().width < W && raw().channels.every((ch, c) => equal(ch.data, independent.channels[c].data)) &&
      equal(pixelsOf(await MFC_TIFF.composite(raw(), 1)), expected) && m.some(x => equal(x.data, expected)));
    const page = async () => { const out = await MFC_EXPORT.buildTIFF({ page: 0 }), buf = await out.blob.arrayBuffer(), ifds = UTIF.decode(buf); UTIF.decodeImage(buf, ifds[0]); return { rgba: UTIF.toRGBA8(ifds[0]), width: ifds[0].width, bytes: new Uint8Array(buf) }; };
    const region = (p, left, top, w, h) => { const out = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) out.set(p.rgba.subarray(((top + y) * p.width + left) * 4, ((top + y) * p.width + left + w) * 4), y * w * 4); return out; };
    // The page export of the view's pixels alone: its spatial helpers (P6-T8, on for a new view) are lines drawn over them, checked in view3d-helpers-regression.
    V3.setView3DHelpers({ box: { show: false }, axes: { show: false }, grid: { show: false } }, [view3d()]); await idle();
    view3d().set({ left: Math.round(view3d().left), top: Math.round(view3d().top), scaleX: raw().width / view3d().width, scaleY: raw().height / view3d().height }); view3d().setCoords(); MFC.pushHistory();
    const tiffA = await page();
    assert('…and so is the TIFF page export, pixel for pixel where the panel is', equal(region(tiffA, view3d().left, view3d().top, W, H), Uint8Array.from(expected)));
    const rotationA = info().rotation;
    select(view3d()); await typed('ch-view3d-turn', 70); select(view3d()); await typed('ch-view3d-tilt', 40);
    await MFC.undo(); await idle(); await MFC.undo(); await idle();
    assert('The same view gives the same bytes again, after other views', equal(info().rotation, rotationA) && equal((await page()).bytes, tiffA.bytes));
    MFC_TIFF.useWorker = false;
    try {
      raw().stack.views3d.clear();
      select(view3d()); await typed('ch-view3d-zoom', 91); await typed('ch-view3d-zoom', 90);
      assert('…and without the compositing workers (main thread), the same bytes', equal((await page()).bytes, tiffA.bytes));
    } finally { MFC_TIFF.useWorker = true; }

    // ---- views, size, scale bars ----
    select(view3d());
    $('ch-view3d-side').click(); await idle();
    assert('The Side view: turned 90°, the whole stack fitted', equal(V.matrixOf(info().rotation), [0, 0, 1, 0, 1, 0, -1, 0, 0]) && info().fitted && info().zoom === fit(info().rotation));
    $('ch-view3d-top').click(); await idle();
    assert('The Top view: tilted 90°', equal(V.matrixOf(info().rotation), [1, 0, 0, 0, 0, -1, 0, 1, 0]) && $('ch-view3d-tilt').value === '90');
    $('ch-view3d-reset').click(); await idle();
    assert('Reset: turned 30°, tilted 20°, fitted', close(info().turn, 30) && close(info().tilt, 20) && info().fitted);
    const entry3 = MFC.getRegistry()[view3d().mfcId];
    await typed('ch-view3d-zoom', 100);
    const at1 = SB.computeScaleBarPxLength(view3d(), entry3, 10);
    await typed('ch-view3d-zoom', 200);
    assert('Scale bars follow the zoom: 10 µm is twice as long at 200 % as at 100 %', close(SB.computeScaleBarPxLength(view3d(), entry3, 10), 2 * at1, 1e-9) && at1 > 0);
    const centre = view3d().getCenterPoint();
    await typed('ch-view3d-height', 120);
    assert('The view\'s size: a taller frame makes a taller panel, centred where it was', raw().height === 120 && raw().width === W && info().frame[1] === 120 &&
      Math.abs(view3d().getCenterPoint().x - centre.x) < 1e-6 && Math.abs(view3d().getCenterPoint().y - centre.y) < 1e-6 && Math.abs(view3d().getScaledHeight() / view3d().getScaledWidth() - 120 / W) < 0.01);
    await typed('ch-view3d-height', H);

    // ---- depth to scale ----
    select(view3d());
    $('ch-view3d-fit').click(); await idle();
    $('ch-zstep').value = '3'; $('ch-zstep').dispatchEvent(new Event('change')); await idle();
    assert('A Z step of 3 µm typed on the view: 6 px per slice, and a fitted view fits again', info().spacing === 6 && view3d().mfcZStepUm === 3 && info().zoom === fit(info().rotation, 6));
    await MFC.undo(); await idle();
    assert('Undo brings back the 2 µm Z step', info().spacing === 4 && view3d().mfcZStepUm === undefined);
    select(view3d());
    $('ch-pixelsize').value = ''; $('ch-pixelsize').dispatchEvent(new Event('change')); await idle();
    assert('Without a pixel size the depth is not to scale (1 px per slice), and the section says so', !info().toScale && info().spacing === 1 && /Depth not to scale/.test($('ch-view3d-info').textContent), $('ch-view3d-info').textContent);
    assert('…the figure check warns about it', CHECK.checkFigure().some(f => f.rule === 'view3d-depth' && f.objects.includes(view3d().mfcId) && /not to scale/.test(f.message)));
    assert('…and Image info too', /Not to scale/.test(Object.fromEntries(INFO.imageInfoRows(raw(), view3d()))['3D depth']));
    await MFC.undo(); await idle();
    assert('Undo brings the pixel size and the depth back', info().toScale && raw().voxelSizeUm === 0.5);

    // ---- blending, the link ----
    select(view3d());
    $('ch-view3d-mode').value = 'blend'; $('ch-view3d-mode').dispatchEvent(new Event('change')); await idle();
    const blended = raw().channels[0].data;
    assert('Blending gives float planes, and shows its opacity control', blended instanceof Float32Array && info().mode === 'blend' && !$('ch-view3d-opacity-row').classList.contains('hidden'));
    const row = document.querySelector('#channel-list .channel-row'), maxField = row.querySelector('.ch-max-val');
    maxField.value = '2000'; maxField.dispatchEvent(new Event('change')); await idle();
    assert('Blending follows the display range: a new max renders the view again', raw().channels[0].data !== blended && raw().channels[0].max === 2000);
    assert('The range edit reaches the stack panel too (comparison group)', MFC.getRegistry()[stackPanel.mfcId].rawImage.channels[0].max === 2000);

    // ---- report, Image info, figure check ----
    const rep = REPORT.buildReport(), item = rep.panels.find(p => p.projection && p.projection.mode === '3d'), pr = item && item.projection;
    assert('Figure report (JSON): rendering, turn, tilt, roll, zoom, pan, size, opacity, slices, Z step, pixel size and depth scale; the source is the stack',
      pr && pr.rendering === 'blending' && pr.projection === 'orthographic' && pr.turnDeg === 30 && pr.tiltDeg === 20 && pr.rollDeg === 0 && pr.zoomFitted && pr.viewWidth === W && pr.viewHeight === H &&
      pr.opacity === 0.5 && pr.firstSlice === 1 && pr.lastSlice === Z && pr.zStepUm === 2 && pr.pixelSizeUm === 0.5 && pr.depthPxPerSlice === 4 && pr.depthToScale === true &&
      pr.viewPixelSizeUm === Math.round(0.5 / info().zoom * 1e6) / 1e6 && item.source.width === W && item.source.height === H && item.source.sizeZ === Z, JSON.stringify(pr));
    const methods = REPORT.methodsParagraph(rep);
    assert('Figure report (Methods): the panel is a 3D view, and how 3D views were rendered', /as a 3D view \(blending, opacity 50 %\) of Z slices 1–6, turned 30°, tilted 20°, zoom [\d.]+ %, depth to scale \(4 px per slice\)/.test(methods) &&
      /orthographic projection, each line of sight sampled where it crosses the planes of voxel centres with bilinear interpolation/.test(methods) && /turned about the vertical axis, then tilted/.test(methods), methods);
    const md = REPORT.toMarkdown(rep), csv = REPORT.toCSV(rep).trim().split('\r\n');
    assert('Figure report (Markdown and CSV): the view\'s settings', /\| Z \/ T \| 3D view \(blending/.test(md) &&
      csv[0].endsWith(',view_rendering,view_turn_deg,view_tilt_deg,view_roll_deg,view_zoom,view_pan_x_px,view_pan_y_px,view_opacity,view_depth_px_per_slice,view_depth_to_scale') &&
      csv.slice(1).some(l => /,blending,30,20,0,[\d.]+,0,0,0\.5,4,true$/.test(l)), csv[0]);
    const rows = Object.fromEntries(INFO.imageInfoRows(raw(), view3d()));
    assert('Image info: the stack\'s own size, the 3D view and its depth', rows.Dimensions === `${W} × ${H} px` && /^Blending \(opacity 50 %\), turned 30°, tilted 20°, zoom [\d.]+ % \(fitted\)/.test(rows['3D view']) &&
      /To scale: 4 px per slice/.test(rows['3D depth']), JSON.stringify(rows));
    const ctxView = CHECK.buildCheckContext().images.find(i => i.id === view3d().mfcId);
    assert('Figure check: the view is known to be seen at an angle (for the note on its scale bars)', ctxView.view3d.turned === true && close(ctxView.view3d.turn, 30));

    // ---- save and reopen: the same bytes ----
    $('ch-view3d-mode').value = 'max'; $('ch-view3d-mode').dispatchEvent(new Event('change')); await idle();
    select(view3d()); await typed('ch-view3d-turn', 25); await typed('ch-view3d-zoom', 90);
    const saved0 = await page(), state = MFC_PROJECT.captureState();
    const saved = state.objects.find(o => o.mfcId === view3d().mfcId).display.view3d;
    assert('Saved (schema 11 or later) with the view\'s settings: rotation (a quaternion), zoom, pan, size, opacity, time frame',
      state.schema >= 11 && saved.mode === 'max' && equal(saved.rotation, info().rotation) && saved.zoom === 0.9 && equal(saved.pan, [0, 0]) && equal(saved.frame, [W, H]) && saved.opacity === 0.5 && saved.tIndex === 0, JSON.stringify(saved));
    const next = MFC_PROJECT.prepareSave(true, '3d'), archive = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
    await MFC_PROJECT.loadProject(new File([archive], '3d.fluoforge')); await idle();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    assert('Reopened: the 3D view, rendered again from the raw planes, exports the same bytes', view3d() && close(info().turn, 25, 1e-6) && info().zoom === 0.9 && equal((await page()).bytes, saved0.bytes));

    // ---- without WebGL2: the processor draws the viewer ----
    const getContext = HTMLCanvasElement.prototype.getContext, limits = { ...CPU.CPU_VIEWER };
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return type === 'webgl2' ? null : getContext.call(this, type, ...rest); };
    try {
      select(view3d());
      const cpuSteps = MFC.getHistory().index, cpuBefore = info().rotation;
      const started = await NAV.startNavigation(view3d());
      await idle(); await idle();
      const cpuEl = document.querySelector('.view3d-nav-canvas'), shown = () => getContext.call(cpuEl, '2d').getImageData(0, 0, cpuEl.width, cpuEl.height).data;
      const lit = data => { let n = 0; for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] > 0) n++; return n; };
      const r2 = document.querySelector('.view3d-nav').getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
      // The message comes once a page: at the first navigation when the browser itself has no WebGL2.
      const told = toasts.filter(t => /no WebGL2/.test(t));
      assert('Without WebGL2 navigation still starts: the processor draws the viewer (a 2D canvas), a message says so (once), and the viewer\'s title too',
        started === true && NAV.isNavigating(view3d()) && cpuEl && !!getContext.call(cpuEl, '2d') && told.length === 1 && /drawn by the processor/.test(told[0]) &&
        /drawn by the processor/.test(cpuEl.title), told.join(' | '));
      assert('…sharp once it stops: the panel\'s size on screen (at most 1024 px across), showing the stack', Math.abs(cpuEl.width - Math.min(1024, r2.width * dpr)) <= 2 && lit(shown()) > cpuEl.width * cpuEl.height * 0.05,
        `${cpuEl.width}×${cpuEl.height} for ${r2.width}×${r2.height}, ${lit(shown())} lit`);
      const sharp = shown().slice(), cx2 = r2.left + r2.width / 2, cy2 = r2.top + r2.height / 2;
      const cpuPointer = (type, x, y) => cpuEl.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 9, bubbles: true, cancelable: true }));
      cpuPointer('pointerdown', cx2, cy2); for (let i = 1; i <= 5; i++) { cpuPointer('pointermove', cx2 + i * 6, cy2 + i * 2); await frame(); } cpuPointer('pointerup', cx2 + 30, cy2 + 10);
      await new Promise(r => setTimeout(r, 400)); await idle(); await idle();
      assert('Dragging turns it, and it draws the turned view', !equal(NAV.navigationCamera().rotation, cpuBefore) && $('ch-view3d-turn').value !== '25' && !equal(shown(), sharp) && lit(shown()) > 0);
      // On a slow processor a picture is still being drawn when the next move comes: the section follows the turn anyway
      // (the check that failed on the CI's Firefox, where the first picture was still being drawn during the drag).
      const render = CPU.CpuVolumeViewer.prototype.render;
      let release = null;
      CPU.CpuVolumeViewer.prototype.render = function (...args) { return new Promise(resolve => { release = () => resolve(render.apply(this, args)); }); };
      try {
        cpuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
        for (let i = 0; i < 20 && !release; i++) await frame(); // the processor is now busy with that picture
        const held = $('ch-view3d-turn').value;
        cpuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
        await frame(); await frame();
        assert('While the processor is still drawing, a turn shows at once in the 3D view section', !!release && $('ch-view3d-turn').value !== held &&
          Math.abs(Number($('ch-view3d-turn').value) - Number(held)) > 1, `${held} → ${$('ch-view3d-turn').value}`);
      } finally { CPU.CpuVolumeViewer.prototype.render = render; if (release) release(); }
      await new Promise(r => setTimeout(r, 300)); await idle(); await idle();
      NAV.finishNavigation({ keep: false });
      // Without averaging (limits raised), its picture of the whole frame is the page's picture of the exact render, byte for byte.
      Object.assign(CPU.CPU_VIEWER, { maxSide: 4096, voxels: 1e9, largest: 4096 });
      await NAV.startNavigation(view3d()); await idle();
      const cpuEl2 = document.querySelector('.view3d-nav-canvas');
      cpuEl2.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      cpuEl2.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true }));
      await frame();
      const cam = NAV.navigationCamera(), inWorkers = await NAV.navigationPicture(W, H);
      MFC_TIFF.useWorker = false;
      const onMain = await NAV.navigationPicture(W, H);
      MFC_TIFF.useWorker = true;
      const cpuRaw = { ...raw(), channels: raw().channels.map(c => ({ ...c })), view3d: { ...raw().view3d, rotation: cam.rotation, zoom: cam.zoom, pan: cam.pan } };
      await MFC_TIFF.ensureView3D(cpuRaw);
      const cpuExact = pixelsOf(await MFC_TIFF.composite(cpuRaw, 1));
      assert('Without averaging, the processor\'s picture is the exact render\'s, byte for byte (in the workers and without them)', equal(inWorkers, cpuExact) && equal(onMain, cpuExact),
        (() => { let d = 0; for (let i = 0; i < cpuExact.length; i++) if (inWorkers[i] !== cpuExact[i]) d++; return d + ' bytes differ'; })());
      await new Promise(r => setTimeout(r, 300)); await idle();
      cpuEl2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await idle();
      assert('Esc keeps the view in one History step, and the panel then shows its exact render', !NAV.isNavigating() && MFC.getHistory().index === cpuSteps + 1 && equal(info().rotation, cam.rotation) &&
        info().zoom === cam.zoom && equal(raw().channels[0].data, cpuRaw.channels[0].data) && equal(raw().channels[1].data, cpuRaw.channels[1].data));
    } finally { HTMLCanvasElement.prototype.getContext = getContext; Object.assign(CPU.CPU_VIEWER, limits); MFC_TIFF.useWorker = true; }

    // ---- refusals; controls ----
    assert('A series montage of a 3D view is refused (make it from the stack)', /is a 3D view/.test(SERIES.seriesRefusal(view3d(), 'z') || ''));
    let refused = '';
    try { await (await import(new URL('js/image/replace.js', document.baseURI).href)).replaceImage(view3d(), tiff, { carry: false }); } catch (e) { refused = e.message; }
    assert('Replace image refuses a 3D view', /is a 3D view/.test(refused), refused);
    assert('A 3D view of a 3D view is refused', /already a 3D view/.test(V3.view3dRefusal(view3d())));
    const INSET = await import(new URL('js/tools/inset.js', document.baseURI).href);
    INSET.startInsetDrag({ x: view3d().left + 5, y: view3d().top + 5 }, view3d());
    assert('An inset of a 3D view is refused, saying to zoom the view or a copy of it instead', !INSET.insetDrag && /inset of a 3D view is not available/.test(toasts.at(-1)) && /duplicate it/.test(toasts.at(-1)));
    select(view3d()); const count = views().length;
    await MFC.duplicateSelection(); await idle();
    const copy = views()[count], copyRaw = copy && MFC.getRegistry()[copy.mfcId].rawImage;
    assert('A duplicated 3D view is a 3D view of its own, with the same view (it can be turned apart)', views().length === count + 1 && copyRaw && copyRaw.view3d && copyRaw !== raw() &&
      equal(copyRaw.view3d.rotation, raw().view3d.rotation) && copyRaw.view3d.zoom === raw().view3d.zoom);
    canvas.remove(copy); MFC.pushHistory();
    select(view3d());
    const controls = ['ch-view3d-mode', 'ch-view3d-navigate', 'ch-view3d-turn', 'ch-view3d-tilt', 'ch-view3d-roll', 'ch-view3d-zoom', 'ch-view3d-reset', 'ch-view3d-front', 'ch-view3d-top',
      'ch-view3d-side', 'ch-view3d-fit', 'ch-view3d-width', 'ch-view3d-height', 'ch-view3d-opacity', 'ch-view3d-opacity-val'].map($);
    assert('Every 3D view control has a title and takes keyboard focus', controls.every(c => (c.title || c.closest('label').title) && c.tabIndex >= 0 && !c.disabled) &&
      (() => { $('ch-view3d-turn').focus(); return document.activeElement === $('ch-view3d-turn'); })());
    select(views()[0]);
    assert('A plain stack panel hides the 3D view section and shows its Z display', $('channel-view3d').classList.contains('hidden') && !$('channel-stack').classList.contains('hidden'));
    assert('No error was reported', !errors.length, errors.join(' | '));
  } finally {
    if (NAV.isNavigating()) NAV.finishNavigation({ keep: false });
    MFC_UI.toast = toast; MFC_ERRORS.report = report; MFC_TIFF.useWorker = true;
  }
  return { checks };
}
