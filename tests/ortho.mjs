// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* P5-T11: orthogonal views explored with the browser's own mouse and keyboard. Headless step, in Chromium and Firefox:
   - "Add orthogonal views" clicked adds the panel; its crosshair badge clicked enters it;
   - a drag in XY moves X and Y, in XZ X and Z, in YZ Y and Z (the voxel under the pointer, as the planes show it);
   - the wheel changes the slice, PageDown and the arrows too; Ctrl+wheel zooms in about the pointer, 0 fits;
   - the page does not scroll or zoom, the figure's shortcuts (Delete) do not act, nothing is recorded meanwhile;
   - Esc keeps the new position as one History step, and its planes are exact; a click outside finishes too.
   Run alone: node tests/run-headless.mjs --suite=ortho [--browser=chromium] */

export async function runOrtho({ browserType, origin, log, openPage }) {
  const checks = [];
  const assert = (name, ok, detail = '') => { if (!ok) throw new Error(name + (detail ? ': ' + detail : '')); checks.push(name); };
  const browser = await browserType.launch();
  try {
    const { page } = await openPage(browser, origin, '/?test=ortho', log);
    await page.waitForFunction(() => document.getElementById('app-version')?.textContent && typeof MFC_PROJECT === 'object');
    const $eval = (fn, arg) => page.evaluate(fn, arg);
    const idle = () => $eval(async () => { await MFC_TIFF.whenIdle(); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); await MFC_TIFF.whenIdle(); });
    // A 1-channel, 8-slice 16-bit stack whose values are x + 64·y + 2048·z (0.5 µm/px, Z step 1 µm: 2 px per slice).
    await $eval(async () => {
      await MFC_PROJECT.createProject({ name: 'Ortho', width: 1600, height: 900, unit: 'px', dpi: 300, pages: 1 });
      document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
      const W = 40, H = 30, Z = 8, header = `ImageJ=1.54p\nimages=${Z}\nchannels=1\nslices=${Z}\nhyperstack=true\nspacing=1\nunit=micron\nmin=0\nmax=16383\n`;
      const desc = new TextEncoder().encode(header + '\0'), tags = 11, ifdSize = 2 + tags * 12 + 4, planeBytes = W * H * 2;
      let size = 8 + desc.length; const rational = size; size += 8;
      const layout = Array.from({ length: Z }, () => { const ifd = size; size += ifdSize; const data = size; size += planeBytes; return { ifd, data }; });
      const buf = new ArrayBuffer(size), dv = new DataView(buf), u8 = new Uint8Array(buf);
      u8.set([0x49, 0x49]); dv.setUint16(2, 42, true); dv.setUint32(4, layout[0].ifd, true); u8.set(desc, 8);
      dv.setUint32(rational, 2, true); dv.setUint32(rational + 4, 1, true);
      layout.forEach(({ ifd, data }, z) => {
        let p = ifd; dv.setUint16(p, tags, true); p += 2;
        const tag = (id, type, count, value) => { dv.setUint16(p, id, true); dv.setUint16(p + 2, type, true); dv.setUint32(p + 4, count, true); if (type === 3 && count === 1) dv.setUint16(p + 8, value, true); else dv.setUint32(p + 8, value, true); p += 12; };
        tag(256, 4, 1, W); tag(257, 4, 1, H); tag(258, 3, 1, 16); tag(259, 3, 1, 1); tag(262, 3, 1, 1); tag(270, 2, desc.length, 8);
        tag(273, 4, 1, data); tag(277, 3, 1, 1); tag(278, 4, 1, H); tag(279, 4, 1, planeBytes); tag(282, 5, 1, rational);
        dv.setUint32(p, z + 1 < Z ? layout[z + 1].ifd : 0, true);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) dv.setUint16(data + (y * W + x) * 2, x + 64 * y + 2048 * z, true);
      });
      await MFC.importFiles([new File([buf], 'xyz.tif', { type: 'image/tiff' })]);
      await MFC_TIFF.whenIdle();
      const c = MFC.getCanvas(), stack = c.getObjects().find(o => o.mfcType === 'mfcImage');
      stack.set({ originX: 'left', originY: 'top', left: 30, top: 30, scaleX: 6, scaleY: 6 }); stack.setCoords();
      MFC.setZoom(1, { doc: { x: 0, y: 0 }, view: { x: 20, y: 20 } }); // the page's corner in view (the canvas is the visible area)
      c.discardActiveObject(); c.setActiveObject(stack); MFC.refreshChannelPanel(); MFC.pushHistory();
    });
    await idle();
    // The button, clicked with the mouse.
    await page.click('#ch-add-ortho');
    await page.waitForFunction(() => MFC.getCanvas().getObjects().some(o => o.mfcType === 'mfcImage' && MFC.getRegistry()[o.mfcId].rawImage.ortho));
    await idle();
    const state = () => $eval(() => {
      const c = MFC.getCanvas(), p = c.getObjects().find(o => o.mfcType === 'mfcImage' && MFC.getRegistry()[o.mfcId].rawImage.ortho), raw = MFC.getRegistry()[p.mfcId].rawImage;
      const o = raw.orthoInfo.settings, d = raw.channels[0].data, TW = raw.width;
      // Every pixel against the voxel formula (zoom 1 or not: the window from the settings).
      const W = 40, H = 30, Z = 8, D = 16, g = o.gap, zoom = o.zoom, [cx, cy, cz] = o.center, x0 = cx - W / (2 * zoom), y0 = cy - H / (2 * zoom), d0 = cz - Z / (2 * zoom);
      const col = k => Math.min(W - 1, Math.floor(x0 + (k + 0.5) / zoom)), row = r => Math.min(H - 1, Math.floor(y0 + (r + 0.5) / zoom)), sl = k => Math.min(Z - 1, Math.floor(d0 + (k + 0.5) * Z / (D * zoom)));
      let wrong = null;
      const check = (i, want) => { if (wrong == null && d[i] !== want) wrong = `${i % TW},${Math.floor(i / TW)}: ${d[i]} ≠ ${want}`; };
      for (let r = 0; r < H; r++) for (let k = 0; k < W; k++) check(r * TW + k, col(k) + 64 * row(r) + 2048 * o.z);
      for (let r = 0; r < D; r++) for (let k = 0; k < W; k++) check((H + g + r) * TW + k, col(k) + 64 * o.y + 2048 * sl(r));
      for (let r = 0; r < H; r++) for (let k = 0; k < D; k++) check(r * TW + W + g + k, o.x + 64 * row(r) + 2048 * sl(k));
      const live = window.__EX && window.__EX.exploringSettings();
      return { x: o.x, y: o.y, z: o.z, zoom: o.zoom, live, wrong, index: MFC.getHistory().index, count: c.getObjects().filter(q => q.mfcType === 'mfcImage').length,
        exploring: !!document.querySelector('.ortho-explore'), focus: document.activeElement && document.activeElement.className, scroll: [scrollX, scrollY], zoomPage: MFC.getZoomLevel(), left: p.left };
    });
    await $eval(async () => { window.__EX = await import(new URL('js/image/ortho-explore.js', document.baseURI).href); });
    // The message about the new panel is in the middle of the window (P6-T1): closed, as a user would, before exploring.
    await $eval(() => { const box = document.getElementById('toast-box'); if (box && !box.classList.contains('hidden')) box.querySelector('.message-close').click(); });
    const s0 = await state();
    assert('"Add orthogonal views" clicked adds the panel (X 20, Y 15, slice 5), every pixel its voxel', s0.count === 2 && s0.x === 20 && s0.y === 15 && s0.z === 4 && !s0.wrong, JSON.stringify(s0));
    // Its badge, clicked with the mouse.
    await $eval(() => MFC.getCanvas().requestRenderAll()); await page.waitForTimeout(50);
    const badge = await page.$('.ortho-badge');
    await badge.click();
    await page.waitForSelector('.ortho-explore');
    const s1 = await state();
    assert('Its crosshair badge clicked enters the panel, which takes the keyboard', s1.exploring && /ortho-explore/.test(s1.focus || ''), JSON.stringify(s1));
    // A layout point of the panel (source px of the three views) on screen.
    const at = (u, v) => $eval(([u, v]) => { const b = document.querySelector('.ortho-explore').getBoundingClientRect(), p = MFC.getCanvas().getObjects().find(o => o.mfcType === 'mfcImage' && MFC.getRegistry()[o.mfcId].rawImage.ortho), raw = MFC.getRegistry()[p.mfcId].rawImage;
      return { x: b.left + u * b.width / raw.width, y: b.top + v * b.height / raw.height }; }, [u, v]);
    const drag = async (from, to) => { const a = await at(...from), b = await at(...to); await page.mouse.move(a.x, a.y); await page.mouse.down(); for (let i = 1; i <= 6; i++) await page.mouse.move(a.x + (b.x - a.x) * i / 6, a.y + (b.y - a.y) * i / 6); await page.mouse.up(); await idle(); };
    const start = s1.index;
    await drag([5.5, 5.5], [30.5, 25.5]);
    let s = await state();
    assert('A mouse drag in XY moves X and Y to the voxel under the pointer; the planes exact', s.live.x === 30 && s.live.y === 25 && s.x === 30 && s.y === 25 && !s.wrong, JSON.stringify(s));
    await drag([12.5, 41.5], [6.5, 53.5]); s = await state();
    assert('…in XZ, X and Z (13.5 px deep: slice 7)', s.x === 6 && s.z === 6 && s.y === 25 && !s.wrong, JSON.stringify(s));
    await drag([52.5, 3.5], [54.5, 17.5]); s = await state();
    assert('…in YZ, Y and Z (4.5 px deep: slice 3)', s.y === 17 && s.z === 2 && s.x === 6 && !s.wrong, JSON.stringify(s));
    const p = await at(20, 15);
    await page.mouse.move(p.x, p.y);
    await page.mouse.wheel(0, 100); await page.waitForTimeout(30); await page.mouse.wheel(0, 100); await idle();
    s = await state();
    assert('The mouse wheel changes the slice (two notches: slice 5); the page does not scroll', s.z === 4 && s.scroll[0] === s0.scroll[0] && s.scroll[1] === s0.scroll[1] && !s.wrong, JSON.stringify(s));
    await page.keyboard.press('PageDown'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowUp'); await idle();
    s = await state();
    assert('PageDown and the arrow keys move Z, X and Y', s.z === 5 && s.x === 8 && s.y === 16 && !s.wrong, JSON.stringify(s));
    await page.keyboard.press('Delete'); await page.keyboard.press('v'); await idle();
    s = await state();
    assert('Delete and the tool keys do not reach the figure; nothing is recorded while exploring', s.count === 2 && s.exploring && s.index === start, JSON.stringify(s));
    const z = await at(10, 8);
    await page.mouse.move(z.x, z.y);
    await page.keyboard.down('Control'); await page.mouse.wheel(0, -200); await page.keyboard.up('Control'); await idle();
    s = await state();
    assert('Ctrl+wheel zooms the views (not the page), the planes exact', s.zoom > 1.2 && s.zoomPage === s0.zoomPage && !s.wrong, JSON.stringify(s));
    await page.keyboard.press('0'); await idle();
    s = await state();
    assert('0 fits again', s.zoom === 1 && !s.wrong);
    await page.keyboard.press('Escape'); await idle();
    s = await state();
    assert('Esc finishes: the position kept, one History step', !s.exploring && s.index === start + 1 && s.x === 8 && s.y === 16 && s.z === 5 && !s.wrong, JSON.stringify(s));
    await (await page.$('.ortho-badge')).click(); await page.waitForSelector('.ortho-explore');
    await page.keyboard.press('ArrowLeft');
    await page.mouse.click(5, 5); await idle(); // a click outside the panel
    s = await state();
    assert('A click outside the panel finishes too, one more step', !s.exploring && s.index === start + 2 && s.x === 7, JSON.stringify(s));
    return checks;
  } finally {
    await browser.close();
  }
}
