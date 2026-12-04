/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P5-T1: the 3D viewer follows the channel settings. On a 3-channel, 20-slice 12-bit stack (thin bright dots on a
   noisy background, so averaging slices would dim them), with the viewer's memory made too small for it (its copy
   is then grouped 4 slices at a time), once with the WebGL viewer (where the browser has WebGL2) and once with the
   processor's:
   - the cube badge selects its view (the Channels panel then edits it), and the viewer stays hidden until the view
     moves: the panel's own exact render shows (Home brings that back);
   - at the front view, the viewer's picture is the exact render's within 2 % per colour, after the range was lowered
     (the copy keeps each pixel's brightest slice of a group, so the maximum projection keeps its brightness);
   - during navigation, max (field), min (slider), a channel turned off or on, a LUT and gamma, changed in the
     Channels panel, reach the viewer at the next frame (its picture is again the exact render of the new settings),
     each committed edit is one History step, the stack panel of the comparison group follows, and choosing a LUT
     does not end navigation;
   - Done keeps the view, and the panel's exact render (what exports use) has the new settings. */
async function runView3DChannelsRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas(), $ = id => document.getElementById(id);
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const idle = async () => { await MFC_TIFF.whenIdle(); await frame(); await MFC_TIFF.whenIdle(); };
  const NAV = await import(new URL('js/image/view3d-navigate.js', document.baseURI).href);
  const GL = await import(new URL('js/image/volume-gl.js', document.baseURI).href);
  const CPU = await import(new URL('js/image/volume-cpu.js', document.baseURI).href);
  window.focus();
  const errors = [], report = MFC_ERRORS.report;
  MFC_ERRORS.report = (e, o) => { errors.push((o && o.title ? o.title + ': ' : '') + e.message); report(e, o); };

  // ---- the stack: 12-bit, 3 channels × 20 slices, a few bright dots per slice on a noisy background ----
  const W = 96, H = 80, C = 3, Z = 20;
  const tiff = (() => {
    const pages = [];
    for (let z = 0; z < Z; z++) for (let c = 0; c < C; c++) {
      const p = new Uint16Array(W * H);
      for (let i = 0; i < W * H; i++) p[i] = 100 + ((i * 37 + z * 101 + c * 53) % 300);
      for (let k = 0; k < 6; k++) { const x = (11 + 17 * k + 5 * z + 7 * c) % W, y = (9 + 13 * k + 3 * z + 11 * c) % H; p[y * W + x] = 3000 + ((k * 211 + z * 31) % 1000); }
      pages.push(p);
    }
    const header = `ImageJ=1.54p\nimages=${C * Z}\nchannels=${C}\nslices=${Z}\nhyperstack=true\nmode=composite\nspacing=0.5\nunit=micron\nmin=0\nmax=4095\n`;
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
    return new File([buf], 'dots12.tif', { type: 'image/tiff' });
  })();

  const images = () => canvas.getObjects().filter(o => o.mfcType === 'mfcImage');
  const stackPanel = () => images()[0], view3d = () => images()[1];
  const rawOf = img => MFC.getRegistry()[img.mfcId].rawImage, raw = () => rawOf(view3d());
  const select = img => { canvas.discardActiveObject(); canvas.setActiveObject(img); MFC.refreshChannelPanel(); };
  const rows = () => [...document.querySelectorAll('#channel-list .channel-row')];
  const steps = () => MFC.getHistory().index;
  const pixelsOf = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  const means = d => { const m = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m[k] += d[i + k]; return m.map(v => v / (d.length / 4)); };
  /** The exact render (from the raw planes, as the panel and exports) of the camera being navigated, with the view's current channel settings. */
  const exactNow = async () => {
    const cam = NAV.navigationCamera(), r = { ...raw(), channels: raw().channels.map(c => ({ ...c })), view3d: { ...raw().view3d, rotation: cam.rotation, zoom: cam.zoom, pan: cam.pan } };
    await MFC_TIFF.ensureView3D(r);
    return pixelsOf(await MFC_TIFF.composite(r, 1));
  };
  /** The viewer's picture against the exact render: per colour, within 2 % (or half a level for a colour nearly black). */
  const matches = async () => {
    const got = means(await NAV.navigationPicture(W, H)), want = means(await exactNow());
    return { ok: got.every((g, k) => Math.abs(g - want[k]) <= Math.max(0.02 * want[k], 0.5)), detail: `viewer ${got.map(v => v.toFixed(2))} vs exact ${want.map(v => v.toFixed(2))}` };
  };
  const navEl = () => document.querySelector('.view3d-nav-canvas'), navBox = () => document.querySelector('.view3d-nav');
  const atRest = () => navEl().style.opacity === '0' && navBox().classList.contains('view3d-nav-rest');
  const key = k => { navEl().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); };
  const change = (el, value, type = 'change') => { el.value = String(value); el.dispatchEvent(new Event(type, { bubbles: true })); };
  /** A real click: the pointerdown first (navigation ends on a pointerdown outside the panel and the Channels panel). */
  const click = el => { el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); el.click(); };

  const glBudget = GL.GL_VIEWER.budget, cpuLimits = { ...CPU.CPU_VIEWER }, getContext = HTMLCanvasElement.prototype.getContext;
  const sizes = [], setGl = GL.VolumeViewer.prototype.setVolume, setCpu = CPU.CpuVolumeViewer.prototype.setVolume;
  GL.VolumeViewer.prototype.setVolume = function (spec) { const r = setGl.call(this, spec); sizes.push({ kind: 'gpu', pool: spec.pool, ...r }); return r; };
  CPU.CpuVolumeViewer.prototype.setVolume = function (spec) { const r = setCpu.call(this, spec); sizes.push({ kind: 'cpu', pool: spec.pool, ...r }); return r; };
  try {
    await MFC_PROJECT.createProject({ name: '3d-channels', width: 1200, height: 600, unit: 'px', dpi: 300 });
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    await MFC.importFiles([tiff]); await idle();
    select(stackPanel());
    ['red', 'green', 'blue'].forEach((color, i) => { rawOf(stackPanel()).channels[i].color = color; });
    MFC.recomposite(stackPanel()); await idle();
    $('ch-add-view3d').click();
    for (let i = 0; i < 100 && images().length < 2; i++) await frame();
    await idle();
    assert('Setting up: a 3-channel, 20-slice 12-bit stack and its 3D view, in one comparison group',
      rawOf(stackPanel()).stack.sizeZ === Z && rawOf(stackPanel()).channels.length === C && !!view3d() && view3d().mfcCompareGroup === stackPanel().mfcCompareGroup);
    // The viewer's memory, too small for the stack: grouped 4 slices at a time (X and Y kept at full size).
    GL.GL_VIEWER.budget = W * H * 2 * C * 5;
    Object.assign(CPU.CPU_VIEWER, { maxSide: 4096, voxels: W * H * C * 5, largest: 4096 });

    const gpu = GL.webgl2Available(), passes = gpu ? ['gpu', 'cpu'] : ['cpu'];
    for (const [n, kind] of passes.entries()) {
      const label = kind === 'gpu' ? 'WebGL viewer' : 'processor\'s viewer';
      if (kind === 'cpu') HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return type === 'webgl2' ? null : getContext.call(this, type, ...rest); };
      // ---- the badge, with the stack panel selected; the view turned (as made), not seen from the front ----
      select(view3d()); $('ch-view3d-reset').click(); await idle();
      select(stackPanel());
      if (n === 0) { // the range lowered on the stack panel: the comparison group gives it to the view
        const max = rows()[1].querySelector('.ch-max-val'); change(max, 1899); await idle();
        assert('Lowering a range on the stack panel lowers it on its 3D view (comparison group)', raw().channels[1].max === 1899 && rawOf(stackPanel()).channels[1].max === 1899);
      }
      canvas.requestRenderAll(); await frame();
      sizes.length = 0;
      document.querySelector('.view3d-badge').click();
      for (let i = 0; i < 200 && !navBox(); i++) await frame();
      await idle();
      assert(`${label}: the cube badge starts navigation and selects its view, so the Channels panel edits the view being turned`,
        NAV.isNavigating(view3d()) && canvas.getActiveObject() === view3d() && !$('channel-view3d').classList.contains('hidden'));
      const reduced = sizes.find(s => s.kind === kind);
      assert(`${label}: the stack is too large for its memory, so its copy is grouped 4 slices at a time, X and Y kept, each pixel's brightest slice kept (maximum intensity)`,
        reduced && reduced.f === 1 && reduced.fz === 4 && reduced.pool === 'max', JSON.stringify(sizes));
      assert(`${label}: until the view moves, the viewer is hidden and the panel's own exact render shows (entering does not change the picture)`, atRest());
      key('ArrowLeft'); await frame(); await frame();
      const movedShown = !atRest();
      key('Home'); await frame(); await frame();
      assert(`${label}: once the view moves the viewer shows; Home (the panel's view) hides it again`, movedShown && atRest());
      document.querySelector('.view3d-nav-bar button:nth-child(2)').click(); // Front
      await frame(); await frame();
      let m = await matches();
      assert(`${label}: at the front view the viewer's picture is the exact render's within 2 % per colour, after the range was lowered`, m.ok, m.detail);

      // ---- edits in the Channels panel during navigation ----
      const edit = async (what, act, record = true) => {
        const before = steps();
        await act(); await frame();
        const r = await matches();
        assert(`${label}: ${what} during navigation reaches the viewer at the next frame (its picture is the exact render of the new settings)` + (record ? ', in one History step' : ''),
          NAV.isNavigating(view3d()) && r.ok && (!record || steps() === before + 1), `${r.detail}, ${steps() - before} steps`);
      };
      await edit('Max typed in its field', () => change(rows()[1].querySelector('.ch-max-val'), 1500 - 300 * n));
      await edit('Min dragged on its slider', () => change(rows()[0].querySelector('.ch-min'), 400 + 200 * n, 'input'), false);
      const before = steps(); change(rows()[0].querySelector('.ch-min'), 400 + 200 * n); await frame();
      assert(`${label}: …and released, in one History step`, steps() === before + 1);
      await edit(`A channel turned ${n === 0 ? 'off' : 'on'}`, () => click(rows()[2].querySelector('.ch-toggle')));
      await edit(`A LUT chosen (${n === 0 ? 'cyan' : 'magenta'})`, async () => {
        rows()[0].querySelector('.ch-lut').click();
        click(document.querySelector(`.lut-popover .lut-option[data-lut="${n === 0 ? 'cyan' : 'magenta'}"]`));
      });
      await edit('Gamma typed in its field', () => change(rows()[1].querySelector('.ch-gamma'), n === 0 ? 0.7 : 1.3));
      const stackCh = rawOf(stackPanel()).channels, viewCh = raw().channels;
      assert(`${label}: the stack panel of the comparison group follows the range, LUT and gamma`,
        stackCh[1].max === viewCh[1].max && stackCh[0].min === viewCh[0].min && stackCh[0].color === viewCh[0].color && stackCh[1].gamma === viewCh[1].gamma &&
        viewCh[1].max === 1500 - 300 * n && viewCh[0].color === (n === 0 ? 'cyan' : 'magenta') && viewCh[2].enabled === (n !== 0));

      // ---- Done ----
      const exact = await exactNow(), doneSteps = steps();
      document.querySelector('.view3d-nav-bar button.primary').click();
      await idle(); await idle();
      const panel = pixelsOf(await MFC_TIFF.composite(raw(), 1));
      assert(`${label}: Done keeps the view in one History step, and the panel's exact render (what exports use) has the new settings`,
        !NAV.isNavigating() && steps() === doneSteps + 1 && panel.length === exact.length && panel.every((v, i) => v === exact[i]), `navigating ${NAV.isNavigating()}, ${steps() - doneSteps} steps, ${panel.length}/${exact.length}, ${panel.filter((v, i) => v !== exact[i]).length} values differ, means ${means(panel).map(v => v.toFixed(2))} vs ${means(exact).map(v => v.toFixed(2))}`);
    }
    assert('No error was reported', !errors.length, errors.join(' | '));
  } finally {
    if (NAV.isNavigating()) NAV.finishNavigation({ keep: false });
    HTMLCanvasElement.prototype.getContext = getContext;
    GL.VolumeViewer.prototype.setVolume = setGl; CPU.CpuVolumeViewer.prototype.setVolume = setCpu;
    GL.GL_VIEWER.budget = glBudget; Object.assign(CPU.CPU_VIEWER, cpuLimits);
    MFC_ERRORS.report = report;
  }
  return { checks };
}
