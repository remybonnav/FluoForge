/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P5-T11: orthogonal views of a Z stack. On a synthetic 2-channel, 8-slice, 2-frame 16-bit hyperstack whose voxel
   values encode where they are (channel 1: x + 64·y + 2048·z + 16384·t; channel 2: 65535 minus that), 0.5 µm/px,
   Z step 1 µm (2 px per slice):
   - "Add orthogonal views" makes a linked panel next to the stack, in one History step: XY at Z, XZ below, YZ on
     the right, the depth to scale, the gap and corner black; every pixel of both channels is the exact voxel;
   - the section: X, Y, Z, thickness (the maximum over N planes), gap, zoom, crosshair on or off, its colour and
     width, the time point; each one History step, undo gives the planes back;
   - exploring: the crosshair badge enters the panel; a drag in XY, XZ and YZ, the wheel, PageUp/PageDown and the
     arrows move X, Y and Z (the crosshair at once, the planes exact once cut); Ctrl+wheel zooms about the pointer,
     Space+drag pans, 0 fits; the figure's shortcuts and the page do not move; the Channels panel stays usable;
     Esc, Enter, Done and a click outside finish, the visit one History step; undo goes back to before it;
   - save and reopen; the crosshair as vector lines in SVG and PDF, never in the image, and drawn in the TIFF;
   - the figure report, Image info; series, Replace image, insets and orthogonal views of them refused. */
async function runOrthoRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas(), $ = id => document.getElementById(id);
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const idle = async () => { await MFC_TIFF.whenIdle(); await frame(); await MFC_TIFF.whenIdle(); await frame(); };
  const O = await import(new URL('js/image/ortho.js', document.baseURI).href);
  const EX = await import(new URL('js/image/ortho-explore.js', document.baseURI).href);
  const M = await import(new URL('js/image/ortho-model.js', document.baseURI).href);
  const REPORT = await import(new URL('js/ui/figure-report.js', document.baseURI).href);
  const INFO = await import(new URL('js/ui/image-info.js', document.baseURI).href);
  const SERIES = await import(new URL('js/image/series.js', document.baseURI).href);
  window.focus();
  const toasts = [], errors = [];
  const toast = MFC_UI.toast, report = MFC_ERRORS.report;
  MFC_UI.toast = m => { toasts.push(m); toast(m); };
  MFC_ERRORS.report = (e, o) => { errors.push((o && o.title ? o.title + ': ' : '') + e.message); report(e, o); };

  // ---- the stack ----
  const W = 40, H = 30, C = 2, Z = 8, T = 2, D = 16, GAP = 10;
  const code = (x, y, z, t) => x + 64 * y + 2048 * z + 16384 * t;
  const voxel = (c, x, y, z, t) => (c === 0 ? code(x, y, z, t) : 65535 - code(x, y, z, t));
  const tiff = (() => {
    const pages = [];
    for (let t = 0; t < T; t++) for (let z = 0; z < Z; z++) for (let c = 0; c < C; c++) {
      const p = new Uint16Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) p[y * W + x] = voxel(c, x, y, z, t);
      pages.push(p);
    }
    const header = `ImageJ=1.54p\nimages=${C * Z * T}\nchannels=${C}\nslices=${Z}\nframes=${T}\nhyperstack=true\nmode=composite\nspacing=1\nunit=micron\nmin=0\nmax=65535\n`;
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
    return new File([buf], 'xyz.tif', { type: 'image/tiff' });
  })();

  /** What every pixel of the panel must be, worked out here from the voxel formula (not with the module). */
  function expectedPlanes(o) {
    const TW = W + o.gap + D, TH = H + o.gap + D, zoom = o.zoom, [cx, cy, cz] = o.center;
    const x0 = cx - W / (2 * zoom), y0 = cy - H / (2 * zoom), d0 = cz - Z / (2 * zoom);
    const col = c => Math.min(W - 1, Math.floor(x0 + (c + 0.5) / zoom)), row = r => Math.min(H - 1, Math.floor(y0 + (r + 0.5) / zoom));
    const slice = d => Math.min(Z - 1, Math.floor(d0 + (d + 0.5) * Z / (D * zoom)));
    const half = Math.floor((o.thickness - 1) / 2), band = v => Array.from({ length: o.thickness }, (_, i) => v - half + i).filter((u, i, a) => u >= 0).map((u, _, a) => u);
    return [0, 1].map(c => {
      const out = new Uint16Array(TW * TH);
      const best = list => Math.max(...list);
      for (let r = 0; r < H; r++) for (let k = 0; k < W; k++) out[r * TW + k] = voxel(c, col(k), row(r), o.z, o.tIndex);
      const ys = band(o.y).filter(y => y < H), xs = band(o.x).filter(x => x < W);
      for (let d = 0; d < D; d++) for (let k = 0; k < W; k++) out[(H + o.gap + d) * TW + k] = best(ys.map(y => voxel(c, col(k), y, slice(d), o.tIndex)));
      for (let r = 0; r < H; r++) for (let d = 0; d < D; d++) out[r * TW + W + o.gap + d] = best(xs.map(x => voxel(c, x, row(r), slice(d), o.tIndex)));
      return out;
    });
  }
  const views = () => canvas.getObjects().filter(o => o.mfcType === 'mfcImage');
  const ortho = () => views().find(o => MFC.getRegistry()[o.mfcId].rawImage.ortho), raw = () => MFC.getRegistry()[ortho().mfcId].rawImage, info = () => raw().orthoInfo;
  const settings = () => info().settings;
  const select = img => { canvas.discardActiveObject(); canvas.setActiveObject(img); MFC.refreshChannelPanel(); };
  const typed = async (id, value) => { $(id).value = String(value); $(id).dispatchEvent(new Event('change')); await idle(); };
  const equal = (a, b) => a.length === b.length && Array.prototype.every.call(a, (v, i) => v === b[i]);
  const exact = () => { const want = expectedPlanes(settings()); return raw().width === W + settings().gap + D && raw().channels.every((ch, c) => equal(ch.data, want[c])); };
  const firstWrong = () => {
    const want = expectedPlanes(settings()), got = raw().channels[0].data, TW = raw().width;
    for (let i = 0; i < want[0].length; i++) if (got[i] !== want[0][i]) return `(${i % TW}, ${Math.floor(i / TW)}) is ${got[i]}, not ${want[0][i]}; ${JSON.stringify(settings())}`;
    return JSON.stringify(settings());
  };
  const steps = () => MFC.getHistory().index;
  const lines = () => O.crosshairOf(ortho());

  try {
    await MFC_PROJECT.createProject({ name: 'ortho', width: 2000, height: 1000, unit: 'px', dpi: 300 });
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    await MFC.importFiles([tiff]); await idle();
    const stackPanel = views()[0], stackEntry = MFC.getRegistry()[stackPanel.mfcId];
    stackPanel.set({ originX: 'left', originY: 'top', left: 40, top: 40, scaleX: 4, scaleY: 4 }); stackPanel.setCoords();
    select(stackPanel); MFC.pushHistory();
    assert('Setting up: a 2-channel, 8-slice, 2-frame 16-bit stack, 0.5 µm/px, Z step 1 µm, shown as a maximum projection',
      stackEntry.rawImage.stack.sizeZ === Z && stackEntry.rawImage.stack.sizeT === T && stackEntry.rawImage.zMode === 'max' && stackEntry.rawImage.voxelSizeUm === 0.5);

    // ---- adding the panel ----
    const add = $('ch-add-ortho');
    assert('A Z stack shows "Add orthogonal views" next to "Add 3D view", with a title saying what it makes', !add.classList.contains('hidden') && !$('ch-add-view3d').classList.contains('hidden') &&
      add.previousElementSibling === $('ch-add-view3d') && /XY at a slice, XZ below it and YZ on its right/.test(add.title) && add.tabIndex >= 0);
    const before = steps();
    add.click();
    for (let i = 0; i < 100 && !ortho(); i++) await frame();
    await idle();
    assert('"Add orthogonal views" adds one panel, a view of the same file, in one History step', !!ortho() && views().length === 2 && steps() === before + 1 && !errors.length &&
      MFC.getRegistry()[ortho().mfcId].sourceId === stackEntry.sourceId, errors.join(' | '));
    assert('…to the right of the stack, tops aligned, at the same print scale, selected, linked to it in a comparison group',
      ortho().left > stackPanel.left + stackPanel.getScaledWidth() && Math.abs(ortho().top - stackPanel.top) < 0.5 && ortho().scaleX === 4 &&
      canvas.getActiveObject() === ortho() && Number.isInteger(ortho().mfcCompareGroup) && ortho().mfcCompareGroup === stackPanel.mfcCompareGroup);
    assert('By default: the middle of the stack (X 20, Y 15, slice 5), the first frame, one plane thick, crosshair on, gap 10 px, zoom 100 %',
      settings().x === 20 && settings().y === 15 && settings().z === 4 && settings().tIndex === 0 && settings().thickness === 1 && settings().crosshair.show && settings().gap === GAP && settings().zoom === 1,
      JSON.stringify(settings()));
    assert('Layout as in Fiji: XY 40 × 30, XZ below it and YZ on its right 16 px deep (8 slices × 1 µm ÷ 0.5 µm), the panel 66 × 56', raw().width === 66 && raw().height === 56 &&
      info().layout.D === D && info().toScale && info().spacing === 2 && ortho().width === 66 && ortho().height === 56);
    assert('Every pixel of both channels is its voxel: XY at Z, XZ at Y, YZ at X, the gap and the corner black (0)', exact(), firstWrong());
    assert('A toast says so and points to the crosshair badge', /Added orthogonal views of xyz\.tif: X 20 px, Y 15 px, slice 5 of 8/.test(toasts.at(-1)) && /depth to scale \(2 px per slice\)/.test(toasts.at(-1)) && /crosshair badge/.test(toasts.at(-1)), toasts.at(-1));
    assert('The Orthogonal views section shows its settings; the Z display controls and "Add" buttons are not shown for it',
      !$('channel-ortho').classList.contains('hidden') && $('ch-ortho-x').value === '20' && $('ch-ortho-y').value === '15' && $('ch-ortho-z').value === '5' &&
      $('ch-ortho-thickness').value === '1' && $('ch-ortho-gap').value === '10' && $('ch-ortho-zoom').value === '100' && $('ch-ortho-show').checked && $('ch-ortho-color').value === '#ffff00' &&
      $('ch-ortho-width').value === '0.5' && $('channel-stack').classList.contains('hidden') && !$('ch-ortho-time-row').classList.contains('hidden') &&
      /XY at slice 5 of 8 \(4 µm\), XZ at Y 15 \(7\.5 µm\), YZ at X 20 \(10 µm\), time frame 1 of 2\. Depth to scale: 2 px per slice/.test($('ch-ortho-info').textContent), $('ch-ortho-info').textContent);
    // The crosshair: lines, never pixels.
    const L0 = lines(), byAxis = a => L0.segments.filter(s => s.axis === a);
    assert('The crosshair: X through XY and XZ, Y through XY and YZ, Z across the side views, through the middle of their voxels, yellow, 0.5 pt wide on the page',
      L0.color === '#ffff00' && L0.segments.length === 6 && byAxis('x').every(s => s.x1 === 20.5 - 33) && byAxis('y').every(s => s.y1 === 15.5 - 28) &&
      byAxis('z')[0].y1 === H + GAP + 9 - 28 && Math.abs(L0.segments[0].width * 4 - 0.5 / 72 * 300) < 1e-9, JSON.stringify(L0.segments));
    canvas.requestRenderAll(); await frame();
    const badges = [...document.querySelectorAll('.ortho-badge')];
    assert('The panel (and only it) has a crosshair badge over its top-left corner, with a title, outside the figure', badges.length === 1 && badges[0].dataset.id === ortho().mfcId &&
      /Explore these orthogonal views/.test(badges[0].title) && !canvas.upperCanvasEl.contains(badges[0]) && !document.querySelector('.view3d-badge:not(.ortho-badge)'));

    // ---- the section's fields: one History step each ----
    const fieldCases = [['ch-ortho-x', 7, () => settings().x === 7], ['ch-ortho-y', 26, () => settings().y === 26], ['ch-ortho-z', 2, () => settings().z === 1],
      ['ch-ortho-thickness', 5, () => settings().thickness === 5], ['ch-ortho-gap', 3, () => settings().gap === 3 && raw().width === W + 3 + D && ortho().width === W + 3 + D]];
    for (const [id, value, ok] of fieldCases) {
      select(ortho()); const n = steps();
      await typed(id, value);
      assert(`Typing ${value} in ${id}: one History step, the planes exact again`, ok() && steps() === n + 1 && exact(), firstWrong());
    }
    assert('Thickness 5: the side views are the maximum over rows 24–28 and columns 5–9 (channel 1 grows with x and y, channel 2 falls: both maxima checked)', exact() &&
      raw().channels[0].data[(H + 3) * raw().width] % 2048 === code(0, 28, 0, 0) && 65535 - raw().channels[1].data[(H + 3) * raw().width] === code(0, 24, 0, 0));
    assert('…and the panel kept its top-left corner while its gap changed', Math.abs(ortho().left - (stackPanel.left + stackPanel.getScaledWidth() + Math.max(8, stackPanel.getScaledWidth() * 0.04))) < 1e-6);
    select(ortho()); let n = steps();
    $('ch-ortho-time').value = '2'; $('ch-ortho-time').dispatchEvent(new Event('input')); $('ch-ortho-time').dispatchEvent(new Event('change')); await idle();
    assert('The time point (time series): frame 2, one History step, every voxel from frame 2', settings().tIndex === 1 && steps() === n + 1 && exact() &&
      Math.floor(raw().channels[0].data[0] / 16384) === 1, firstWrong());
    n = steps(); await typed('ch-ortho-zoom', 200);
    assert('Zoom 200 %: each source pixel covers 2 × 2 pixels of the views, nearest, about the middle; one History step', settings().zoom === 2 && steps() === n + 1 && exact() &&
      raw().channels[0].data[0] === code(10, 7, 1, 1) && raw().channels[0].data[1] === code(10, 7, 1, 1), firstWrong());
    n = steps(); $('ch-ortho-show').checked = false; $('ch-ortho-show').dispatchEvent(new Event('change')); await idle();
    assert('Crosshair off: no lines, one History step, the pixels the same arrays (nothing cut again)', !lines() && steps() === n + 1 && settings().crosshair.show === false);
    n = steps(); const arrays = raw().channels.map(ch => ch.data);
    $('ch-ortho-show').checked = true; $('ch-ortho-show').dispatchEvent(new Event('change')); await idle();
    $('ch-ortho-color').value = '#00ffff'; $('ch-ortho-color').dispatchEvent(new Event('input')); $('ch-ortho-color').dispatchEvent(new Event('change')); await idle();
    await typed('ch-ortho-width', 1.5);
    assert('Crosshair on, cyan, 1.5 pt: three History steps; the pixels are the very same arrays', steps() === n + 3 && settings().crosshair.color === '#00ffff' && settings().crosshair.width === 1.5 &&
      raw().channels.every((ch, c) => ch.data === arrays[c]));
    assert('…zoomed in to x 10–30, y 7.5–22.5, slices 3–6, X 7, Y 26 and slice 2 are outside the views: no line is drawn', !lines());
    n = steps(); $('ch-ortho-fit').click(); await idle();
    assert('Fit: zoom 100 % again, one History step; the crosshair back, cyan, 1.5 pt', settings().zoom === 1 && steps() === n + 1 && exact() && lines().color === '#00ffff' &&
      lines().segments.length === 6 && Math.abs(lines().segments[0].width * 4 - 1.5 / 72 * 300) < 1e-9);
    await MFC.undo(); await idle();
    assert('Undo: zoom 200 % again, the planes exact', settings().zoom === 2 && exact(), firstWrong());
    await MFC.redo(); await idle();
    for (const [id, v] of [['ch-ortho-thickness', 1], ['ch-ortho-gap', 10], ['ch-ortho-x', 20], ['ch-ortho-y', 15], ['ch-ortho-z', 5]]) { select(ortho()); await typed(id, v); }
    select(ortho()); $('ch-ortho-time-val').value = '1'; $('ch-ortho-time-val').dispatchEvent(new Event('change')); await idle();
    select(ortho()); await typed('ch-ortho-width', 0.5);
    assert('Back to X 20, Y 15, slice 5, frame 1, thickness 1, gap 10', settings().x === 20 && settings().y === 15 && settings().z === 4 && settings().tIndex === 0 && settings().thickness === 1 && settings().gap === 10 && exact());

    // ---- exploring ----
    const page0 = { zoom: MFC.getZoomLevel(), left: ortho().left, top: ortho().top, count: views().length }, exploreSteps = steps();
    canvas.requestRenderAll(); await frame();
    document.querySelector('.ortho-badge').click();
    for (let i = 0; i < 50 && !document.querySelector('.ortho-explore'); i++) await frame();
    await frame();
    const box = document.querySelector('.ortho-explore'), bar = box && box.parentElement.querySelector('.view3d-nav-bar');
    assert('The badge enters the panel: outlined, focused, with a toolbar (Fit, Done); its badge and handles hidden; the section says Done',
      EX.isExploring(ortho()) && box && document.activeElement === box && [...bar.querySelectorAll('button')].map(b => b.textContent).join() === 'Fit,Done' &&
      [...bar.querySelectorAll('button')].every(b => b.title) && !document.querySelector('.ortho-badge') && ortho().hasControls === false &&
      $('ch-ortho-explore').getAttribute('aria-pressed') === 'true' && $('ch-ortho-explore').textContent === 'Done' && box.getAttribute('role') === 'application' && box.title.length > 40,
      JSON.stringify({ exploring: EX.isExploring(ortho()), box: !!box, focus: document.activeElement === box, bar: bar && bar.textContent, badge: !!document.querySelector('.ortho-badge'),
        controls: ortho().hasControls, pressed: $('ch-ortho-explore').getAttribute('aria-pressed'), text: $('ch-ortho-explore').textContent }));
    const cur = () => document.querySelector('.ortho-explore') || box;
    const at = (u, v) => { const r = cur().getBoundingClientRect(); return { clientX: r.left + u * r.width / raw().width, clientY: r.top + v * r.height / raw().height }; };
    const pointer = (type, u, v, extra = {}) => cur().dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, ...at(u, v), ...extra }));
    const drag = async (from, to, extra = {}) => { pointer('pointerdown', ...from, extra); for (let i = 1; i <= 4; i++) pointer('pointermove', from[0] + (to[0] - from[0]) * i / 4, from[1] + (to[1] - from[1]) * i / 4, extra); pointer('pointerup', ...to, extra); };
    const key = (k, extra = {}) => cur().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra }));
    const wheel = (u, v, deltaY, extra = {}) => cur().dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY, deltaMode: 0, ...at(u, v), ...extra }));
    const live = () => EX.exploringSettings();
    pointer('pointerdown', 10.5, 5.5);
    assert('A press in XY sets X and Y at once, and the crosshair follows before the planes are cut', live().x === 10 && live().y === 5 && lines().segments.find(s => s.axis === 'x').x1 === 10.5 - 33);
    pointer('pointermove', 30.5, 25.5); pointer('pointerup', 30.5, 25.5); await idle();
    assert('Dragging in XY moves X and Y; once cut, every pixel is its voxel', live().x === 30 && live().y === 25 && settings().x === 30 && settings().y === 25 && exact(), firstWrong());
    await drag([12.5, H + GAP + 1], [6.5, H + GAP + 13.5]);
    await idle();
    assert('Dragging in XZ moves X and Z (depth 13.5 px is slice 7)', settings().x === 6 && settings().z === 6 && settings().y === 25 && exact(), firstWrong());
    await drag([W + GAP + 2, 3.5], [W + GAP + 4.5, 17.5]); await idle();
    assert('Dragging in YZ moves Y and Z (depth 4.5 px is slice 3)', settings().y === 17 && settings().z === 2 && settings().x === 6 && exact(), firstWrong());
    await drag([W + 5, H + 5], [W + 8, H + 8]);
    assert('A press in the gap or the empty corner moves nothing', live().x === 6 && live().y === 17 && live().z === 2);
    wheel(20, 15, 100); wheel(20, 15, 100); await idle();
    assert('The wheel changes the slice, one per notch', live().z === 4 && exact());
    wheel(20, 15, 10); wheel(20, 15, 10); wheel(20, 15, 10); wheel(20, 15, 10);
    const smallSteps = live().z; wheel(20, 15, 10);
    assert('…a touchpad\'s small steps add up to one slice', smallSteps === 4 && live().z === 5);
    key('PageUp'); key(','); await idle();
    assert('PageUp and , go back a slice each', live().z === 3);
    key('PageDown', { shiftKey: true });
    assert('Shift: ten at a time, kept inside the stack', live().z === Z - 1);
    key('ArrowLeft'); key('ArrowLeft'); key('ArrowDown'); key('ArrowRight', { shiftKey: true }); await idle();
    assert('Arrows move X and Y (Shift: 10)', live().x === 14 && live().y === 18 && exact(), firstWrong());
    const steady = steps(), objects = views().length;
    key('Delete'); key('v'); key('z', { ctrlKey: true });
    assert('The figure\'s shortcuts do not act while exploring (Delete, tools, Undo), and nothing was recorded yet', views().length === objects && steps() === steady && steady === exploreSteps && EX.isExploring(ortho()));
    // Zoom about the pointer: the voxel under it stays under it.
    const under = M.voxelAt(info().layout, live(), 'xy', 30, 8);
    wheel(30.2, 8.2, -347, { ctrlKey: true }); await idle();
    const zoomed = live();
    assert('Ctrl+wheel zooms about the pointer (twice as large), the voxel under it the same', zoomed.zoom > 1.99 && zoomed.zoom < 2.01 &&
      JSON.stringify(M.voxelAt(info().layout, zoomed, 'xy', 30, 8)) === JSON.stringify(under) && exact(), JSON.stringify([zoomed, under]));
    key(' '); await drag([20, 15], [24, 11]); cur().dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
    await idle();
    assert('Space+drag pans: the picture follows the pointer (4 px right and up at 200 % is 2 source px)', Math.abs(live().center[0] - (zoomed.center[0] - 4 / zoomed.zoom)) < 1e-6 && Math.abs(live().center[1] - (zoomed.center[1] + 4 / zoomed.zoom)) < 1e-6 &&
      live().x === 14 && exact(), JSON.stringify(live()));
    await drag([20, 15], [10, 15], { button: 1, buttons: 4 }); await idle();
    assert('…and so does a middle drag', Math.abs(live().center[0] - (zoomed.center[0] + 6 / zoomed.zoom)) < 1e-6 && exact());
    key('+'); assert('+ zooms in', live().zoom > 2.4);
    key('0'); await idle();
    assert('0 fits: zoom 100 %, the planes exact', live().zoom === 1 && exact());
    assert('The page, the panel and its place did not move', MFC.getZoomLevel() === page0.zoom && ortho().left === page0.left && ortho().top === page0.top && views().length === page0.count);
    const visit = steps(), kept = { ...live() };
    key('Escape'); await idle();
    assert('Esc finishes: the new position kept, as one History step; the outline gone, the badge back', !EX.isExploring() && !document.querySelector('.ortho-explore') && steps() === visit + 1 && visit === exploreSteps &&
      settings().x === kept.x && settings().y === kept.y && settings().z === kept.z && exact() && ortho().hasControls !== false && document.querySelectorAll('.ortho-badge').length === 1);
    await MFC.undo(); await idle();
    assert('One Undo goes back to before the visit', settings().x === 20 && settings().y === 15 && settings().z === 4 && settings().zoom === 1 && exact(), firstWrong());
    await MFC.redo(); await idle();
    assert('…and Redo comes back to where it ended', settings().x === kept.x && settings().y === kept.y && settings().z === kept.z && exact());
    // Other ways to finish: Enter, Done, a click outside; entering and leaving without a change records nothing.
    select(ortho()); $('ch-ortho-explore').click(); await frame();
    let n2 = steps(); key('Enter'); await idle();
    assert('"Explore" in the section enters too; Enter finishes; no change, no step', !EX.isExploring() && steps() === n2);
    select(ortho()); $('ch-ortho-explore').click(); await frame();
    key('ArrowUp'); document.querySelector('.ortho-explore').parentElement.querySelector('.view3d-nav-bar button:last-child').click(); await idle();
    assert('Done finishes with the change, one step', !EX.isExploring() && steps() === n2 + 1 && settings().y === kept.y - 1);
    select(ortho()); $('ch-ortho-explore').click(); await frame();
    const outsideBox = document.querySelector('.ortho-explore');
    outsideBox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    $('panel-channels').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    assert('A click in the Channels panel does not finish', EX.isExploring());
    canvas.upperCanvasEl.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await idle();
    assert('A click outside the panel finishes, one step', !EX.isExploring() && steps() === n2 + 2 && settings().y === kept.y - 2);
    // The Channels panel stays usable while exploring: a field there changes the panel being explored (its own step).
    select(ortho()); $('ch-ortho-explore').click(); await frame();
    n2 = steps(); await typed('ch-ortho-thickness', 3);
    assert('The Channels panel stays usable: its Thickness changes the panel being explored (one step), still exploring', EX.isExploring(ortho()) && settings().thickness === 3 && exact() && steps() === n2 + 1);
    // A channel's range changed in the Channels panel during the visit: the panel shows it at once, and so does its stack (linked).
    const maxField = document.querySelector('#channel-list .channel-row .ch-max-val');
    maxField.value = '30000'; maxField.dispatchEvent(new Event('change', { bubbles: true })); await idle();
    const shown = ortho().getElement(), shownPixels = shown.getContext('2d').getImageData(0, 0, shown.width, shown.height).data;
    const redrawn = await MFC_TIFF.composite(raw(), MFC.getRegistry()[ortho().mfcId].workingScale);
    assert('…a channel\'s range changed there during the visit redraws the panel being explored with it (and its linked stack panel)', EX.isExploring(ortho()) &&
      raw().channels[0].max === 30000 && stackEntry.rawImage.channels[0].max === 30000 && equal(shownPixels, redrawn.getContext("2d").getImageData(0, 0, redrawn.width, redrawn.height).data));
    maxField.value = '65535'; maxField.dispatchEvent(new Event('change', { bubbles: true })); await idle();
    key('ArrowRight'); await idle();
    assert('…and exploring goes on from there, exactly', live().thickness === 3 && settings().x === kept.x + 1 && exact(), firstWrong());
    document.querySelector('.ortho-explore').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await idle();
    assert('…Esc keeps it: one more step', !EX.isExploring() && steps() === n2 + 4);

    // ---- the channels follow (P5-T1) and the link ----
    select(ortho());
    const ch0 = raw().channels[0];
    assert('The panel\'s channels are the stack panel\'s copies, linked: the same range and colour', ch0.min === stackEntry.rawImage.channels[0].min && ch0.max === stackEntry.rawImage.channels[0].max && ch0.color === stackEntry.rawImage.channels[0].color);

    // ---- save and reopen ----
    select(ortho()); await typed('ch-ortho-zoom', 300); await typed('ch-ortho-thickness', 2);
    const state = MFC_PROJECT.captureState(), saved = state.objects.find(o => o.mfcId === ortho().mfcId).display.ortho;
    assert('Saved (schema 12 or later) with its settings: X, Y, Z, time point, thickness, crosshair, gap, zoom and centre', state.schema >= 12 && saved.x === settings().x && saved.y === settings().y &&
      saved.z === settings().z && saved.tIndex === 0 && saved.thickness === 2 && saved.crosshair.show === true && saved.crosshair.color === '#00ffff' && saved.crosshair.width === 0.5 &&
      saved.gap === 10 && saved.zoom === 3 && equal(saved.center, settings().center) && !('zStepUm' in saved), JSON.stringify(saved));
    const beforeSave = raw().channels.map(ch => ch.data.slice()), linesBefore = JSON.stringify(lines());
    const next = MFC_PROJECT.prepareSave(true, 'ortho'), archive = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
    await MFC_PROJECT.loadProject(new File([archive], 'ortho.fluoforge')); await idle();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    assert('Reopened: the same settings, every pixel the same, the same crosshair', ortho() && settings().zoom === 3 && settings().thickness === 2 &&
      raw().channels.every((ch, c) => equal(ch.data, beforeSave[c])) && JSON.stringify(lines()) === linesBefore && exact());

    // ---- exports: the crosshair as lines, the pixels from the raw planes ----
    select(ortho()); await typed('ch-ortho-zoom', 100); await typed('ch-ortho-thickness', 1); await typed('ch-ortho-x', 20); await typed('ch-ortho-y', 15); await typed('ch-ortho-z', 5);
    const p = ortho(); p.set({ left: 1000, top: 100, scaleX: 4, scaleY: 4 }); p.setCoords(); MFC.pushHistory();
    const svg = (await MFC_EXPORT.buildSVG({ page: 0 })).svg;
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml'), svgLines = [...doc.querySelectorAll('line')];
    assert('SVG: the crosshair is six vector <line>s in the panel\'s group, cyan, 0.5 pt (2.08 page px) wide', svgLines.length === 6 && svgLines.every(l => l.getAttribute('stroke') === '#00ffff' &&
      Math.abs(Number(l.getAttribute('stroke-width')) * 4 - 0.5 / 72 * 300) < 1e-3) && svgLines[0].parentElement.tagName === 'g' && svgLines[0].parentElement.querySelector('image'), svg.slice(0, 300));
    const images = [...doc.querySelectorAll('image')], href = images.map(i => i.getAttribute('xlink:href') || i.getAttribute('href')).find((h, i) => images[i].parentElement === svgLines[0].parentElement);
    const picture = await new Promise((resolve, reject) => { const im = new Image(); im.onload = () => resolve(im); im.onerror = reject; im.src = href; });
    const c2 = document.createElement('canvas'); c2.width = picture.naturalWidth; c2.height = picture.naturalHeight; c2.getContext('2d').drawImage(picture, 0, 0);
    const composite = await MFC_TIFF.composite(raw(), 1), comp = composite.getContext('2d').getImageData(0, 0, composite.width, composite.height).data;
    assert('…over the panel\'s image, which is its full-resolution composite from the raw planes, with no crosshair in it', c2.width === 66 && c2.height === 56 &&
      equal(c2.getContext('2d').getImageData(0, 0, 66, 56).data, comp));
    const pdfSvg = new DOMParser().parseFromString((await MFC_EXPORT.buildSVG({ pdf: true, page: 0 })).svg, 'image/svg+xml');
    const pdf = await MFC_EXPORT.buildPDF();
    assert('PDF: the page drawn into the PDF has the same six vector lines over the image; the file is made (svg2pdf, no raster fallback)', pdfSvg.querySelectorAll('line').length === 6 &&
      [...pdfSvg.querySelectorAll('line')].every(l => l.getAttribute('stroke') === '#00ffff') && pdf.blob.size > 1000 && pdf.blob.type === 'application/pdf');
    const out = await MFC_EXPORT.buildTIFF({ page: 0 }), buf = await out.blob.arrayBuffer(), ifds = UTIF.decode(buf); UTIF.decodeImage(buf, ifds[0]);
    const rgba = UTIF.toRGBA8(ifds[0]), tw = ifds[0].width, px = (x, y) => Array.from(rgba.subarray((y * tw + x) * 4, (y * tw + x) * 4 + 3));
    const onX = px(1000 + Math.round(20.5 * 4), 100 + 2 * 4 + 2), offX = px(1000 + 2 * 4 + 2, 100 + 2 * 4 + 2), want = Array.from(comp.subarray((2 * 66 + 2) * 4, (2 * 66 + 2) * 4 + 3));
    assert('TIFF: the crosshair is drawn on the page (cyan on the X line), the pixels beside it are the composite\'s', onX[0] < 40 && onX[1] > 200 && onX[2] > 200 && offX.every((v, i) => Math.abs(v - want[i]) <= 2),
      JSON.stringify({ onX, offX, want, tw, th: ifds[0].height, cyan: (() => { const xs = []; for (let i = 0; i < rgba.length / 4 && xs.length < 5; i++) if (rgba[i * 4] < 60 && rgba[i * 4 + 1] > 200 && rgba[i * 4 + 2] > 200) xs.push([i % tw, Math.floor(i / tw)]); return xs; })()
      }));

    // ---- the figure report, Image info ----
    const rep = REPORT.buildReport({ page: 0 }), entry = rep.panels.find(q => q.projection && q.projection.mode === 'ortho');
    assert('Figure report (JSON): X, Y, Z, the side views\' thickness, the depth scale, where they are', entry && entry.projection.xPx === 20 && entry.projection.yPx === 15 && entry.projection.slice === 5 &&
      entry.projection.sideViewThickness === 1 && entry.projection.xUm === 10 && entry.projection.zUm === 4 && entry.projection.depthToScale === true && entry.projection.depthPxPerSlice === 2 &&
      /XY at Z \(top left\), XZ at Y \(below\), YZ at X \(right\)/.test(entry.projection.views), JSON.stringify(entry && entry.projection));
    const methods = REPORT.methodsParagraph(rep);
    assert('Figure report (Methods, Markdown, CSV): the same, in words', /as orthogonal views \(XY at Z slice 5 of 8, XZ at Y 15 px, YZ at X 20 px; side views one plane thick\), depth to scale \(2 px per slice\)/.test(methods) &&
      /each pixel is one voxel \(nearest, never interpolated\)/.test(methods) && /orthogonal views \(XY at Z slice 5/.test(REPORT.toMarkdown(rep)) &&
      REPORT.toCSV(rep).includes(',ortho,5,5,1,') && REPORT.toCSV(rep).includes(',"orthogonal views at X 20 px, Y 15 px, Z slice 5, side views 1 plane thick",,,,1,,,,2,true'), REPORT.toCSV(rep));
    const rows = Object.fromEntries(INFO.imageInfoRows(raw(), ortho()));
    assert('Image info: the stack\'s own size, the views and their depth', rows.Dimensions === `${W} × ${H} px` && /^XY at slice 5 of 8, XZ at Y 15 px, YZ at X 20 px; side views one plane thick, time frame 1 of 2; 66 × 56 px, gap 10 px/.test(rows['Orthogonal views']) &&
      /To scale: 2 px per slice/.test(rows['Orthogonal depth']), JSON.stringify(rows));

    // ---- refusals; controls ----
    assert('A series montage of orthogonal views is refused (make it from the stack)', /is orthogonal views/.test(SERIES.seriesRefusal(ortho(), 'z') || ''));
    let refused = '';
    try { await (await import(new URL('js/image/replace.js', document.baseURI).href)).replaceImage(ortho(), tiff, { carry: false }); } catch (e) { refused = e.message; }
    assert('Replace image refuses orthogonal views', /is orthogonal views/.test(refused), refused);
    assert('Orthogonal views of orthogonal views are refused', /already orthogonal views/.test(O.orthoRefusal(ortho())));
    const INSET = await import(new URL('js/tools/inset.js', document.baseURI).href);
    INSET.startInsetDrag({ x: ortho().left + 5, y: ortho().top + 5 }, ortho());
    assert('An inset of orthogonal views is refused, saying to zoom the views instead', !INSET.insetDrag && /inset of orthogonal views is not available/.test(toasts.at(-1)));
    select(ortho());
    const controls = ['ch-ortho-explore', 'ch-ortho-x', 'ch-ortho-y', 'ch-ortho-z', 'ch-ortho-thickness', 'ch-ortho-gap', 'ch-ortho-zoom', 'ch-ortho-show', 'ch-ortho-width', 'ch-ortho-color', 'ch-ortho-fit',
      'ch-ortho-time', 'ch-ortho-time-val'].map($);
    assert('Every Orthogonal views control has a title and takes keyboard focus', controls.every(c => (c.title || c.closest('label').title) && c.tabIndex >= 0 && !c.disabled) &&
      (() => { $('ch-ortho-x').focus(); return document.activeElement === $('ch-ortho-x'); })());
    select(views()[0]);
    assert('A plain stack panel hides the Orthogonal views section and shows its Z display', $('channel-ortho').classList.contains('hidden') && !$('channel-stack').classList.contains('hidden'));
    assert('No error was reported', !errors.length, errors.join(' | '));
  } finally {
    if (EX.isExploring()) EX.finishExploring({ keep: false });
    MFC_UI.toast = toast; MFC_ERRORS.report = report;
  }
  return { checks };
}
